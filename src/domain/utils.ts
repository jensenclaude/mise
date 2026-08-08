/** 生成 UUID——领域服务共享的 ID 生成工具。 */
export function generateId(): string {
  // secure context（https/localhost）下 crypto.randomUUID 可用
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  // 非 secure context（http 局域网，如手机测试 dev server）下 randomUUID 不可用，
  // 用 getRandomValues 生成符合 v4 规范的 UUID
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
    bytes[8] = (bytes[8] & 0x3f) | 0x80 // variant
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0'))
    return [hex.slice(0, 4), hex.slice(4, 6), hex.slice(6, 8), hex.slice(8, 10), hex.slice(10, 16)]
      .map((h) => h.join(''))
      .join('-')
  }
  // 最后兜底
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// ── Blob ↔ base64 转换 ──────────────────────────────────

/** 将 Blob 转为 base64 字符串与 MIME type。 */
export async function blobToBase64(blob: Blob): Promise<{ dataBase64: string; type: string }> {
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
export function base64ToBlob(dataBase64: string, type: string): Blob {
  const binary = atob(dataBase64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type })
}

/** 触发浏览器下载——Blob + createObjectURL + a.click + revokeObjectURL */
export function downloadBlob(content: string, filename: string, mimeType = 'application/json') {
  const blob = new Blob([content], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
