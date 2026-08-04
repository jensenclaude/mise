/**
 * 图片处理管线入口——对外暴露 processImage(blob, kind)。
 * 优先用 Worker（OffscreenCanvas）后台处理，不支持时降级到主线程 Canvas。
 */

import { computeScaledSize, WEBP_QUALITY, IMAGE_TARGETS, supportsOffscreenCanvas, type ImageKind } from './domain/image-utils'

let worker: Worker | null = null

function getWorker(): Worker | null {
  if (!supportsOffscreenCanvas()) return null
  if (!worker) {
    worker = new Worker(new URL('./image-worker.ts', import.meta.url), { type: 'module' })
  }
  return worker
}

/** 主线程降级处理——Worker 不可用时的回退。 */
async function processOnMainThread(blob: Blob, kind: ImageKind): Promise<Blob> {
  const target = IMAGE_TARGETS[kind]
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
  const { width, height } = computeScaledSize(bitmap.width, bitmap.height, target)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (out) => (out ? resolve(out) : reject(new Error('toBlob returned null'))),
      'image/webp',
      WEBP_QUALITY,
    )
  })
}

/**
 * 处理一张图片：resize + webp 压缩。
 * 返回压缩后的 webp Blob。Worker 不可用时降级到主线程。
 */
export async function processImage(blob: Blob, kind: ImageKind): Promise<Blob> {
  const w = getWorker()
  if (!w) {
    return processOnMainThread(blob, kind)
  }
  return new Promise((resolve, reject) => {
    const handler = (e: MessageEvent) => {
      w.removeEventListener('message', handler)
      if (e.data.ok) {
        resolve(e.data.blob as Blob)
      } else {
        reject(new Error(e.data.error))
      }
    }
    w.addEventListener('message', handler)
    // 不 transfer 输入 blob（Worker 需要读取它），仅 Worker 返回时 transfer 输出
    w.postMessage({ blob, kind })
  })
}
