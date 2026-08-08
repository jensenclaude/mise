import type {
  Recipe,
  RecipeVersion,
  CookingAttempt,
  Classification,
  Collection,
  BinaryAsset,
} from '../db'

// ── 导出 / 导入 ──────────────────────────────────────────

/** 全库快照——Backup 用，包含所有表的全部数据（含回收站）。 */
export interface BackupSnapshot {
  recipes: Recipe[]
  versions: RecipeVersion[]
  attempts: CookingAttempt[]
  classifications: Classification[]
  collections: Collection[]
  assets: BinaryAsset[]
}

// ── 回收站 ───────────────────────────────────────────────

/** 回收站中的一条记录——被软删的 Recipe 及其级联的版本与制作记录。 */
export interface TrashItem {
  recipe: Recipe
  versions: RecipeVersion[]
  attempts: CookingAttempt[]
}

// ── Repository 接口 ──────────────────────────────────────

/**
 * 领域逻辑与存储的隔离边界。
 *
 * 所有领域规则（版本指针、级联软删、搜索过滤、备份往返完整性）
 * 针对此接口的内存实现测试，不碰真实 IndexedDB / DOM。
 * 类型复用 src/db.ts 的领域定义，不重定义。
 */
export interface Repository {
  // ── Recipe ──
  /** 按 id 取单道菜（含回收站中的菜）。 */
  getRecipe(id: string): Promise<Recipe | undefined>
  /** 列出所有活跃菜谱（不含回收站）。 */
  getRecipes(): Promise<Recipe[]>
  /** 新增或覆盖一道菜。 */
  putRecipe(recipe: Recipe): Promise<void>
  /** 彻底删除一道菜及其全部版本与制作记录。 */
  deleteRecipe(id: string): Promise<void>

  // ── RecipeVersion ──
  /** 按 id 取单个版本。 */
  getVersion(id: string): Promise<RecipeVersion | undefined>
  /** 列出某道菜的全部版本。 */
  getVersionsByRecipe(recipeId: string): Promise<RecipeVersion[]>
  /** 取所有版本（不分菜谱），用于批量加载。 */
  getAllVersions(): Promise<RecipeVersion[]>
  /** 新增或覆盖一个版本。 */
  putVersion(version: RecipeVersion): Promise<void>
  /** 删除单个版本。 */
  deleteVersion(id: string): Promise<void>

  // ── CookingAttempt ──
  /** 按 id 取单条制作记录。 */
  getAttempt(id: string): Promise<CookingAttempt | undefined>
  /** 列出某道菜的全部制作记录。 */
  getAttemptsByRecipe(recipeId: string): Promise<CookingAttempt[]>
  /** 新增或覆盖一条制作记录。 */
  putAttempt(attempt: CookingAttempt): Promise<void>
  /** 删除单条制作记录。 */
  deleteAttempt(id: string): Promise<void>

  // ── Classification ──
  /** 按 id 取单个分类。 */
  getClassification(id: string): Promise<Classification | undefined>
  /** 列出所有活跃分类（不含回收站）。 */
  getClassifications(): Promise<Classification[]>
  /** 新增或覆盖一个分类。 */
  putClassification(c: Classification): Promise<void>
  /** 彻底删除一个分类——级联永久删除其子树（子分类 + 菜谱 + 版本 + 制作记录）。 */
  deleteClassification(id: string): Promise<void>

  // ── Collection ──
  /** 按 id 取单个 Collection。 */
  getCollection(id: string): Promise<Collection | undefined>
  /** 列出全部 Collection。 */
  getCollections(): Promise<Collection[]>
  /** 新增或覆盖一个 Collection。 */
  putCollection(c: Collection): Promise<void>
  /** 删除一个 Collection。 */
  deleteCollection(id: string): Promise<void>

  // ── BinaryAsset ──
  /** 按 id 取单个二进制资源。 */
  getAsset(id: string): Promise<BinaryAsset | undefined>
  /** 新增或覆盖一个二进制资源（含 refCount）。 */
  putAsset(a: BinaryAsset): Promise<void>
  /** 删除一个二进制资源。 */
  deleteAsset(id: string): Promise<void>
  /**
   * 统一提交图片引用变更——手动保存时调用。
   * 新增的 asset 连同其 ImageReference 写入（refCount 初始化为引用次数）；
   * 被移除引用的 assetId 递减 refCount，归零则物理删除。
   * 全部在同一个事务内。
   * @param newAssets 要新增的 BinaryAsset（blob 已压缩好）
   * @param removedAssetIds 不再被引用的 asset id（refCount 递减）
   */
  applyImageChanges(newAssets: BinaryAsset[], removedAssetIds: string[]): Promise<void>
  /**
   * 原子地写入版本 + 提交图片引用变更——putVersion 与 applyImageChanges 在同一事务。
   * 满足 ADR-0005：ImageReference 增删与 refCount 更新不可分离。
   */
  commitVersionWithImages(
    version: RecipeVersion,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void>
  /** 递增一批 assetId 的 refCount——新版本复用旧版本 asset 时调用。 */
  incrementAssets(assetIds: string[]): Promise<void>
  /**
   * 原子地写入版本 + 更新 recipe + 递增复用 asset refCount——
   * putVersion + putRecipe + incrementAssets 在同一事务。
   * 用于 createVersion，满足 ADR-0005。
   */
  commitVersionWithRecipe(
    version: RecipeVersion,
    recipe: Recipe,
    assetIdsToIncrement: string[],
  ): Promise<void>
  /**
   * 原子地写入制作记录 + 提交图片引用变更——putAttempt 与 applyImageChanges 在同一事务。
   */
  commitAttemptWithImages(
    attempt: CookingAttempt,
    newAssets: BinaryAsset[],
    removedAssetIds: string[],
  ): Promise<void>

  // ── 搜索（不含回收站）──
  /** 按菜名搜索（大小写/空白容错）。 */
  queryRecipesByTitle(query: string): Promise<Recipe[]>
  /** 按食材名搜索（大小写/空白容错）。 */
  queryRecipesByIngredient(ingredientName: string): Promise<Recipe[]>

  // ── TrashBin ──
  /** 软删除一道菜——设 deletedAt，菜谱及其版本、制作记录进入回收站。 */
  softDeleteRecipe(id: string): Promise<void>
  /** 软删除一个分类——设 deletedAt，并级联软删其下所有活跃菜谱。 */
  softDeleteClassification(id: string): Promise<void>
  /** 列出回收站中的全部菜谱（含其版本与制作记录）。 */
  listTrash(): Promise<TrashItem[]>
  /** 从回收站恢复一道菜——清除 deletedAt，版本与制作记录一并还原。 */
  restoreFromTrash(recipeId: string): Promise<void>
  /** 列出回收站中的全部分类。 */
  listTrashClassifications(): Promise<Classification[]>
  /** 从回收站恢复一个分类——清除 deletedAt，并恢复其下被级联软删的菜谱。 */
  restoreClassificationFromTrash(classificationId: string): Promise<void>

  // ── Backup ──
  /** 导出全库快照（含回收站数据）。 */
  exportAll(): Promise<BackupSnapshot>
  /** 导入全库快照——替换当前全部数据。 */
  importAll(snapshot: BackupSnapshot): Promise<void>
}
