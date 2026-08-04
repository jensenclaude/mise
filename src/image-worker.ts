/**
 * 图片处理 Worker——在后台线程做 resize + webp 压缩。
 * 用 OffscreenCanvas + createImageBitmap（含 EXIF 方向修正）。
 *
 * 主线程不支持 OffscreenCanvas 时，由 processImage 主线程版本降级（见 image-pipeline.ts）。
 */

import { computeScaledSize, WEBP_QUALITY, type ImageKind, IMAGE_TARGETS } from './domain/image-utils'

interface WorkerRequest {
  blob: Blob
  kind: ImageKind
}

interface WorkerResponse {
  ok: true
  blob: Blob
  width: number
  height: number
}

interface WorkerErrorResponse {
  ok: false
  error: string
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { blob, kind } = e.data
  try {
    const target = IMAGE_TARGETS[kind]
    // imageOrientation: 'from-image' 让浏览器按 EXIF 自动旋转
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    const { width, height } = computeScaledSize(bitmap.width, bitmap.height, target)

    const canvas = new OffscreenCanvas(width, height)
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()

    const webpBlob = await canvas.convertToBlob({ type: 'image/webp', quality: WEBP_QUALITY })
    const response: WorkerResponse = { ok: true, blob: webpBlob, width, height }
    ;(self as unknown as Worker).postMessage(response, [webpBlob])
  } catch (err) {
    const response: WorkerErrorResponse = { ok: false, error: (err as Error).message }
    ;(self as unknown as Worker).postMessage(response)
  }
}

export {} // 确保模块隔离
