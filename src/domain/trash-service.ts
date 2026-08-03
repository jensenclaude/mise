import type { Classification } from '../db'
import type { Repository, TrashItem } from './repository'

// ── 领域服务：回收站 ─────────────────────────────────────

/** 按 deletedAt 倒序排列的比较器（最新的删除排最前）。 */
function byDeletedAtDesc<T extends { deletedAt: string | null }>(a: T, b: T): number {
  return (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')
}

/**
 * 软删除一道菜谱——菜谱及其版本、CookingAttempt 进入回收站。
 * 菜谱不存在或已在回收站时不操作（幂等）。
 */
export async function trashRecipe(
  repo: Repository,
  recipeId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe || recipe.deletedAt !== null) return
  await repo.softDeleteRecipe(recipeId)
}

/**
 * 软删除一个分类——分类及其子树（子分类 + 菜谱 + 版本 + CookingAttempt）进入回收站。
 * 分类不存在或已在回收站时不操作（幂等）。
 * 级联按树语义实现：递归软删所有子分类及其下菜谱。
 */
export async function trashClassification(
  repo: Repository,
  classificationId: string,
): Promise<void> {
  const cat = await repo.getClassification(classificationId)
  if (!cat || cat.deletedAt !== null) return
  await repo.softDeleteClassification(classificationId)
}

/**
 * 列出回收站中的全部菜谱（含其版本与 CookingAttempt），按删除时间倒序排列。
 */
export async function listTrash(repo: Repository): Promise<TrashItem[]> {
  const items = await repo.listTrash()
  return items.sort((a, b) => byDeletedAtDesc(a.recipe, b.recipe))
}

/**
 * 列出回收站中的全部分类，按删除时间倒序排列。
 */
export async function listTrashClassifications(
  repo: Repository,
): Promise<Classification[]> {
  const cats = await repo.listTrashClassifications()
  return cats.sort(byDeletedAtDesc)
}

/**
 * 从回收站恢复一道菜谱——菜谱及其版本、CookingAttempt 回到活跃状态。
 * 菜谱不在回收站时不操作。
 */
export async function restoreRecipe(
  repo: Repository,
  recipeId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe || recipe.deletedAt === null) return
  await repo.restoreFromTrash(recipeId)
}

/**
 * 从回收站恢复一个分类——分类及其子树（子分类 + 菜谱）回到活跃状态。
 * 分类不在回收站时不操作。
 * 级联按树语义实现：递归恢复所有子分类及其下菜谱。
 */
export async function restoreClassification(
  repo: Repository,
  classificationId: string,
): Promise<void> {
  const cat = await repo.getClassification(classificationId)
  if (!cat || cat.deletedAt === null) return
  await repo.restoreClassificationFromTrash(classificationId)
}

/**
 * 彻底删除一道菜谱——永久移除菜谱及其全部版本与 CookingAttempt。
 * 删除后不可恢复。菜谱不存在或不在回收站时不操作。
 */
export async function permanentlyDeleteRecipe(
  repo: Repository,
  recipeId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe || recipe.deletedAt === null) return
  await repo.deleteRecipe(recipeId)
}

/**
 * 彻底删除一个分类——永久移除分类及其子树（子分类 + 菜谱 + 版本 + CookingAttempt）。
 * 删除后不可恢复。分类不存在或不在回收站时不操作。
 */
export async function permanentlyDeleteClassification(
  repo: Repository,
  classificationId: string,
): Promise<void> {
  const cat = await repo.getClassification(classificationId)
  if (!cat || cat.deletedAt === null) return
  await repo.deleteClassification(classificationId)
}
