import type {
  Recipe,
  RecipeVersion,
  CookingAttempt,
  Classification,
  Collection,
  BinaryAsset,
} from '../db'
import type {
  Repository,
  BackupSnapshot,
  TrashItem,
} from './repository'

/**
 * 内存 Map 实现的 Repository，用于领域规则测试。
 * 不依赖 IndexedDB / DOM，所有数据存在内存 Map 中。
 */
export class InMemoryRepository implements Repository {
  private recipes = new Map<string, Recipe>()
  private versions = new Map<string, RecipeVersion>()
  private attempts = new Map<string, CookingAttempt>()
  private classifications = new Map<string, Classification>()
  private collections = new Map<string, Collection>()
  private assets = new Map<string, BinaryAsset>()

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
  private decrementAssets(assetIds: string[]): void {
    for (const id of assetIds) {
      const asset = this.assets.get(id)
      if (!asset) continue
      asset.refCount -= 1
      if (asset.refCount <= 0) {
        this.assets.delete(id)
      } else {
        this.assets.set(id, asset)
      }
    }
  }

  /** 递增一批 assetId 的 refCount——新版本复用旧版本 asset 时调用。 */
  async incrementAssets(assetIds: string[]): Promise<void> {
    for (const id of assetIds) {
      const asset = this.assets.get(id)
      if (!asset) continue
      asset.refCount += 1
      this.assets.set(id, asset)
    }
  }

  /** 原子地写入版本 + 更新 recipe + 递增复用 asset refCount */
  async commitVersionWithRecipe(
    version: RecipeVersion,
    recipe: Recipe,
    assetIdsToIncrement: string[],
  ): Promise<void> {
    // 内存操作天然原子，顺序执行即可
    this.versions.set(version.id, structuredClone(version))
    this.recipes.set(recipe.id, structuredClone(recipe))
    this.incrementAssets(assetIdsToIncrement)
  }

  // ── Recipe ──

  async getRecipe(id: string): Promise<Recipe | undefined> {
    return this.recipes.get(id)
  }

  async getRecipes(): Promise<Recipe[]> {
    return [...this.recipes.values()].filter((r) => r.deletedAt === null)
  }

  async putRecipe(recipe: Recipe): Promise<void> {
    this.recipes.set(recipe.id, structuredClone(recipe))
  }

  async deleteRecipe(id: string): Promise<void> {
    this.recipes.delete(id)
    // 级联删除版本与制作记录，递减图片引用计数
    for (const [vid, v] of this.versions) {
      if (v.recipeId === id) {
        this.decrementAssets(this.collectVersionAssetIds(v))
        this.versions.delete(vid)
      }
    }
    for (const [aid, a] of this.attempts) {
      if (a.recipeId === id) {
        this.decrementAssets(this.collectAttemptAssetIds(a))
        this.attempts.delete(aid)
      }
    }
  }

  // ── RecipeVersion ──

  async getVersion(id: string): Promise<RecipeVersion | undefined> {
    return this.versions.get(id)
  }

  async getVersionsByRecipe(recipeId: string): Promise<RecipeVersion[]> {
    const recipe = this.recipes.get(recipeId)
    if (recipe && recipe.deletedAt !== null) return []
    return [...this.versions.values()].filter((v) => v.recipeId === recipeId)
  }

  async getAllVersions(): Promise<RecipeVersion[]> {
    // 过滤掉已软删菜谱的版本
    const aliveRecipeIds = new Set(
      [...this.recipes.values()].filter((r) => r.deletedAt === null).map((r) => r.id),
    )
    return [...this.versions.values()].filter((v) => aliveRecipeIds.has(v.recipeId))
  }

  async putVersion(version: RecipeVersion): Promise<void> {
    this.versions.set(version.id, structuredClone(version))
  }

  async deleteVersion(id: string): Promise<void> {
    const v = this.versions.get(id)
    if (v) {
      this.decrementAssets(this.collectVersionAssetIds(v))
    }
    this.versions.delete(id)
  }

  // ── CookingAttempt ──

  async getAttempt(id: string): Promise<CookingAttempt | undefined> {
    return this.attempts.get(id)
  }

