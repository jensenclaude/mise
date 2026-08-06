import type { Collection, Recipe } from '../db'
import type { Repository } from './repository'
import { generateId } from './utils'

/** 创建一个收藏夹。 */
export async function createCollection(
  repo: Repository,
  name: string,
): Promise<Collection> {
  const col: Collection = {
    id: generateId(),
    name,
    isDefault: false,
  }
  await repo.putCollection(col)
  return col
}

/** 重命名收藏夹。 */
export async function renameCollection(
  repo: Repository,
  id: string,
  newName: string,
): Promise<void> {
  const col = await repo.getCollection(id)
  if (!col) throw new Error(`收藏夹不存在: ${id}`)
  await repo.putCollection({ ...col, name: newName })
}

/**
 * 删除收藏夹——删 Collection 本身，并从所有菜谱的 collectionIds 中移除该 id。
 * 从 Collection 移除一道菜只是断开关系，菜本身不动（见 CONTEXT.md）。
 */
export async function deleteCollection(repo: Repository, id: string): Promise<void> {
  // 从所有含此 collectionId 的菜谱中移除
  const recipes = await repo.getRecipes()
  for (const r of recipes) {
    if (r.collectionIds.includes(id)) {
      await repo.putRecipe({
        ...r,
        collectionIds: r.collectionIds.filter((cid) => cid !== id),
      })
    }
  }
  await repo.deleteCollection(id)
}

/** 加菜到收藏夹——在 Recipe.collectionIds 里加 collectionId（去重）。 */
export async function addToCollection(
  repo: Repository,
  recipeId: string,
  collectionId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)
  if (recipe.collectionIds.includes(collectionId)) return // 已在夹子里
  await repo.putRecipe({
    ...recipe,
    collectionIds: [...recipe.collectionIds, collectionId],
  })
}

/** 从收藏夹移除菜——从 Recipe.collectionIds 里去掉 collectionId。 */
export async function removeFromCollection(
  repo: Repository,
  recipeId: string,
  collectionId: string,
): Promise<void> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)
  await repo.putRecipe({
    ...recipe,
    collectionIds: recipe.collectionIds.filter((cid) => cid !== collectionId),
  })
}

/** 返回一道菜所属的全部 Collection。 */
export async function getRecipeCollections(
  repo: Repository,
  recipeId: string,
): Promise<Collection[]> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) return []
  const all = await repo.getCollections()
  return all.filter((c) => recipe.collectionIds.includes(c.id))
}
