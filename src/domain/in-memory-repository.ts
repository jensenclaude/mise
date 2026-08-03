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

  // ── Recipe ──

  async getRecipe(id: string): Promise<Recipe | undefined> {
    return this.recipes.get(id)
  }

  async getRecipes(): Promise<Recipe[]> {
    return [...this.recipes.values()].filter((r) => r.deletedAt === null)
  }

  async putRecipe(recipe: Recipe): Promise<void> {
    this.recipes.set(recipe.id, { ...recipe })
  }

  async deleteRecipe(id: string): Promise<void> {
    this.recipes.delete(id)
    // 级联删除版本与制作记录
    for (const [vid, v] of this.versions) {
      if (v.recipeId === id) {
        this.versions.delete(vid)
      }
    }
    for (const [aid, a] of this.attempts) {
      if (a.recipeId === id) {
        this.attempts.delete(aid)
      }
    }
  }

  // ── RecipeVersion ──

  async getVersion(id: string): Promise<RecipeVersion | undefined> {
    return this.versions.get(id)
  }

  async getVersionsByRecipe(recipeId: string): Promise<RecipeVersion[]> {
    return [...this.versions.values()].filter((v) => v.recipeId === recipeId)
  }

  async putVersion(version: RecipeVersion): Promise<void> {
    this.versions.set(version.id, { ...version })
  }

  async deleteVersion(id: string): Promise<void> {
    this.versions.delete(id)
  }

  // ── CookingAttempt ──

  async getAttempt(id: string): Promise<CookingAttempt | undefined> {
    return this.attempts.get(id)
  }

  async getAttemptsByRecipe(recipeId: string): Promise<CookingAttempt[]> {
    return [...this.attempts.values()].filter((a) => a.recipeId === recipeId)
  }

  async putAttempt(attempt: CookingAttempt): Promise<void> {
    this.attempts.set(attempt.id, { ...attempt })
  }

  async deleteAttempt(id: string): Promise<void> {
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
    this.classifications.set(c.id, { ...c })
  }

  async deleteClassification(id: string): Promise<void> {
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
    this.collections.set(c.id, { ...c })
  }

  async deleteCollection(id: string): Promise<void> {
    this.collections.delete(id)
  }

  // ── BinaryAsset ──

  async getAsset(id: string): Promise<BinaryAsset | undefined> {
    return this.assets.get(id)
  }

  async putAsset(a: BinaryAsset): Promise<void> {
    this.assets.set(a.id, { ...a })
  }

  async deleteAsset(id: string): Promise<void> {
    this.assets.delete(id)
  }

  // ── 搜索 ──

  async queryRecipesByTitle(query: string): Promise<Recipe[]> {
    const q = query.trim().toLowerCase()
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
    const q = ingredientName.trim().toLowerCase()
    if (!q) return []
    const active = await this.getRecipes()
    const matched: Recipe[] = []
    for (const r of active) {
      const versions = await this.getVersionsByRecipe(r.id)
      const hasIngredient = versions.some((v) =>
        v.ingredients.some((ing) => ing.name.toLowerCase().includes(q)),
      )
      if (hasIngredient) matched.push(r)
    }
    return matched
  }

  // ── TrashBin ──

  async softDeleteRecipe(id: string): Promise<void> {
    const recipe = this.recipes.get(id)
    if (!recipe) return
    this.recipes.set(id, { ...recipe, deletedAt: new Date().toISOString() })
  }

  async softDeleteClassification(id: string): Promise<void> {
    const cat = this.classifications.get(id)
    if (!cat) return
    this.classifications.set(id, { ...cat, deletedAt: new Date().toISOString() })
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
      const versions = await this.getVersionsByRecipe(r.id)
      const attempts = await this.getAttemptsByRecipe(r.id)
      items.push({ recipe: r, versions, attempts })
    }
    return items
  }

  async restoreFromTrash(recipeId: string): Promise<void> {
    const recipe = this.recipes.get(recipeId)
    if (!recipe || recipe.deletedAt === null) return
    this.recipes.set(recipeId, { ...recipe, deletedAt: null })
  }

  // ── Backup ──

  async exportAll(): Promise<BackupSnapshot> {
    return {
      recipes: [...this.recipes.values()].map((r) => ({ ...r })),
      versions: [...this.versions.values()].map((v) => ({ ...v })),
      attempts: [...this.attempts.values()].map((a) => ({ ...a })),
      classifications: [...this.classifications.values()].map((c) => ({ ...c })),
      collections: [...this.collections.values()].map((c) => ({ ...c })),
      assets: [...this.assets.values()].map((a) => ({ ...a })),
    }
  }

  async importAll(snapshot: BackupSnapshot): Promise<void> {
    this.recipes.clear()
    this.versions.clear()
    this.attempts.clear()
    this.classifications.clear()
    this.collections.clear()
    this.assets.clear()

    for (const r of snapshot.recipes) this.recipes.set(r.id, { ...r })
    for (const v of snapshot.versions) this.versions.set(v.id, { ...v })
    for (const a of snapshot.attempts) this.attempts.set(a.id, { ...a })
    for (const c of snapshot.classifications) this.classifications.set(c.id, { ...c })
    for (const c of snapshot.collections) this.collections.set(c.id, { ...c })
    for (const a of snapshot.assets) this.assets.set(a.id, { ...a })
  }
}
