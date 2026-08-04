import type {
  Recipe,
  RecipeVersion,
  CookingAttempt,
  Classification,
  Collection,
  BinaryAsset,
} from '../db'
import type { Repository, BackupSnapshot } from './repository'
import { blobToBase64, base64ToBlob } from './utils'

// ── 类型 ─────────────────────────────────────────────────

/** 可序列化的 BinaryAsset——Blob 转为 base64 字符串，用于 JSON 序列化。 */
export interface SerializableBinaryAsset {
  id: string
  dataBase64: string // Blob 转 base64
  type: string // MIME type（来自 Blob.type）
  createdAt: string
  refCount: number
}

/** 备份文件——全库快照的可移植 JSON 格式。 */
export interface BackupFile {
  version: 1 // 格式版本号
  exportedAt: string // 导出时间 ISO
  recipes: Recipe[]
  versions: RecipeVersion[]
  attempts: CookingAttempt[]
  classifications: Classification[]
  collections: Collection[]
  assets: SerializableBinaryAsset[]
}

// ── 领域服务 ─────────────────────────────────────────────

/**
 * 从 Repository 导出全库快照，生成可序列化的 BackupFile。
 * BinaryAsset 的 Blob 转为 base64 字符串，其余表直接保留。
 */
export async function createBackup(repo: Repository): Promise<BackupFile> {
  const snapshot: BackupSnapshot = await repo.exportAll()
  const assets: SerializableBinaryAsset[] = []
  for (const a of snapshot.assets) {
    const { dataBase64, type } = await blobToBase64(a.blob)
    assets.push({
      id: a.id,
      dataBase64,
      type,
      createdAt: a.createdAt,
      refCount: a.refCount,
    })
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    recipes: snapshot.recipes,
    versions: snapshot.versions,
    attempts: snapshot.attempts,
    classifications: snapshot.classifications,
    collections: snapshot.collections,
    assets,
  }
}

/**
 * 将 BackupFile 序列化为 JSON 字符串（用于浏览器下载保存）。
 */
export function serializeBackup(backup: BackupFile): string {
  return JSON.stringify(backup)
}

/**
 * 校验值是否为字符串。
 */
function isString(value: unknown): value is string {
  return typeof value === 'string'
}

/**
 * 校验值是否为对象（非 null、非数组）。
 */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * 校验值是否为字符串数组。
 */
function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === 'string')
}

/**
 * 校验值是否为可空字符串。
 */
function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string'
}

/**
 * 校验值是否为可空数字。
 */
function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number'
}

/**
 * 校验元素是否为结构合法的 Recipe（浅层校验关键字段类型）。
 */
function isValidRecipe(item: unknown): item is Recipe {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.currentVersionId) &&
    isNullableString(item.classificationId) &&
    Array.isArray(item.collectionIds) &&
    isString(item.createdAt) &&
    isNullableString(item.deletedAt)
  )
}

/**
 * 校验元素是否为结构合法的 RecipeVersion（浅层校验关键字段类型）。
 */
function isValidVersion(item: unknown): item is RecipeVersion {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.recipeId) &&
    typeof item.versionNumber === 'number' &&
    isString(item.title) &&
    isNullableString(item.description) &&
    Array.isArray(item.ingredients) &&
    Array.isArray(item.steps) &&
    Array.isArray(item.tags) &&
    Array.isArray(item.coverImageRefs) &&
    isNullableNumber(item.cookingTime) &&
    isNullableString(item.note) &&
    isString(item.createdAt) &&
    isString(item.updatedAt) &&
    isNullableString(item.deletedAt)
  )
}

/**
 * 校验元素是否为结构合法的 CookingAttempt（浅层校验关键字段类型）。
 */
function isValidAttempt(item: unknown): item is CookingAttempt {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.recipeId) &&
    typeof item.versionNumber === 'number' &&
    isString(item.date) &&
    isNullableString(item.narrative) &&
    Array.isArray(item.imageRefs)
  )
}

/**
 * 校验元素是否为结构合法的 Classification（浅层校验关键字段类型）。
 */
