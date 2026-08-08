import type { Recipe, RecipeVersion, Ingredient, Step, ImageReference, BinaryAsset } from '../db'
import type { Repository } from './repository'
import { generateId } from './utils'

// ── 类型 ─────────────────────────────────────────────────

/** 难度枚举，对齐 RecipeVersion.difficulty。 */
export type Difficulty = 'easy' | 'medium' | 'hard'

/** 难度标签映射，供 UI 共享（RecipeDetail / RecipeForm）。 */
export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: '简单',
  medium: '中等',
  hard: '复杂',
}

/**
 * 草稿图片——编辑期持有，保存时统一提交。
 * 定义在领域层以避免 UI 组件循环依赖（ImageInput.vue import 此类型）。
 * - newBlob: 用户新选的图（已压缩 webp），待存为 BinaryAsset
 * - existing: 已有的 ImageReference（编辑时从版本/attempt 带来）
 * 删除的图不在此处，由领域服务对比 initialData 与当前表单算出。
 */
export interface DraftImage {
  id: string // 临时 id（新建用 crypto.randomUUID，已有用 assetId）
  newBlob?: Blob // 新选的图才有
  existing?: ImageReference // 已有的引用
  previewUrl: string
}

/**
 * 菜谱表单数据——UI 与领域服务之间的契约。
 * 包含 Recipe 级字段（classificationId）与 RecipeVersion 级字段（其余）。
 * coverImages / stepImages 为图片草稿，保存时统一提交为 BinaryAsset + ImageReference。
 */
export interface RecipeFormData {
  title: string
  description: string | null
  ingredients: Ingredient[]
  steps: Step[]
  classificationId: string | null
  cookingTime: number | null // 分钟
  difficulty: Difficulty | null
  note: string | null
  coverImages: DraftImage[]
  stepImages: DraftImage[][] // 与 steps 数组对齐
}

/** 创建菜谱后的返回值——调用方拿到 Recipe 与隐式 RecipeVersion。 */
export interface RecipeWithVersion {
  recipe: Recipe
  version: RecipeVersion
}

// ── 辅助 ─────────────────────────────────────────────────

function now(): string {
  return new Date().toISOString()
}

/** 版本内容是否变化（排除 updatedAt）——只改分类时内容不变，不算有效编辑，不更新 lastModifiedAt。 */
function contentChanged(old: RecipeVersion, neu: RecipeVersion): boolean {
  return JSON.stringify({ ...old, updatedAt: '' }) !== JSON.stringify({ ...neu, updatedAt: '' })
}

// ── 领域服务 ─────────────────────────────────────────────

/**
 * 创建一道菜谱：生成 Recipe + 隐式 RecipeVersion(versionNumber=1)，
 * currentVersionId 指向该版本，写入 Repository。
 * 菜名必填——空标题抛错。
 */
