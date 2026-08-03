import type {
  Recipe,
  RecipeVersion,
  CookingAttempt,
  Classification,
  Collection,
  BinaryAsset,
} from '../db'
import type { Repository, BackupSnapshot } from './repository'

// ── 类型 ─────────────────────────────────────────────────

/** 可序列化的 BinaryAsset——Blob 转为 base64 字符串，用于 JSON 序列化。 */
export interface SerializableBinaryAsset {
  id: string
  dataBase64: string // Blob 转 base64
  type: string // MIME type（来自 Blob.type）
  createdAt: string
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

// ── Blob ↔ base64 转换 ──────────────────────────────────

/** 将 Blob 转为 base64 字符串与 MIME type。 */
async function blobToBase64(blob: Blob): Promise<{ dataBase64: string; type: string }> {
  const buffer = await blob.arrayBuffer()
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunkSize = 0x8000 // 32KB 分块，避免 spread 参数上限
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    binary += String.fromCharCode(...chunk)
  }
  return { dataBase64: btoa(binary), type: blob.type }
}

/** 将 base64 字符串与 MIME type 转回 Blob。 */
function base64ToBlob(dataBase64: string, type: string): Blob {
  const binary = atob(dataBase64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type })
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
 * 校验值是否为数组。
 */
function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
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

  const requiredArrays: Array<keyof BackupFile> = [
    'recipes',
    'versions',
    'attempts',
    'classifications',
    'collections',
    'assets',
  ]
  for (const key of requiredArrays) {
    if (!isArray(data[key])) {
      throw new Error(`备份文件格式错误：缺少 ${key} 数组`)
    }
  }

  return {
    version: 1,
    exportedAt: data.exportedAt,
    recipes: data.recipes as Recipe[],
    versions: data.versions as RecipeVersion[],
    attempts: data.attempts as CookingAttempt[],
    classifications: data.classifications as Classification[],
    collections: data.collections as Collection[],
    assets: data.assets as SerializableBinaryAsset[],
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
