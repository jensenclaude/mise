/** 生成 UUID——领域服务共享的 ID 生成工具。 */
export function generateId(): string {
  return crypto.randomUUID()
}