export async function createRecipe(
  repo: Repository,
  data: RecipeFormData,
  collectionIds: string[] = [],
): Promise<RecipeWithVersion> {
  if (!data.title.trim()) {
    throw new Error('菜名不能为空')
  }

  const recipeId = generateId()
  const versionId = generateId()
  const timestamp = now()

  // ── 处理图片草稿：新建 asset + 生成 ImageReference ──
  const coverImageRefs: ImageReference[] = []
  const newAssets: BinaryAsset[] = []

  for (const draft of data.coverImages ?? []) {
    if (draft.newBlob) {
      const assetId = generateId()
      newAssets.push({
        id: assetId,
        blob: draft.newBlob,
        createdAt: timestamp,
        refCount: 1,
      })
      coverImageRefs.push({ assetId, caption: null })
    } else if (draft.existing) {
      coverImageRefs.push(draft.existing)
    }
  }

  // 步骤图：与 steps 数组对齐
  const stepsWithImages: Step[] = data.steps.map((step, i) => {
    const drafts = data.stepImages?.[i] ?? []
    const imageRefs: ImageReference[] = []
    for (const draft of drafts) {
      if (draft.newBlob) {
        const assetId = generateId()
        newAssets.push({
          id: assetId,
          blob: draft.newBlob,
          createdAt: timestamp,
          refCount: 1,
        })
        imageRefs.push({ assetId, caption: null })
      } else if (draft.existing) {
        imageRefs.push(draft.existing)
      }
    }
    return { ...step, imageRefs }
  })

  const version: RecipeVersion = {
    id: versionId,
    recipeId,
    versionNumber: 1,
    title: data.title,
    description: data.description,
    ingredients: data.ingredients,
    steps: stepsWithImages,
    coverImageRefs,
    cookingTime: data.cookingTime,
    difficulty: data.difficulty,
    note: data.note,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  }

  const recipe: Recipe = {
    id: recipeId,
    currentVersionId: versionId,
    classificationId: data.classificationId,
    collectionIds,
    createdAt: timestamp,
    lastModifiedAt: timestamp,
    deletedAt: null,
  }

  await repo.putRecipe(recipe)
  // 版本写入与图片 asset 写入在同一事务（ADR-0005）
  await repo.commitVersionWithImages(version, newAssets, [])

  return { recipe, version }
}

/**
 * 编辑一道菜谱的当前版本——更新 RecipeVersion 内容字段与 Recipe 的 classificationId。
 * 版本号不变（仍为 v1），updatedAt 刷新。
 * 菜谱不存在时抛错。
 */
export async function updateRecipe(
  repo: Repository,
  recipeId: string,
  data: RecipeFormData,
): Promise<void> {
  if (!data.title.trim()) {
    throw new Error('菜名不能为空')
  }

  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) {
    throw new Error(`菜谱不存在: ${recipeId}`)
  }

  const version = await repo.getVersion(recipe.currentVersionId)
  if (!version) {
    throw new Error(`版本不存在: ${recipe.currentVersionId}`)
  }

  const timestamp = now()

  // ── 对比 initialData（version）与当前表单，算出图片增删 ──
  const newAssets: BinaryAsset[] = []
  const removedAssetIds: string[] = []

  // 收集原有 assetId 集合（封面 + 各步骤图）
  const oldAssetIds = new Set<string>()
  for (const ref of version.coverImageRefs) oldAssetIds.add(ref.assetId)
  for (const step of version.steps) {
    for (const ref of step.imageRefs) oldAssetIds.add(ref.assetId)
  }

  // 收集当前表单保留的 existing assetId 集合
  const retainedAssetIds = new Set<string>()

  // 封面图
  const coverImageRefs: ImageReference[] = []
  for (const draft of data.coverImages ?? []) {
    if (draft.newBlob) {
      const assetId = generateId()
      newAssets.push({ id: assetId, blob: draft.newBlob, createdAt: timestamp, refCount: 1 })
      coverImageRefs.push({ assetId, caption: null })
    } else if (draft.existing) {
      coverImageRefs.push(draft.existing)
      retainedAssetIds.add(draft.existing.assetId)
    }
  }

  // 步骤图：与 steps 数组对齐
  const stepsWithImages: Step[] = data.steps.map((step, i) => {
    const drafts = data.stepImages?.[i] ?? []
    const imageRefs: ImageReference[] = []
    for (const draft of drafts) {
      if (draft.newBlob) {
        const assetId = generateId()
        newAssets.push({ id: assetId, blob: draft.newBlob, createdAt: timestamp, refCount: 1 })
        imageRefs.push({ assetId, caption: null })
      } else if (draft.existing) {
        imageRefs.push(draft.existing)
        retainedAssetIds.add(draft.existing.assetId)
      }
    }
    return { ...step, imageRefs }
  })

  // 被删除的 assetId = 原有 - 保留
  for (const oldId of oldAssetIds) {
    if (!retainedAssetIds.has(oldId)) {
      removedAssetIds.push(oldId)
    }
  }

  const updatedVersion: RecipeVersion = {
    ...version,
    title: data.title,
    description: data.description,
    ingredients: data.ingredients,
    steps: stepsWithImages,
    coverImageRefs,
    cookingTime: data.cookingTime,
    difficulty: data.difficulty,
    note: data.note,
    updatedAt: timestamp,
  }

  const updatedRecipe: Recipe = {
    ...recipe,
    classificationId: data.classificationId,
    lastModifiedAt: contentChanged(version, updatedVersion) ? timestamp : recipe.lastModifiedAt,
  }

  await repo.putRecipe(updatedRecipe)
  // 版本写入与图片引用变更在同一事务（ADR-0005）
  await repo.commitVersionWithImages(updatedVersion, newAssets, removedAssetIds)
}