function isValidClassification(item: unknown): item is Classification {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.name) &&
    isNullableString(item.parentId) &&
    isNullableString(item.deletedAt)
  )
}

/**
 * 校验元素是否为结构合法的 Collection（浅层校验关键字段类型）。
 */
function isValidCollection(item: unknown): item is Collection {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.name) &&
    typeof item.isDefault === 'boolean'
  )
}

/**
 * 校验元素是否为结构合法的 SerializableBinaryAsset（浅层校验关键字段类型）。
 */
function isValidSerializableAsset(item: unknown): item is SerializableBinaryAsset {
  if (!isObject(item)) return false
  return (
    isString(item.id) &&
    isString(item.dataBase64) &&
    isString(item.type) &&
    isString(item.createdAt) &&
    typeof item.refCount === 'number'
  )
}

/** BackupSnapshot 的全部表名——从接口键派生，避免多处重复枚举。 */
const SNAPSHOT_KEYS = Object.keys({
  recipes: [] as Recipe[],
  versions: [] as RecipeVersion[],
  attempts: [] as CookingAttempt[],
  classifications: [] as Classification[],
  collections: [] as Collection[],
  assets: [] as SerializableBinaryAsset[],
}) as Array<keyof BackupSnapshot>

/**
 * 解析 JSON 字符串为 BackupFile，校验结构合法性。
 * 无效 JSON 或结构不符时抛错。
 */
export function parseBackup(json: string): BackupFile {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('备份文件不是有效的 JSON')
  }

  if (!isObject(data)) {
    throw new Error('备份文件格式错误：根元素必须是对象')
  }

  if (data.version !== 1) {
    throw new Error(`备份文件版本不支持：${data.version}`)
  }

  if (!isString(data.exportedAt)) {
    throw new Error('备份文件格式错误：缺少 exportedAt 字段')
  }

  for (const key of SNAPSHOT_KEYS) {
    if (!Array.isArray(data[key])) {
      throw new Error(`备份文件格式错误：缺少 ${key} 数组`)
    }
  }

  const recipes = data.recipes as unknown[]
  const versions = data.versions as unknown[]
  const attempts = data.attempts as unknown[]
  const classifications = data.classifications as unknown[]
  const collections = data.collections as unknown[]
  const assets = data.assets as unknown[]

  if (!recipes.every(isValidRecipe)) {
    throw new Error('备份文件格式错误：recipes 数组包含非法元素')
  }
  if (!versions.every(isValidVersion)) {
    throw new Error('备份文件格式错误：versions 数组包含非法元素')
  }
  if (!attempts.every(isValidAttempt)) {
    throw new Error('备份文件格式错误：attempts 数组包含非法元素')
  }
  if (!classifications.every(isValidClassification)) {
    throw new Error('备份文件格式错误：classifications 数组包含非法元素')
  }
  if (!collections.every(isValidCollection)) {
    throw new Error('备份文件格式错误：collections 数组包含非法元素')
  }
  if (!assets.every(isValidSerializableAsset)) {
    throw new Error('备份文件格式错误：assets 数组包含非法元素')
  }

  return {
    version: 1,
    exportedAt: data.exportedAt,
    recipes,
    versions,
    attempts,
    classifications,
    collections,
    assets,
  }
}

/**
 * 将 BackupFile 还原到 Repository——base64 转回 Blob，覆盖全部表。
 * 导入前应由 UI 层提示用户确认（覆盖操作不可撤销）。
 */
export async function restoreBackup(repo: Repository, backup: BackupFile): Promise<void> {
  const assets: BinaryAsset[] = backup.assets.map((a) => ({
    id: a.id,
    blob: base64ToBlob(a.dataBase64, a.type),
    createdAt: a.createdAt,
    refCount: a.refCount,
  }))

  const snapshot: BackupSnapshot = {
    recipes: backup.recipes,
    versions: backup.versions,
    attempts: backup.attempts,
    classifications: backup.classifications,
    collections: backup.collections,
    assets,
  }

  await repo.importAll(snapshot)
}
