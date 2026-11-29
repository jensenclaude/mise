import type { Ingredient, Step } from '../db'
import { validateRecipeFile, type RecipeExportFile } from './recipe-export-service'
import type { RecipeFormData } from './recipe-service'

export type RecipeImport =
  | { kind: 'recipe'; data: RecipeExportFile }
  | { kind: 'draft'; data: RecipeFormData }

function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field}不能为空`)
  return value.trim()
}

function optionalText(value: unknown, field: string): string | null {
  if (value == null) return null
  if (typeof value !== 'string') throw new Error(`${field}应为文本`)
  return value.trim() || null
}

function optionalTime(value: unknown, field: string): number | null {
  if (value == null) return null
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error(`${field}应为非负整数`)
  }
  return value
}

function parseIngredient(value: unknown, index: number): Ingredient {
  const label = `第 ${index + 1} 项食材`
  if (!isObject(value)) throw new Error(`${label}格式不正确`)
  const { amount, optional } = value
  if (optional != null && typeof optional !== 'boolean') {
    throw new Error(`${label}的 optional 应为 true 或 false`)
  }
  if (typeof amount === 'number' && (!Number.isFinite(amount) || amount < 0)) {
    throw new Error(`${label}用量应为非负数或文本`)
  }
  return {
    name: requiredText(value.name, `${label}名称`),
    amount: typeof amount === 'number' ? amount : optionalText(amount, `${label}用量`),
    unit: optionalText(value.unit, `${label}单位`),
    optional: optional ?? false,
  }
}

function parseStep(value: unknown, index: number): Step {
  const label = `第 ${index + 1} 步`
  if (!isObject(value)) throw new Error(`${label}格式不正确`)
  return {
    order: index + 1,
    description: requiredText(value.description, `${label}的做法`),
    duration: optionalTime(value.duration, `${label}时长（秒）`),
    imageRefs: [],
  }
}

function parseDraft(value: Record<string, unknown>): RecipeFormData {
  if (value.version !== 1) throw new Error('不支持此菜谱草稿版本')
  if (!Array.isArray(value.ingredients)) throw new Error('食材 ingredients 应为列表')
  if (!Array.isArray(value.steps)) throw new Error('步骤 steps 应为列表')

  const difficulty = value.difficulty ?? null
  if (difficulty !== null && difficulty !== 'easy' && difficulty !== 'medium' && difficulty !== 'hard') {
    throw new Error('难度 difficulty 应为 easy、medium 或 hard')
  }

  const steps = value.steps.map(parseStep)
  return {
    title: requiredText(value.title, '菜名'),
    description: optionalText(value.description, '简短描述'),
    ingredients: value.ingredients.map(parseIngredient),
    steps,
    classificationId: null,
    cookingTime: optionalTime(value.cookingTime, '烹饪时间（分钟）'),
    difficulty,
    note: optionalText(value.note, '备注'),
    coverImages: [],
    stepImages: steps.map(() => []),
  }
}

/** 接受完整单菜谱导出和供快捷指令使用的菜谱草稿。 */
export function parseRecipeImport(text: string): RecipeImport {
  const trimmed = text.trim()
  const fenced = trimmed.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i)
  const json = fenced?.[1] ?? trimmed
  if (!json.trim()) throw new Error('请先粘贴菜谱 JSON')

  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    throw new Error('无效的 JSON 格式')
  }
  if (isObject(value) && value.format === 'mise-recipe-draft') {
    return { kind: 'draft', data: parseDraft(value) }
  }
  return { kind: 'recipe', data: validateRecipeFile(value) }
}
