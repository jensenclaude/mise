import { db, type Recipe, type RecipeVersion, type CookingAttempt, type Classification, type Collection, type BinaryAsset } from '../db'
import type { Repository, BackupSnapshot, TrashItem } from './repository'
import { importRecipe, type RecipeExportFile } from './recipe-export-service'

/**
 * 基于 Dexie 的 Repository 实现——真实运行时使用。
 * 领域规则逻辑与 InMemoryRepository 保持一致，仅存储层不同。
 */
export class DexieRepository implements Repository {
  /** 收集一个版本引用的全部 assetId（封面 + 各步骤图）。 */
  private collectVersionAssetIds(v: RecipeVersion): string[] {
    const ids = [...v.coverImageRefs.map((r) => r.assetId)]
    for (const step of v.steps) {
      ids.push(...step.imageRefs.map((r) => r.assetId))
    }
    return ids
  }

  /** 收集一条制作记录引用的全部 assetId。 */
  private collectAttemptAssetIds(a: CookingAttempt): string[] {
    return a.imageRefs.map((r) => r.assetId)
  }

  /** 递减一批 assetId 的 refCount，归零则物理删除。 */
  private async decrementAssets(assetIds: string[]): Promise<void> {
    for (const id of assetIds) {
      const asset = await db.assets.get(id)
      if (!asset) continue
      const newCount = asset.refCount - 1
      if (newCount <= 0) {
        await db.assets.delete(id)
      } else {
        await db.assets.put({ ...asset, refCount: newCount })
      }
    }
  }

  /** 递增一批 assetId 的 refCount——新版本复用旧版本 asset 时调用。 */
  async incrementAssets(assetIds: string[]): Promise<void> {
    await db.transaction('rw', db.assets, async () => {
      for (const id of assetIds) {
        const asset = await db.assets.get(id)
        if (!asset) continue
        await db.assets.put({ ...asset, refCount: asset.refCount + 1 })
      }
    })
  }

  /** 原子地写入版本 + 更新 recipe + 递增复用 asset refCount */
  async commitVersionWithRecipe(
    version: RecipeVersion,
    recipe: Recipe,
    assetIdsToIncrement: string[],
  ): Promise<void> {
    await db.transaction('rw', [db.versions, db.recipes, db.assets], async () => {
      await db.versions.put(version)
      await db.recipes.put(recipe)
      for (const id of assetIdsToIncrement) {
        const asset = await db.assets.get(id)
        if (!asset) continue
        await db.assets.put({ ...asset, refCount: asset.refCount + 1 })
      }
    })
  }

  // ── Recipe ──

  async getRecipe(id: string): Promise<Recipe | undefined> {
    return db.recipes.get(id)
  }

  async getRecipes(): Promise<Recipe[]> {
    return db.recipes.filter((r) => r.deletedAt === null).toArray()
  }

  async putRecipe(recipe: Recipe): Promise<void> {
    await db.recipes.put(recipe)
  }

  async importRecipeFile(file: RecipeExportFile): Promise<void> {
    await db.transaction('rw', [db.recipes, db.versions, db.attempts, db.assets], () => importRecipe(this, file))
  }

  async deleteRecipe(id: string): Promise<void> {
    // refCount 递减与实际删除在同一事务内（ADR-0005）
    await db.transaction('rw', [db.recipes, db.versions, db.attempts, db.assets], async () => {
      const versions = await db.versions.where('recipeId').equals(id).toArray()
      const attempts = await db.attempts.where('recipeId').equals(id).toArray()
      const assetIds: string[] = []
      for (const v of versions) assetIds.push(...this.collectVersionAssetIds(v))
      for (const a of attempts) assetIds.push(...this.collectAttemptAssetIds(a))
      await this.decrementAssets(assetIds)
      await db.recipes.delete(id)
      await db.versions.where('recipeId').equals(id).delete()
      await db.attempts.where('recipeId').equals(id).delete()
    })
  }

  // ── RecipeVersion ──

  async getVersion(id: string): Promise<RecipeVersion | undefined> {
    return db.versions.get(id)
  }

  async getVersionsByRecipe(recipeId: string): Promise<RecipeVersion[]> {
    const recipe = await db.recipes.get(recipeId)
    if (recipe && recipe.deletedAt !== null) return []
    return db.versions.where('recipeId').equals(recipeId).toArray()
  }

  async getAllVersions(): Promise<RecipeVersion[]> {
    const aliveRecipeIds = new Set(
      (await db.recipes.filter((r) => r.deletedAt === null).toArray()).map((r) => r.id),
    )
    const allVersions = await db.versions.toArray()
    return allVersions.filter((v) => aliveRecipeIds.has(v.recipeId))
  }

