/** 生成 UUID——领域服务共享的 ID 生成工具。 */
export function generateId(): string {
  return crypto.randomUUID()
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
