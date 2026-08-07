import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { createRecipe, type RecipeFormData } from './recipe-service'
import { recordAttempt } from './cooking-attempt-service'
import {
  exportRecipe,
  parseRecipeFile,
  importRecipe,
  type RecipeExportFile,
} from './recipe-export-service'
import type { Repository } from './repository'

function formData(overrides: Partial<RecipeFormData> = {}): RecipeFormData {
  return {
    title: '宫保鸡丁',
    description: '经典川菜',
    ingredients: [{ name: '鸡胸肉', amount: 300, unit: 'g', optional: false }],
    steps: [{ order: 1, description: '切丁翻炒', duration: 300, imageRefs: [] }],
    classificationId: null,
    tags: ['快手菜', '辣'],
    cookingTime: 20,
    difficulty: 'medium',
    note: '注意火候',
    coverImages: [],
    stepImages: [[]],
    ...overrides,
  }
}

describe('RecipeExportService', () => {
  let repo: Repository
  let recipeId: string

  beforeEach(async () => {
    repo = new InMemoryRepository()
    const { recipe } = await createRecipe(repo, formData())
    recipeId = recipe.id
    await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: '太咸了' })
  })

  describe('exportRecipe', () => {
    it('导出包含 recipe + 全部版本 + 全部 attempt + assets', async () => {
      const exported = await exportRecipe(repo, recipeId)
      expect(exported.recipe.id).toBe(recipeId)
      expect(exported.versions).toHaveLength(1)
      expect(exported.attempts).toHaveLength(1)
      expect(exported.versions[0].title).toBe('宫保鸡丁')
      expect(exported.attempts[0].narrative).toBe('太咸了')
    })

    it('导出的版本含完整字段', async () => {
      const exported = await exportRecipe(repo, recipeId)
      const v = exported.versions[0]
      expect(v.ingredients).toHaveLength(1)
      expect(v.steps).toHaveLength(1)
      expect(v.tags).toEqual(['快手菜', '辣'])
      expect(v.cookingTime).toBe(20)
      expect(v.difficulty).toBe('medium')
      expect(v.note).toBe('注意火候')
    })
  })

  describe('parseRecipeFile + importRecipe', () => {
    it('往返无损：导出→解析→导入→数据一致', async () => {
      const exported = await exportRecipe(repo, recipeId)
      const json = JSON.stringify(exported)
      const parsed = parseRecipeFile(json)

      const repo2 = new InMemoryRepository()
      const imported = await importRecipe(repo2, parsed)

      // 验证版本（title 在 RecipeVersion 上，不在 Recipe 上）
      const versions = await repo2.getVersionsByRecipe(imported.recipe.id)
      expect(versions).toHaveLength(1)
      expect(versions[0].title).toBe('宫保鸡丁')
      expect(versions[0].tags).toEqual(['快手菜', '辣'])
      // 验证 attempt
      const attempts = await repo2.getAttemptsByRecipe(imported.recipe.id)
      expect(attempts).toHaveLength(1)
      expect(attempts[0].narrative).toBe('太咸了')
    })

    it('导入后 id 重新生成（避免冲突）', async () => {
      const exported = await exportRecipe(repo, recipeId)
      const json = JSON.stringify(exported)
      const parsed = parseRecipeFile(json)

      const repo2 = new InMemoryRepository()
      const imported = await importRecipe(repo2, parsed)

      // recipe id 应该是新的
      expect(imported.recipe.id).not.toBe(recipeId)
      // 但内容一致
      expect(imported.recipe.collectionIds).toEqual([])
    })

    it('非法 JSON 抛错', () => {
      expect(() => parseRecipeFile('not json')).toThrow()
    })

    it('缺少必要字段抛错', () => {
      expect(() => parseRecipeFile(JSON.stringify({ foo: 'bar' }))).toThrow()
    })
  })
})
