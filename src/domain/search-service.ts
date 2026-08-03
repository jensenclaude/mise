import type { Recipe } from '../db'
import type { Repository } from './repository'

/**
 * 判断标题与食材名列表是否匹配搜索词。
 *
 * 匹配规则：
 * - 子串匹配
 * - 忽略大小写
 * - 忽略搜索词首尾空白
 * - 空搜索词（trim 后为空）始终返回 true——空关键词恢复完整列表
 *
 * 此纯函数供领域服务与 UI 共享，确保匹配逻辑一致。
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

/**
 * 搜索活跃菜谱：覆盖当前版本（currentVersion）菜名 + 该版本所有 Ingredient.name。
 *
 * 匹配规则同 matchesQuery：子串、忽略大小写、忽略首尾空白。
 * 只返回活跃菜谱（inTrash=false）。
 * 空关键词（trim 后为空）返回全部活跃菜谱列表。
 */
export async function searchRecipes(
  repo: Repository,
  query: string,
): Promise<Recipe[]> {
  const active = await repo.getRecipes()

  // 空关键词恢复完整列表
  const q = query.trim()
  if (!q) return active

  const matched: Recipe[] = []
  for (const r of active) {
    const version = await repo.getVersion(r.currentVersionId)
    if (!version) continue
    if (matchesQuery(version.title, version.ingredients.map((ing) => ing.name), q)) {
      matched.push(r)
    }
  }
  return matched
}
