/** 搜索可匹配的全部字段——菜名、食材、收藏夹名、attempt 叙述。 */
export interface SearchableFields {
  title: string
  ingredientNames: string[]
  collectionNames: string[]
  attemptNarratives: string[]
}

/**
 * 判断菜谱的可搜索字段是否匹配搜索词。
 *
 * 匹配范围：菜名、食材名、收藏夹名、CookingAttempt 叙述。
 * 匹配规则：子串、忽略大小写、忽略首尾空白。
 * 空搜索词（trim 后为空）始终返回 true。
 */
export function matchesQuery(fields: SearchableFields, query: string): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  if (fields.title.toLowerCase().includes(q)) return true
  if (fields.ingredientNames.some((n) => n.toLowerCase().includes(q))) return true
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

// ── 多键排序 ─────────────────────────────────────────────

/** 排序键。title=菜名，createdAt=菜谱创建时间（不变），updatedAt=当前版本最近修改时间，difficulty=难度，cookingTime=耗时。 */
export type SortKey = 'title' | 'createdAt' | 'updatedAt' | 'difficulty' | 'cookingTime'

/** 排序配置：键 + 方向。 */
export interface SortConfig {
  key: SortKey
  direction: SortOrder
}

/** 可排序的菜谱项——由 RecipeListItem 适配而来。 */
export interface SortableItem {
  id: string
  title: string
  createdAt: string
  updatedAt: string
  difficulty: 'easy' | 'medium' | 'hard' | null
  cookingTime: number | null
}

/** 排序键的中文显示名。 */
export const SORT_KEY_LABELS: Record<SortKey, string> = {
  title: '名称',
  createdAt: '创建时间',
  updatedAt: '修改时间',
  difficulty: '难度',
  cookingTime: '耗时',
}

/** 全部排序键（UI 顺序）。 */
export const SORT_KEYS: SortKey[] = ['title', 'createdAt', 'updatedAt', 'difficulty', 'cookingTime']

const DIFFICULTY_ORDER: Record<'easy' | 'medium' | 'hard', number> = {
  easy: 1,
  medium: 2,
  hard: 3,
}

function keyValue(item: SortableItem, key: SortKey): string | number | null {
  switch (key) {
    case 'title': return item.title
    case 'createdAt': return item.createdAt
    case 'updatedAt': return item.updatedAt
    case 'difficulty': return item.difficulty ? DIFFICULTY_ORDER[item.difficulty] : null
    case 'cookingTime': return item.cookingTime
  }
}

/**
 * 多级排序比较：主键 → 菜名（同方向）→ id（同方向）。
 * 主键为 difficulty/cookingTime 且值为 null 时，null 恒排末尾（不随方向反转）。
 */
export function compareItems(a: SortableItem, b: SortableItem, config: SortConfig): number {
  const dir = config.direction === 'asc' ? 1 : -1
  const key = config.key

  // ── 主键 ──
  const av = keyValue(a, key)
  const bv = keyValue(b, key)
  if (av === null && bv === null) {
    // 都为 null，交给 tie-break
  } else if (av === null) {
    return 1 // a 恒排后
  } else if (bv === null) {
    return -1 // b 恒排后
  } else {
    let cmp: number
    if (key === 'title') {
      cmp = a.title.localeCompare(b.title, 'zh', { numeric: true, sensitivity: 'base' })
    } else if (typeof av === 'string') {
      cmp = av < bv ? -1 : av > bv ? 1 : 0
    } else {
      cmp = (av as number) - (bv as number)
    }
    if (cmp !== 0) return cmp * dir
  }

  // ── tie-break：菜名（同方向）──
  const titleCmp = a.title.localeCompare(b.title, 'zh', { numeric: true, sensitivity: 'base' })
  if (titleCmp !== 0) return titleCmp * dir

  // ── tie-break：id（同方向）──
  return (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) * dir
}

/** 把 RecipeListItem 适配为可排序项（RecipeList + SearchView 共用）。 */
import type { Recipe, RecipeVersion } from '../db'

export interface RecipeListItem {
  recipe: Recipe
  version: RecipeVersion
}

export function toSortable(item: RecipeListItem): SortableItem {
  return {
    id: item.recipe.id,
    title: item.version.title,
    createdAt: item.recipe.createdAt,
    updatedAt: item.recipe.lastModifiedAt,
    difficulty: item.version.difficulty,
    cookingTime: item.version.cookingTime,
  }
}

