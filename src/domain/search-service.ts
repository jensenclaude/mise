/**
 * 判断标题与食材名列表是否匹配搜索词。
 *
 * 匹配规则：
 * - 子串匹配
 * - 忽略大小写
 * - 忽略搜索词首尾空白
 * - 空搜索词（trim 后为空）始终返回 true——空关键词恢复完整列表
 *
 * 此纯函数供 UI 与领域层共享，确保匹配逻辑一致。
 * 活跃菜谱过滤（deletedAt == null）由 Repository.getRecipes() 保证，
 * 搜索层不重复实现。
 */
export function matchesQuery(
  title: string,
  ingredientNames: string[],
  query: string,
): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (title.toLowerCase().includes(q)) return true
  return ingredientNames.some((name) => name.toLowerCase().includes(q))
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

