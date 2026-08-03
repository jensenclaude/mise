import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import {
  createRecipe,
  updateRecipe,
  getCurrentVersion,
  type RecipeFormData,
} from './recipe-service'
import type { Repository } from './repository'
import type { Classification } from '../db'

// ── 测试夹具 ─────────────────────────────────────────────

function makeClassification(overrides: Partial<Classification> = {}): Classification {
  return {
    id: 'cat-1',
    name: '家常菜',
    parentId: null,
    deletedAt: null,
    ...overrides,
  }
}

function fullFormData(overrides: Partial<RecipeFormData> = {}): RecipeFormData {
  return {
    title: '番茄炒蛋',
    description: '家常快手菜',
    ingredients: [
      { name: '番茄', amount: 2, unit: '个', optional: false },
      { name: '鸡蛋', amount: 3, unit: '个', optional: false },
    ],
    steps: [
      { order: 1, description: '番茄切块', duration: null, imageRefs: [] },
      { order: 2, description: '鸡蛋打散，下锅翻炒', duration: null, imageRefs: [] },
    ],
    classificationId: 'cat-1',
    tags: ['快手菜', '早餐'],
    cookingTime: 15,
    difficulty: 'easy',
    note: '注意火候，不要炒老',
    ...overrides,
  }
}

describe('RecipeService', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  // ── 切片 1：创建菜谱 → 取回一致 ──
  describe('createRecipe', () => {
    it('创建菜谱后按 id 取回，内容一致', async () => {
      await repo.putClassification(makeClassification())
      const data = fullFormData()

      const { recipe, version } = await createRecipe(repo, data)

      // Recipe 持久化，字段正确
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe).toEqual(recipe)
      expect(gotRecipe!.currentVersionId).toBe(version.id)
      expect(gotRecipe!.classificationId).toBe('cat-1')
      expect(gotRecipe!.deletedAt).toBeNull()
      expect(gotRecipe!.collectionIds).toEqual([])

      // Version 持久化，内容一致
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion).toEqual(version)
      expect(gotVersion!.versionNumber).toBe(1)
      expect(gotVersion!.recipeId).toBe(recipe.id)
      expect(gotVersion!.title).toBe('番茄炒蛋')
      expect(gotVersion!.ingredients).toHaveLength(2)
      expect(gotVersion!.steps).toHaveLength(2)
      expect(gotVersion!.tags).toEqual(['快手菜', '早餐'])
      expect(gotVersion!.cookingTime).toBe(15)
      expect(gotVersion!.difficulty).toBe('easy')
      expect(gotVersion!.note).toBe('注意火候，不要炒老')
    })

    it('currentVersionId 指向隐式创建的唯一版本', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData({ title: '可乐鸡翅' }))

      expect(recipe.currentVersionId).toBe(version.id)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(1)
      expect(versions[0].id).toBe(version.id)
      expect(versions[0].versionNumber).toBe(1)
    })

    it('菜名必填——空标题抛错', async () => {
      await expect(createRecipe(repo, fullFormData({ title: '' }))).rejects.toThrow()
    })

    it('created/updated 时间戳已设置', async () => {
      const { version } = await createRecipe(repo, fullFormData())

      expect(version.createdAt).toBeTruthy()
      expect(version.updatedAt).toBe(version.createdAt)
    })
  })

  // ── 切片 2：编辑持久化 ──
  describe('updateRecipe', () => {
    it('编辑任意字段后持久化', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '家常菜' }))
      await repo.putClassification(makeClassification({ id: 'cat-2', name: '肉类' }))
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const updated = fullFormData({
        title: '番茄炒蛋改良版',
        description: '改进版',
        ingredients: [
          { name: '番茄', amount: 3, unit: '个', optional: false },
          { name: '鸡蛋', amount: 4, unit: '个', optional: false },
          { name: '葱花', amount: null, unit: null, optional: true },
        ],
        steps: [
          { order: 1, description: '番茄切块', duration: null, imageRefs: [] },
          { order: 2, description: '鸡蛋打散', duration: null, imageRefs: [] },
          { order: 3, description: '热锅下油，先炒鸡蛋再放番茄', duration: null, imageRefs: [] },
        ],
        classificationId: 'cat-2',
        tags: ['快手菜', '下饭菜'],
        cookingTime: 20,
        difficulty: 'medium',
        note: '少放油，大火快炒',
      })

      await updateRecipe(repo, recipe.id, updated)

      // Version 字段更新
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.title).toBe('番茄炒蛋改良版')
      expect(gotVersion!.description).toBe('改进版')
      expect(gotVersion!.ingredients).toHaveLength(3)
      expect(gotVersion!.steps).toHaveLength(3)
      expect(gotVersion!.tags).toEqual(['快手菜', '下饭菜'])
      expect(gotVersion!.cookingTime).toBe(20)
      expect(gotVersion!.difficulty).toBe('medium')
      expect(gotVersion!.note).toBe('少放油，大火快炒')

      // Recipe 字段更新（classificationId 在 Recipe 上）
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe!.classificationId).toBe('cat-2')

      // updatedAt 已刷新为有效时间戳
      expect(gotVersion!.updatedAt).toBeTruthy()
    })

    it('编辑不存在的菜谱抛错', async () => {
      await expect(updateRecipe(repo, 'nonexistent', fullFormData())).rejects.toThrow()
    })

    it('编辑后版本号不变（仍为 v1）', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      await updateRecipe(repo, recipe.id, fullFormData({ title: '改个名' }))

      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.versionNumber).toBe(1)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(1)
    })
  })

  // ── 切片 3：软删后不在正常列表 ──
  describe('softDeleteRecipe', () => {
    it('软删后从活跃列表消失，但数据仍在', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      await repo.softDeleteRecipe(recipe.id)

      const active = await repo.getRecipes()
      expect(active).toHaveLength(0)

      // Recipe 仍存在（在回收站中）
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe).toBeDefined()
      expect(gotRecipe!.deletedAt).not.toBeNull()

      // Version 数据仍在
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion).toBeDefined()
    })

    it('软删后 getCurrentVersion 返回 undefined（通过 getVersionsByRecipe 为空）', async () => {
      const { recipe } = await createRecipe(repo, fullFormData())

      await repo.softDeleteRecipe(recipe.id)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(0)
    })
  })

  // ── 切片 4：getCurrentVersion 辅助函数 ──
  describe('getCurrentVersion', () => {
    it('返回 currentVersionId 指向的版本', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const current = await getCurrentVersion(repo, recipe)
      expect(current).toEqual(version)
    })

    it('菜谱不存在时返回 undefined', async () => {
      const fakeRecipe = {
        id: 'nonexistent',
        currentVersionId: 'nonexistent-v',
        classificationId: null,
        collectionIds: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      }
      const current = await getCurrentVersion(repo, fakeRecipe)
      expect(current).toBeUndefined()
    })
  })
})