  async putVersion(version: RecipeVersion): Promise<void> {
    await db.versions.put(version)
  }

  async deleteVersion(id: string): Promise<void> {
    await db.transaction('rw', [db.versions, db.assets], async () => {
      const v = await db.versions.get(id)
      if (v) {
        await this.decrementAssets(this.collectVersionAssetIds(v))
      }
      await db.versions.delete(id)
    })
  }

  // ── CookingAttempt ──

  async getAttempt(id: string): Promise<CookingAttempt | undefined> {
    return db.attempts.get(id)
  }

  async getAttemptsByRecipe(recipeId: string): Promise<CookingAttempt[]> {
    const recipe = await db.recipes.get(recipeId)
    if (recipe && recipe.deletedAt !== null) return []
    return db.attempts.where('recipeId').equals(recipeId).toArray()
  }

  async putAttempt(attempt: CookingAttempt): Promise<void> {
    await db.attempts.put(attempt)
  }

  async deleteAttempt(id: string): Promise<void> {
    await db.transaction('rw', [db.attempts, db.assets], async () => {
      const a = await db.attempts.get(id)
      if (a) {
        await this.decrementAssets(this.collectAttemptAssetIds(a))
      }
      await db.attempts.delete(id)
    })
  }

  // ── Classification ──

  async getClassification(id: string): Promise<Classification | undefined> {
    return db.classifications.get(id)
  }

  async getClassifications(): Promise<Classification[]> {
    return db.classifications.filter((c) => c.deletedAt === null).toArray()
  }

  async putClassification(c: Classification): Promise<void> {
    await db.classifications.put(c)
  }

  async deleteClassification(id: string): Promise<void> {
    // 级联永久删除子分类（树语义级联）
    const children = await db.classifications.where('parentId').equals(id).toArray()
    for (const child of children) {
      await this.deleteClassification(child.id)
    }
    // 级联永久删除其下菜谱（含版本与制作记录）
    const recipes = await db.recipes.where('classificationId').equals(id).toArray()
    for (const r of recipes) {
      await this.deleteRecipe(r.id)
    }
    await db.classifications.delete(id)
  }

  // ── Collection ──

  async getCollection(id: string): Promise<Collection | undefined> {
    return db.collections.get(id)
  }

  async getCollections(): Promise<Collection[]> {
    return db.collections.toArray()
  }

  async putCollection(c: Collection): Promise<void> {
    await db.collections.put(c)
  }

  async deleteCollection(id: string): Promise<void> {
    await db.collections.delete(id)
  }

  // ── BinaryAsset ──

  async getAsset(id: string): Promise<BinaryAsset | undefined> {
    return db.assets.get(id)
  }

  async putAsset(a: BinaryAsset): Promise<void> {
    await db.assets.put(a)
  }

  async deleteAsset(id: string): Promise<void> {
    await db.assets.delete(id)
  }

  async applyImageChanges(newAssets: BinaryAsset[], removedAssetIds: string[]): Promise<void> {
    await db.transaction('rw', db.assets, async () => {
      for (const a of newAssets) {
        await db.assets.put(a)
      }
      await this.decrementAssets(removedAssetIds)
    })
  }