  async getAttemptsByRecipe(recipeId: string): Promise<CookingAttempt[]> {
    const recipe = this.recipes.get(recipeId)
    if (recipe && recipe.deletedAt !== null) return []
    return [...this.attempts.values()].filter((a) => a.recipeId === recipeId)
  }

  async putAttempt(attempt: CookingAttempt): Promise<void> {
    this.attempts.set(attempt.id, structuredClone(attempt))
  }

  async deleteAttempt(id: string): Promise<void> {
    const a = this.attempts.get(id)
    if (a) {
      this.decrementAssets(this.collectAttemptAssetIds(a))
    }
    this.attempts.delete(id)
  }

  // ── Classification ──

  async getClassification(id: string): Promise<Classification | undefined> {
    return this.classifications.get(id)
  }

  async getClassifications(): Promise<Classification[]> {
    return [...this.classifications.values()].filter((c) => c.deletedAt === null)
  }

  async putClassification(c: Classification): Promise<void> {
    this.classifications.set(c.id, structuredClone(c))
  }

  async deleteClassification(id: string): Promise<void> {
    // 级联永久删除子分类（树语义级联）
    const children = [...this.classifications.values()].filter((c) => c.parentId === id)
    for (const child of children) {
      await this.deleteClassification(child.id)
    }
    // 级联永久删除其下菜谱（含版本与制作记录）
    const recipes = [...this.recipes.values()].filter((r) => r.classificationId === id)
    for (const r of recipes) {
      await this.deleteRecipe(r.id)
    }
    this.classifications.delete(id)
  }

  // ── Collection ──

  async getCollection(id: string): Promise<Collection | undefined> {
    return this.collections.get(id)
  }

  async getCollections(): Promise<Collection[]> {
    return [...this.collections.values()]
  }

  async putCollection(c: Collection): Promise<void> {
    this.collections.set(c.id, structuredClone(c))
  }

  async deleteCollection(id: string): Promise<void> {
    this.collections.delete(id)
  }

  // ── BinaryAsset ──

  async getAsset(id: string): Promise<BinaryAsset | undefined> {
    return this.assets.get(id)
  }

  async putAsset(a: BinaryAsset): Promise<void> {
    this.assets.set(a.id, structuredClone(a))
  }

  async deleteAsset(id: string): Promise<void> {
    this.assets.delete(id)
  }

  async applyImageChanges(newAssets: BinaryAsset[], removedAssetIds: string[]): Promise<void> {
    // 新增 asset（调用方已设好 refCount）
    for (const a of newAssets) {
      this.assets.set(a.id, structuredClone(a))
    }
    // 递减被移除引用的 asset，归零物理删
    this.decrementAssets(removedAssetIds)
  }

