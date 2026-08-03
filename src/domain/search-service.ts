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