  async commitVersionWithImages(
    version: RecipeVersion,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void> {
    await db.transaction('rw', [db.versions, db.assets], async () => {
      await db.versions.put(version)
      for (const a of newAssets) {
        await db.assets.put(a)
      }
      await this.decrementAssets(removedAssetIds)
    })
  }

  async commitAttemptWithImages(
    attempt: CookingAttempt,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void> {
    await db.transaction('rw', [db.attempts, db.assets], async () => {
      await db.attempts.put(attempt)
      for (const a of newAssets) {
        await db.assets.put(a)
      }
      await this.decrementAssets(removedAssetIds)
    })
  }

  // ── 搜索 ──

  /** 遍历指定分类的子分类，对满足 predicate 的子分类执行 action。 */
  private async forEachChild(
    parentId: string,
    predicate: (c: Classification) => boolean,
    action: (childId: string) => Promise<void>,
  ): Promise<void> {
    const children = await db.classifications
      .where('parentId')
      .equals(parentId)
      .filter(predicate)
      .toArray()
    for (const child of children) {
      await action(child.id)
    }
  }

  private normalizeQuery(query: string): string {
    return query.trim().toLowerCase()
  }

  async queryRecipesByTitle(query: string): Promise<Recipe[]> {
    const q = this.normalizeQuery(query)
    if (!q) return []
    const active = await this.getRecipes()
    const matched: Recipe[] = []
    for (const r of active) {
      const version = await this.getVersion(r.currentVersionId)
      if (version && version.title.toLowerCase().includes(q)) {
        matched.push(r)
      }
    }
    return matched
  }

  async queryRecipesByIngredient(ingredientName: string): Promise<Recipe[]> {
    const q = this.normalizeQuery(ingredientName)
    if (!q) return []
    const active = await this.getRecipes()
    const matched: Recipe[] = []
    for (const r of active) {
      const version = await this.getVersion(r.currentVersionId)
      if (version && version.ingredients.some((ing) => ing.name.toLowerCase().includes(q))) {
        matched.push(r)
      }
    }
    return matched
  }

  // ── TrashBin ──

  async softDeleteRecipe(id: string): Promise<void> {
    const recipe = await db.recipes.get(id)
    if (!recipe) return
    const ts = new Date().toISOString()
    await db.recipes.update(id, { deletedAt: ts })
    // 标记版本
    const versions = await db.versions.where('recipeId').equals(id).toArray()
    for (const v of versions) {
      await db.versions.update(v.id, { deletedAt: ts })
    }
  }

  async softDeleteClassification(id: string): Promise<void> {
    const cat = await db.classifications.get(id)
    if (!cat) return
    await db.classifications.update(id, { deletedAt: new Date().toISOString() })
    // 级联软删子分类（树语义级联）
    await this.forEachChild(id, (c) => c.deletedAt === null, (cid) => this.softDeleteClassification(cid))
    // 级联软删其下活跃菜谱
    const affected = await db.recipes
      .where('classificationId')
      .equals(id)
      .filter((r) => r.deletedAt === null)
      .toArray()
    for (const r of affected) {
      await this.softDeleteRecipe(r.id)
    }
  }

  async listTrash(): Promise<TrashItem[]> {
    const trashed = await db.recipes.filter((r) => r.deletedAt !== null).toArray()
    const items: TrashItem[] = []
    for (const r of trashed) {
      const versions = await db.versions.where('recipeId').equals(r.id).toArray()
      const attempts = await db.attempts.where('recipeId').equals(r.id).toArray()
      items.push({ recipe: r, versions, attempts })
    }
    return items
  }

  async listTrashClassifications(): Promise<Classification[]> {
    return db.classifications.filter((c) => c.deletedAt !== null).toArray()
  }

  async restoreFromTrash(recipeId: string): Promise<void> {
    const recipe = await db.recipes.get(recipeId)
    if (!recipe || recipe.deletedAt === null) return
    await db.recipes.update(recipeId, { deletedAt: null })
    // 恢复版本
    const versions = await db.versions.where('recipeId').equals(recipeId).toArray()
    for (const v of versions) {
      await db.versions.update(v.id, { deletedAt: null })
    }
  }

  async restoreClassificationFromTrash(classificationId: string): Promise<void> {
    const cat = await db.classifications.get(classificationId)
    if (!cat || cat.deletedAt === null) return
    await db.classifications.update(classificationId, { deletedAt: null })
    // 恢复子分类（树语义级联）
    await this.forEachChild(classificationId, (c) => c.deletedAt !== null, (cid) => this.restoreClassificationFromTrash(cid))
    // 恢复其下被级联软删的菜谱（委托 restoreFromTrash 恢复菜谱及其版本）
    const affected = await db.recipes
      .where('classificationId')
      .equals(classificationId)
      .filter((r) => r.deletedAt !== null)
      .toArray()
    for (const r of affected) {
      await this.restoreFromTrash(r.id)
    }
  }

  // ── Backup ──

  async exportAll(): Promise<BackupSnapshot> {
    const [recipes, versions, attempts, classifications, collections, assets] = await Promise.all([
      db.recipes.toArray(),
      db.versions.toArray(),
      db.attempts.toArray(),
      db.classifications.toArray(),
      db.collections.toArray(),
      db.assets.toArray(),
    ])
    return { recipes, versions, attempts, classifications, collections, assets }
  }

  async importAll(snapshot: BackupSnapshot): Promise<void> {
    await db.transaction('rw', [db.recipes, db.versions, db.attempts, db.classifications, db.collections, db.assets], async () => {
      await db.recipes.clear()
      await db.versions.clear()
      await db.attempts.clear()
      await db.classifications.clear()
      await db.collections.clear()
      await db.assets.clear()

      await db.recipes.bulkAdd(snapshot.recipes)
      await db.versions.bulkAdd(snapshot.versions)
      await db.attempts.bulkAdd(snapshot.attempts)
      await db.classifications.bulkAdd(snapshot.classifications)
      await db.collections.bulkAdd(snapshot.collections)
      await db.assets.bulkAdd(snapshot.assets)
    })
  }
}
