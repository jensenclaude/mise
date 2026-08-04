/**
 * 图片处理工具——纯函数部分，可在 Node 测试环境验证。
 * Canvas/WebP 编码在 image-worker.ts，这里只放可测的计算逻辑。
 */

/** 图片用途决定目标最长边像素。 */
export const IMAGE_TARGETS = {
  cover: 1024,
  step: 720,
  attempt: 1024, // 成品照和封面同规格
} as const

export type ImageKind = keyof typeof IMAGE_TARGETS

/**
 * 等比缩放：给定原图宽高和目标最长边，返回缩放后的宽高。
 * 不放大——原图比目标小则保持原尺寸（避免放大模糊）。
 */
export function computeScaledSize(
  originalWidth: number,
  originalHeight: number,
  targetMaxEdge: number,
): { width: number; height: number } {
  if (originalWidth <= 0 || originalHeight <= 0) {
    return { width: originalWidth, height: originalHeight }
  }
  const maxEdge = Math.max(originalWidth, originalHeight)
  if (maxEdge <= targetMaxEdge) {
    return { width: originalWidth, height: originalHeight }
  }
  const scale = targetMaxEdge / maxEdge
  return {
    width: Math.round(originalWidth * scale),
    height: Math.round(originalHeight * scale),
  }
}

/** webp 压缩质量（0-1）。 */
export const WEBP_QUALITY = 0.8

/**
 * 判断浏览器环境是否支持 OffscreenCanvas（决定 Worker 是否可用）。
 * 在 Node 测试环境返回 false。
 */
export function supportsOffscreenCanvas(): boolean {
  return typeof OffscreenCanvas !== 'undefined'
}
