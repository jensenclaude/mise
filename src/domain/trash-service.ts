import type { Classification } from '../db'
import type { Repository, TrashItem } from './repository'

// ── 领域服务：回收站 ─────────────────────────────────────

/**
 * 软删除一道菜谱——菜谱及其版本、制作记录进入回收站。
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
 * 软删除一个分类——分类及其子树（子分类 + 菜谱 + 版本 + attempt）进入回收站。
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
 * 列出回收站中的全部菜谱（含其版本与制作记录），按删除时间倒序排列。
 */
export async function listTrash(repo: Repository): Promise<TrashItem[]> {
  const items = await repo.listTrash()
  return items.sort((a, b) =>
    (b.recipe.deletedAt ?? '').localeCompare(a.recipe.deletedAt ?? ''),
  )
}

/**
 * 列出回收站中的全部分类，按删除时间倒序排列。
 */
export async function listTrashClassifications(
  repo: Repository,
): Promise<Classification[]> {
  const cats = await repo.listTrashClassifications()
  return cats.sort((a, b) =>
    (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''),
  )
}

/**
 * 从回收站恢复一道菜谱——菜谱及其版本、制作记录回到活跃状态。
 * 若所属分类也被软删，一并恢复（避免菜谱成为孤儿）。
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
 * 彻底删除一道菜谱——永久移除菜谱及其全部版本与制作记录。
 * 删除后不可恢复。菜谱不存在时不操作。
 */
export async function permanentlyDeleteRecipe(
  repo: Repository,
  recipeId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) return
  await repo.deleteRecipe(recipeId)
}
