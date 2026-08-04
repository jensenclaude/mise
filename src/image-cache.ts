/**
 * 图片 objectURL 缓存——模块级单例。
 * 首次取 asset 后建 objectURL 存入 Map，后续命中缓存。
 * asset 删除时 revokeObjectURL 并清缓存，避免悬空 URL。
 */
import type { Repository } from './domain/repository'

const cache = new Map<string, string>() // assetId → objectURL

/** 取图片的 objectURL，命中缓存则零延迟。 */
export async function getImageUrl(repo: Repository, assetId: string): Promise<string | null> {
  const cached = cache.get(assetId)
  if (cached) return cached
  const asset = await repo.getAsset(assetId)
  if (!asset) return null
  const url = URL.createObjectURL(asset.blob)
  cache.set(assetId, url)
  return url
}

/** asset 被删除时调用——revoke URL 并清缓存。 */
export function evictAsset(assetId: string): void {
  const url = cache.get(assetId)
  if (url) {
    URL.revokeObjectURL(url)
    cache.delete(assetId)
  }
}

/** 清空全部缓存（如导入备份覆盖前）。 */
export function clearImageCache(): void {
  for (const url of cache.values()) {
    URL.revokeObjectURL(url)
  }
  cache.clear()
}
