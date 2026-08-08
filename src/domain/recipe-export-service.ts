import type { Recipe, RecipeVersion, CookingAttempt, BinaryAsset, ImageReference, Classification, Collection } from '../db'
import type { Repository } from './repository'
import { blobToBase64, base64ToBlob } from './utils'
import { generateId } from './utils'

/** 可序列化的图片引用（与 backup-service 一致）。 */
interface SerializableImageRef {
  assetId: string
  caption: string | null
}

/** 可序列化的 BinaryAsset——Blob 转 base64。 */
interface SerializableAsset {
  id: string
  dataBase64: string
  type: string
  createdAt: string
  refCount: number
}

/** .recipe 导出文件——一道菜的完整可移植数据。 */
export interface RecipeExportFile {
  format: 'recipe'
  version: 1
  exportedAt: string
  recipe: Recipe
  versions: RecipeVersion[]
  attempts: CookingAttempt[]
  assets: SerializableAsset[]
}

/**
 * 导出一道菜为可移植的 RecipeExportFile。
 * 含 Recipe + 全部版本 + 全部 attempt + 全部图片 asset（Blob→base64）。
 */
export async function exportRecipe(repo: Repository, recipeId: string): Promise<RecipeExportFile> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)

  const versions = await repo.getVersionsByRecipe(recipeId)
  const attempts = await repo.getAttemptsByRecipe(recipeId)

  // 收集所有图片引用的 assetId
  const assetIds = new Set<string>()
  for (const v of versions) {
    for (const ref of v.coverImageRefs) assetIds.add(ref.assetId)
    for (const step of v.steps) {
      for (const ref of step.imageRefs) assetIds.add(ref.assetId)
    }
  }
  for (const a of attempts) {
    for (const ref of a.imageRefs) assetIds.add(ref.assetId)
  }

  // 取 asset 并转 base64
  const assets: SerializableAsset[] = []
  for (const id of assetIds) {
    const asset = await repo.getAsset(id)
    if (asset) {
      const { dataBase64, type } = await blobToBase64(asset.blob)
      assets.push({
        id: asset.id,
        dataBase64,
        type,
        createdAt: asset.createdAt,
        refCount: asset.refCount,
      })
    }
  }

  return {
    format: 'recipe',
    version: 1,
    exportedAt: new Date().toISOString(),
    recipe,
    versions,
    attempts,
    assets,
  }
}

/** 校验对象是否为合法的 RecipeExportFile。 */
function isValidRecipeFile(data: unknown): data is RecipeExportFile {
  if (!data || typeof data !== 'object') return false
  const obj = data as Record<string, unknown>
  return (
    obj.format === 'recipe' &&
    typeof obj.version === 'number' &&
    typeof obj.exportedAt === 'string' &&
    isObject(obj.recipe) &&
    Array.isArray(obj.versions) &&
    Array.isArray(obj.attempts) &&
    Array.isArray(obj.assets)
  )
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null
}

/**
 * 解析 JSON 字符串为 RecipeExportFile，校验结构合法性。
 * 无效 JSON 或结构不符时抛错。
 */
export function parseRecipeFile(json: string): RecipeExportFile {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('无效的 JSON 格式')
  }
  if (!isValidRecipeFile(data)) {
    throw new Error('不是合法的 .recipe 文件（缺少必要字段或格式不符）')
  }
  return data
}

/**
 * 将 .recipe 文件导入到 Repository——所有 id 重新生成，避免与现有数据冲突。
 * 返回导入后的 Recipe（新 id）。
 */
export async function importRecipe(
  repo: Repository,
  file: RecipeExportFile,
): Promise<{ recipe: Recipe; versions: RecipeVersion[]; attempts: CookingAttempt[] }> {
  // 生成 id 映射（旧 id → 新 id）
  const recipeIdMap = new Map<string, string>()
  const versionIdMap = new Map<string, string>()
  const assetIdMap = new Map<string, string>()
  const attemptIdMap = new Map<string, string>()

  const newRecipeId = generateId()
  recipeIdMap.set(file.recipe.id, newRecipeId)

  for (const v of file.versions) {
    versionIdMap.set(v.id, generateId())
  }
  for (const a of file.attempts) {
    attemptIdMap.set(a.id, generateId())
  }
  for (const a of file.assets) {
    assetIdMap.set(a.id, generateId())
  }

  // 导入 assets——refCount 按实际引用次数重新计算
  const assetRefCount = new Map<string, number>()
  for (const v of file.versions) {
    for (const ref of v.coverImageRefs) {
      assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
    }
    for (const step of v.steps) {
      for (const ref of step.imageRefs) {
        assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
      }
    }
  }
  for (const a of file.attempts) {
    for (const ref of a.imageRefs) {
      assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
    }
  }
  for (const a of file.assets) {
    const newId = assetIdMap.get(a.id)!
    const blob = base64ToBlob(a.dataBase64, a.type)
    const refCount = assetRefCount.get(a.id) ?? 1
    await repo.putAsset({ id: newId, blob, createdAt: a.createdAt, refCount })
  }

  // 导入版本——重映射 id/recipeId/assetId
  for (const v of file.versions) {
    const newVersionId = versionIdMap.get(v.id)!
    const remapped: RecipeVersion = {
      ...v,
      id: newVersionId,
      recipeId: newRecipeId,
      coverImageRefs: v.coverImageRefs.map((ref) => ({
        assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
        caption: ref.caption,
      })),
      steps: v.steps.map((s) => ({
        ...s,
        imageRefs: s.imageRefs.map((ref) => ({
          assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
          caption: ref.caption,
        })),
      })),
    }
    await repo.putVersion(remapped)
  }

  // 导入 attempts——重映射 id/recipeId/assetId
  for (const a of file.attempts) {
    const newAttemptId = attemptIdMap.get(a.id)!
    const remapped: CookingAttempt = {
      ...a,
      id: newAttemptId,
      recipeId: newRecipeId,
      imageRefs: a.imageRefs.map((ref) => ({
        assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
        caption: ref.caption,
      })),
    }
    await repo.putAttempt(remapped)
  }

  // 导入 recipe——重映射 id/currentVersionId，不导入 collectionIds/classificationId（归属导入方）
  const newCurrentVersionId = versionIdMap.get(file.recipe.currentVersionId)!
  const remappedRecipe: Recipe = {
    ...file.recipe,
    id: newRecipeId,
    currentVersionId: newCurrentVersionId,
    classificationId: null, // 导入后不归任何分类
    collectionIds: [], // 导入后不在任何收藏夹
  }
  await repo.putRecipe(remappedRecipe)

  // 取导入后的数据返回
  const versions = await repo.getVersionsByRecipe(newRecipeId)
  const attempts = await repo.getAttemptsByRecipe(newRecipeId)
  return { recipe: remappedRecipe, versions, attempts }
}

/** 生成 .recipe 文件名。 */
export function recipeFileName(title: string): string {
  const safe = title.replace(/[^\w一-鿿]/g, '_')
  return `${safe}.recipe.json`
}
