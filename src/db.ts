import Dexie, { type Table } from 'dexie'

// ── 领域类型（对齐 CONTEXT.md / recipe.schema.json）──────────────────

/** Recipe：一道菜的稳定身份与归属，持有多个版本。 */
export interface Recipe {
  id: string
  currentVersionId: string
  classificationId: string | null
  collectionIds: string[]
  createdAt: string
  deletedAt: string | null // 非 null = 已软删，进入 TrashBin
}

/** RecipeVersion：菜谱内容的一个阶段，独立可编辑的完整副本。 */
export interface RecipeVersion {
  id: string
  recipeId: string
  versionNumber: number
  title: string
  description: string | null
  ingredients: Ingredient[]
  steps: Step[]
  tags: string[]
  coverImageRefs: ImageReference[]
  cookingTime: number | null // 分钟
  difficulty: 'easy' | 'medium' | 'hard' | null
  note: string | null
  createdAt: string
  updatedAt: string
  deletedAt: string | null // 非 null = 已随菜谱软删
}

/** Ingredient：一味食材，name 为自由字符串。 */
export interface Ingredient {
  name: string
  amount: number | string | null
  unit: string | null
  optional: boolean
}

/** Step：一道制作步骤，duration 与 image 可选。 */
export interface Step {
  order: number
  description: string
  duration: number | null // 秒
  imageRefs: ImageReference[]
}

/** CookingAttempt：一次制作的发生记录，narrative 与图片可后补后改。 */
export interface CookingAttempt {
  id: string
  recipeId: string
  versionNumber: number // 引用的 RecipeVersion 版本号，引用本身不动
  date: string // YYYY-MM-DD，用户选择的制作日期
  createdAt: string // ISO 时间戳，记录创建时刻，用于同日多次制作的排序
  narrative: string | null
  imageRefs: ImageReference[]
}

/** ImageReference：对一张图片的引用，指向 BinaryAsset。 */
export interface ImageReference {
  assetId: string // 在本库内指向 BinaryAsset.id
  caption: string | null
}

/** BinaryAsset：图片二进制本体（webp 压缩后）。 */
export interface BinaryAsset {
  id: string
  blob: Blob
  createdAt: string
  refCount: number // 引用计数，归零则物理删除
}

/** Classification：可嵌套的分类树节点，一道菜住且仅住一个。 */
export interface Classification {
  id: string
  name: string
  parentId: string | null // null = 根
  deletedAt: string | null // 非 null = 已软删，进入 TrashBin
}

/** Collection：用户自建的命名分组，多对多。 */
export interface Collection {
  id: string
  name: string
  isDefault: boolean // 「我的最爱」等预置夹子，用户可删
}

// ── 数据库 ───────────────────────────────────────────────

export class MiSEDatabase extends Dexie {
  recipes!: Table<Recipe, string>
  versions!: Table<RecipeVersion, string>
  attempts!: Table<CookingAttempt, string>
  classifications!: Table<Classification, string>
  collections!: Table<Collection, string>
  assets!: Table<BinaryAsset, string>

  constructor() {
    super('MiSE')
    this.version(1).stores({
      // 主键 & 索引： Dexie 语法只列索引键，不列字段
      recipes: 'id, currentVersionId, classificationId, createdAt, deletedAt',
      versions: 'id, recipeId, versionNumber, [recipeId+versionNumber], title, updatedAt',
      attempts: 'id, recipeId, versionNumber, date, createdAt',
      classifications: 'id, parentId, deletedAt',
      collections: 'id, isDefault',
      assets: 'id, createdAt',
    })
  }
}

export const db = new MiSEDatabase()

// ── 默认数据初始化 ─────────────────────────────────────────

const DEFAULT_CLASSIFICATIONS = [
  '家常菜', '肉类', '汤类', '主食', '饮品', '西点',
]

const DEFAULT_COLLECTION: Omit<Collection, 'id'> = {
  name: '我的最爱',
  isDefault: true,
}

/** 首次启动时填入默认分类与默认收藏夹。幂等，已存在则跳过。 */
export async function seedDefaults(): Promise<void> {
  const existingCats = await db.classifications.count()
  if (existingCats === 0) {
    await db.classifications.bulkAdd(
      DEFAULT_CLASSIFICATIONS.map((name) => ({
        id: crypto.randomUUID(),
        name,
        parentId: null,
        deletedAt: null,
      })),
    )
  }

  const existingDefault = await db.collections.where('isDefault').equals(1 as any).count()
  if (existingDefault === 0) {
    await db.collections.add({
      id: crypto.randomUUID(),
      ...DEFAULT_COLLECTION,
    })
  }
}
