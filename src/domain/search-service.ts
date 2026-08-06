/** 搜索可匹配的全部字段——菜名、食材、标签、收藏夹名、attempt 叙述。 */
export interface SearchableFields {
  title: string
  ingredientNames: string[]
  tags: string[]
  collectionNames: string[]
  attemptNarratives: string[]
}

/**
 * 判断菜谱的可搜索字段是否匹配搜索词。
 *
 * 匹配范围：菜名、食材名、标签、收藏夹名、CookingAttempt 叙述。
 * 匹配规则：子串、忽略大小写、忽略首尾空白。
 * 空搜索词（trim 后为空）始终返回 true。
 */
export function matchesQuery(fields: SearchableFields, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (fields.title.toLowerCase().includes(q)) return true
  if (fields.ingredientNames.some((n) => n.toLowerCase().includes(q))) return true
  if (fields.tags.some((t) => t.toLowerCase().includes(q))) return true
  if (fields.collectionNames.some((c) => c.toLowerCase().includes(q))) return true
  if (fields.attemptNarratives.some((n) => n?.toLowerCase().includes(q))) return true
  return false
}

/** 排序方向。 */
export type SortOrder = 'asc' | 'desc'

/**
 * 按标题自然排序比较两个菜名。
 *
 * 自然排序：数字部分按数值比较（"番茄2" < "番茄10"），而非字典序。
 * 用 localeCompare 的 numeric 选项实现；中文按 zh locale 排序，
 * sensitivity: 'base' 忽略大小写与声调。
 *
 * 返回值适合 Array.sort，已按 order 方向处理：
 * - 'asc'：A→Z（"番茄2" 在 "番茄10" 前）
 * - 'desc'：Z→A（"番茄10" 在 "番茄2" 前）
 */
export function compareTitles(a: string, b: string, order: SortOrder): number {
  const cmp = a.localeCompare(b, 'zh', { numeric: true, sensitivity: 'base' })
  return order === 'asc' ? cmp : -cmp
}