  async commitVersionWithImages(
    version: RecipeVersion,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void> {
    // 内存操作天然原子，顺序执行即可
    this.versions.set(version.id, structuredClone(version))
    for (const a of newAssets) {
      this.assets.set(a.id, structuredClone(a))
    }
    this.decrementAssets(removedAssetIds)
  }

  async commitAttemptWithImages(
    attempt: CookingAttempt,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void> {
    this.attempts.set(attempt.id, structuredClone(attempt))
    for (const a of newAssets) {
      this.assets.set(a.id, structuredClone(a))
    }
    this.decrementAssets(removedAssetIds)
  }

  // ── 搜索 ──

  /** 遍历指定分类的子分类，对满足 predicate 的子分类执行 action。 */
  private async forEachChild(
    parentId: string,
    predicate: (c: Classification) => boolean,
    action: (childId: string) => Promise<void>,
  ): Promise<void> {
    for (const [cid, c] of this.classifications) {
      if (c.parentId === parentId && predicate(c)) {
        await action(cid)
      }
    }
  }

  /** 将查询字符串归一化：trim + toLowerCase。 */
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
    const recipe = this.recipes.get(id)
    if (!recipe) return
    const ts = new Date().toISOString()
    const deleted = structuredClone(recipe)
    deleted.deletedAt = ts
    this.recipes.set(id, deleted)
    // 标记版本
    for (const [vid, v] of this.versions) {
      if (v.recipeId === id) {
        const vDeleted = structuredClone(v)
        vDeleted.deletedAt = ts
        this.versions.set(vid, vDeleted)
      }
    }
  }

  async softDeleteClassification(id: string): Promise<void> {
    const cat = this.classifications.get(id)
    if (!cat) return
    const ts = new Date().toISOString()
    const deleted = structuredClone(cat)
    deleted.deletedAt = ts
    this.classifications.set(id, deleted)
    // 级联软删子分类（树语义级联）
    await this.forEachChild(id, (c) => c.deletedAt === null, (cid) => this.softDeleteClassification(cid))
    // 级联软删其下活跃菜谱
    for (const [rid, r] of this.recipes) {
      if (r.classificationId === id && r.deletedAt === null) {
        await this.softDeleteRecipe(rid)
      }
    }
  }

  async listTrash(): Promise<TrashItem[]> {
    const trashed = [...this.recipes.values()].filter((r) => r.deletedAt !== null)
    const items: TrashItem[] = []
    for (const r of trashed) {
      const versions = [...this.versions.values()].filter((v) => v.recipeId === r.id)
      const attempts = [...this.attempts.values()].filter((a) => a.recipeId === r.id)
      items.push({ recipe: r, versions, attempts })
    }
    return items
  }

  async listTrashClassifications(): Promise<Classification[]> {
    return [...this.classifications.values()].filter((c) => c.deletedAt !== null)
  }

  async restoreFromTrash(recipeId: string): Promise<void> {
    const recipe = this.recipes.get(recipeId)
    if (!recipe || recipe.deletedAt === null) return
    const restored = structuredClone(recipe)
    restored.deletedAt = null
    this.recipes.set(recipeId, restored)
    // 恢复版本
    for (const [vid, v] of this.versions) {
      if (v.recipeId === recipeId) {
        const vRestored = structuredClone(v)
        vRestored.deletedAt = null
        this.versions.set(vid, vRestored)
      }
    }
  }

  async restoreClassificationFromTrash(classificationId: string): Promise<void> {
    const cat = this.classifications.get(classificationId)
    if (!cat || cat.deletedAt === null) return
    const catRestored = structuredClone(cat)
    catRestored.deletedAt = null
    this.classifications.set(classificationId, catRestored)
    // 恢复子分类（树语义级联）
    await this.forEachChild(classificationId, (c) => c.deletedAt !== null, (cid) => this.restoreClassificationFromTrash(cid))
    // 恢复其下被级联软删的菜谱（委托 restoreFromTrash 恢复菜谱及其版本）
    for (const [rid, r] of this.recipes) {
      if (r.classificationId === classificationId && r.deletedAt !== null) {
        await this.restoreFromTrash(rid)
      }
    }
  }

  // ── Backup ──

  async exportAll(): Promise<BackupSnapshot> {
    return {
      recipes: [...this.recipes.values()].map((r) => structuredClone(r)),
      versions: [...this.versions.values()].map((v) => structuredClone(v)),
      attempts: [...this.attempts.values()].map((a) => structuredClone(a)),
      classifications: [...this.classifications.values()].map((c) => structuredClone(c)),
      collections: [...this.collections.values()].map((c) => structuredClone(c)),
      assets: [...this.assets.values()].map((a) => structuredClone(a)),
    }
  }

  async importAll(snapshot: BackupSnapshot): Promise<void> {
    this.recipes.clear()
    this.versions.clear()
    this.attempts.clear()
    this.classifications.clear()
    this.collections.clear()
    this.assets.clear()

    for (const r of snapshot.recipes) this.recipes.set(r.id, structuredClone(r))
    for (const v of snapshot.versions) this.versions.set(v.id, structuredClone(v))
    for (const a of snapshot.attempts) this.attempts.set(a.id, structuredClone(a))
    for (const c of snapshot.classifications) this.classifications.set(c.id, structuredClone(c))
    for (const c of snapshot.collections) this.collections.set(c.id, structuredClone(c))
    for (const a of snapshot.assets) this.assets.set(a.id, structuredClone(a))
  }
}
