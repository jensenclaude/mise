import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import {
  createCollection,
  renameCollection,
  deleteCollection,
  addToCollection,
  removeFromCollection,
  getRecipeCollections,
} from './collection-service'
import { createRecipe, type RecipeFormData } from './recipe-service'
import type { Repository } from './repository'

function formData(overrides: Partial<RecipeFormData> = {}): RecipeFormData {
  return {
    title: '测试菜',
    description: null,
    ingredients: [],
    steps: [],
    classificationId: null,
    tags: [],
    cookingTime: null,
    difficulty: null,
    note: null,
    coverImages: [],
    stepImages: [],
    ...overrides,
  }
}

describe('CollectionService', () => {
  let repo: Repository
  let recipeId: string

  beforeEach(async () => {
    repo = new InMemoryRepository()
    const { recipe } = await createRecipe(repo, formData())
    recipeId = recipe.id
  })

  describe('createCollection', () => {
    it('创建收藏夹', async () => {
      const col = await createCollection(repo, '拿手菜')
      expect(col.name).toBe('拿手菜')
      expect(col.isDefault).toBe(false)
      const got = await repo.getCollection(col.id)
      expect(got).toBeDefined()
    })
  })

  describe('renameCollection', () => {
    it('重命名收藏夹', async () => {
      const col = await createCollection(repo, '拿手菜')
      await renameCollection(repo, col.id, '家宴菜')
      expect((await repo.getCollection(col.id))!.name).toBe('家宴菜')
    })
  })

  describe('deleteCollection', () => {
    it('删除收藏夹本身', async () => {
      const col = await createCollection(repo, '拿手菜')
      await deleteCollection(repo, col.id)
      expect(await repo.getCollection(col.id)).toBeUndefined()
    })

    it('删除收藏夹时把菜谱里的 collectionId 也移除', async () => {
      const col = await createCollection(repo, '拿手菜')
      await addToCollection(repo, recipeId, col.id)
      await deleteCollection(repo, col.id)
      const recipe = await repo.getRecipe(recipeId)
      expect(recipe!.collectionIds).not.toContain(col.id)
    })
  })

  describe('addToCollection / removeFromCollection', () => {
    it('加菜到收藏夹', async () => {
      const col = await createCollection(repo, '拿手菜')
      await addToCollection(repo, recipeId, col.id)
      const recipe = await repo.getRecipe(recipeId)
      expect(recipe!.collectionIds).toContain(col.id)
    })

    it('重复加不重复', async () => {
      const col = await createCollection(repo, '拿手菜')
      await addToCollection(repo, recipeId, col.id)
      await addToCollection(repo, recipeId, col.id)
      const recipe = await repo.getRecipe(recipeId)
      expect(recipe!.collectionIds.filter((id) => id === col.id)).toHaveLength(1)
    })

    it('一道菜可属于多个收藏夹', async () => {
      const c1 = await createCollection(repo, '拿手菜')
      const c2 = await createCollection(repo, '家人最爱')
      await addToCollection(repo, recipeId, c1.id)
      await addToCollection(repo, recipeId, c2.id)
      const recipe = await repo.getRecipe(recipeId)
      expect(recipe!.collectionIds).toHaveLength(2)
    })

    it('从收藏夹移除菜', async () => {
      const col = await createCollection(repo, '拿手菜')
      await addToCollection(repo, recipeId, col.id)
      await removeFromCollection(repo, recipeId, col.id)
      const recipe = await repo.getRecipe(recipeId)
      expect(recipe!.collectionIds).not.toContain(col.id)
    })
  })

  describe('getRecipeCollections', () => {
    it('返回菜谱所属的全部收藏夹', async () => {
      const c1 = await createCollection(repo, '拿手菜')
      const c2 = await createCollection(repo, '家人最爱')
      await addToCollection(repo, recipeId, c1.id)
      await addToCollection(repo, recipeId, c2.id)
      const cols = await getRecipeCollections(repo, recipeId)
      expect(cols).toHaveLength(2)
      expect(cols.map((c) => c.name).sort()).toEqual(['家人最爱', '拿手菜'])
    })
  })
})
