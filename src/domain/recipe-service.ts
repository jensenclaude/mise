import type { Recipe, RecipeVersion, Ingredient, Step } from '../db'
import type { Repository } from './repository'

// ── 类型 ─────────────────────────────────────────────────

/** 难度枚举，对齐 RecipeVersion.difficulty。 */
export type Difficulty = 'easy' | 'medium' | 'hard'

/** 难度标签映射，供 UI 共享（RecipeDetail / RecipeForm）。 */
export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: '简单',
  medium: '中等',
  hard: '复杂',
}

/**
 * 菜谱表单数据——UI 与领域服务之间的契约。
 * 包含 Recipe 级字段（classificationId）与 RecipeVersion 级字段（其余）。
 */
export interface RecipeFormData {
  title: string
  description: string | null
  ingredients: Ingredient[]
  steps: Step[]
  classificationId: string | null
  tags: string[]
  cookingTime: number | null // 分钟
  difficulty: Difficulty | null
  note: string | null
}

/** 创建菜谱后的返回值——调用方拿到 Recipe 与隐式 RecipeVersion。 */
export interface RecipeWithVersion {
  recipe: Recipe
  version: RecipeVersion
}

// ── 辅助 ─────────────────────────────────────────────────

function now(): string {
  return new Date().toISOString()
}

function generateId(): string {
  return crypto.randomUUID()
}

// ── 领域服务 ─────────────────────────────────────────────

/**
 * 创建一道菜谱：生成 Recipe + 隐式 RecipeVersion(versionNumber=1)，
 * currentVersionId 指向该版本，写入 Repository。
 * 菜名必填——空标题抛错。
 */
export async function createRecipe(
  repo: Repository,
  data: RecipeFormData,
): Promise<RecipeWithVersion> {
  if (!data.title.trim()) {
    throw new Error('菜名不能为空')
  }

  const recipeId = generateId()
  const versionId = generateId()
  const timestamp = now()

  const version: RecipeVersion = {
    id: versionId,
    recipeId,
    versionNumber: 1,
    title: data.title,
    description: data.description,
    ingredients: data.ingredients,
    steps: data.steps,
    tags: data.tags,
    coverImageRefs: [],
    cookingTime: data.cookingTime,
    difficulty: data.difficulty,
    note: data.note,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
  }

  const recipe: Recipe = {
    id: recipeId,
    currentVersionId: versionId,
    classificationId: data.classificationId,
    collectionIds: [],
    createdAt: timestamp,
    deletedAt: null,
  }

  await repo.putRecipe(recipe)
  await repo.putVersion(version)

  return { recipe, version }
}

/**
 * 编辑一道菜谱的当前版本——更新 RecipeVersion 内容字段与 Recipe 的 classificationId。
 * 版本号不变（仍为 v1），updatedAt 刷新。
 * 菜谱不存在时抛错。
 */
export async function updateRecipe(
  repo: Repository,
  recipeId: string,
  data: RecipeFormData,
): Promise<void> {
  if (!data.title.trim()) {
    throw new Error('菜名不能为空')
  }

  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) {
    throw new Error(`菜谱不存在: ${recipeId}`)
  }

  const version = await repo.getVersion(recipe.currentVersionId)
  if (!version) {
    throw new Error(`版本不存在: ${recipe.currentVersionId}`)
  }

  const updatedVersion: RecipeVersion = {
    ...version,
    title: data.title,
    description: data.description,
    ingredients: data.ingredients,
    steps: data.steps,
    tags: data.tags,
    cookingTime: data.cookingTime,
    difficulty: data.difficulty,
    note: data.note,
    updatedAt: now(),
  }

  const updatedRecipe: Recipe = {
    ...recipe,
    classificationId: data.classificationId,
  }

  await repo.putRecipe(updatedRecipe)
  await repo.putVersion(updatedVersion)
}

/**
 * 取一道菜的当前版本内容。
 * 菜谱或版本不存在时返回 undefined。
 */
export async function getCurrentVersion(
  repo: Repository,
  recipe: Recipe,
): Promise<RecipeVersion | undefined> {
  return repo.getVersion(recipe.currentVersionId)
}