/**
 * 取一道菜的当前版本内容。
 * 菜谱或版本不存在时返回 undefined。
 */
export async function getCurrentVersion(
  repo: Repository,
  recipe: Recipe,
): Promise<RecipeVersion | undefined> {
  return repo.getVersion(recipe.currentVersionId)
}

/**
 * 移动菜谱到新的分类下（只改 classificationId，不动版本内容，不更新 lastModifiedAt）。
 */
export async function moveRecipe(
  repo: Repository,
  recipeId: string,
  newClassificationId: string | null,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)
  await repo.putRecipe({ ...recipe, classificationId: newClassificationId })
}

/**
 * 从当前版本创建新版本——完整复制 currentVersion 全部字段，
 * versionNumber = max(现有版本号)+1，写入后更新 recipe.currentVersionId 指向新版本。
 * 新版本的图片引用复用原版本的 assetId，并对复用 asset 的 refCount +1
 * （每个版本引用算独立 ref，删除任一版本图片不影响其他版本——ADR-0005）。
 * 菜谱或当前版本不存在时抛错。
 */
export async function createVersion(
  repo: Repository,
  recipeId: string,
): Promise<RecipeVersion> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) {
    throw new Error(`菜谱不存在: ${recipeId}`)
  }

  const currentVersion = await repo.getVersion(recipe.currentVersionId)
  if (!currentVersion) {
    throw new Error(`版本不存在: ${recipe.currentVersionId}`)
  }

  const existingVersions = await repo.getVersionsByRecipe(recipeId)
  const maxVersionNumber = existingVersions.reduce(
    (max, v) => Math.max(max, v.versionNumber),
    0,
  )

  const timestamp = now()
  const newVersion: RecipeVersion = {
    ...currentVersion,
    id: generateId(),
    recipeId,
    versionNumber: maxVersionNumber + 1,
    createdAt: timestamp,
    updatedAt: timestamp,
  }

  await repo.putVersion(newVersion)
  await repo.putRecipe({ ...recipe, currentVersionId: newVersion.id, lastModifiedAt: timestamp })

  // 新版本复用旧版本 asset，refCount +1——删除新版本图片时只递减一次，
  // 旧版本仍持有引用，asset 不会被物理删除
  const reusedAssetIds = new Set<string>()
  for (const ref of currentVersion.coverImageRefs) reusedAssetIds.add(ref.assetId)
  for (const step of currentVersion.steps) {
    for (const ref of step.imageRefs) reusedAssetIds.add(ref.assetId)
  }
  if (reusedAssetIds.size > 0) {
    await repo.incrementAssets([...reusedAssetIds])
  }

  return newVersion
}

/**
 * 重命名一道菜——改当前版本的 title，不动其他字段。
 * title 在 RecipeVersion 上（菜名是版本内容的一部分，见 CONTEXT.md）。
 */
export async function renameRecipe(
  repo: Repository,
  recipeId: string,
  newTitle: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)
  const version = await repo.getVersion(recipe.currentVersionId)
  if (!version) throw new Error(`版本不存在: ${recipe.currentVersionId}`)
  await repo.putVersion({
    ...version,
    title: newTitle,
    updatedAt: new Date().toISOString(),
  })
}
