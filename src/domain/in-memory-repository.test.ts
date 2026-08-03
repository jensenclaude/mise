import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import type { Recipe, RecipeVersion, CookingAttempt, Classification } from '../db'
import type { Repository } from './repository'

// ── 测试夹具 ─────────────────────────────────────────────

function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
  return {
    id: 'recipe-1',
    currentVersionId: 'v1',
    classificationId: null,
    collectionIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

function makeVersion(overrides: Partial<RecipeVersion> = {}): RecipeVersion {
  return {
    id: 'v1',
    recipeId: 'recipe-1',
    versionNumber: 1,
    title: '番茄炒蛋',
    description: null,
    ingredients: [{ name: '番茄', amount: 2, unit: '个', optional: false }],
    steps: [{ order: 1, description: '打蛋', duration: null, imageRefs: [] }],
    tags: [],
    coverImageRefs: [],
    cookingTime: 15,
    difficulty: 'easy',
    note: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    deletedAt: null,
    ...overrides,
  }
}

function makeAttempt(overrides: Partial<CookingAttempt> = {}): CookingAttempt {
  return {
    id: 'a1',
    recipeId: 'recipe-1',
    versionNumber: 1,
    date: '2026-01-02T00:00:00.000Z',
    narrative: null,
    imageRefs: [],
    ...overrides,
  }
}

function makeClassification(overrides: Partial<Classification> = {}): Classification {
  return {
    id: 'cat-1',
    name: '家常菜',
    parentId: null,
    deletedAt: null,
    ...overrides,
  }
}

describe('InMemoryRepository', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  // ── 切片 1：创建 recipe 后按 id 取回 ──
  describe('recipe CRUD', () => {
    it('创建 recipe + version 后按 id 取回', async () => {
      const recipe = makeRecipe()
      const version = makeVersion()

      await repo.putRecipe(recipe)
      await repo.putVersion(version)

      const got = await repo.getRecipe('recipe-1')
      expect(got).toEqual(recipe)

      const gotVersion = await repo.getVersion('v1')
      expect(gotVersion).toEqual(version)
    })

    it('getRecipes 返回活跃菜谱列表', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))

      const recipes = await repo.getRecipes()
      expect(recipes).toHaveLength(2)
      expect(recipes.map((r) => r.id).sort()).toEqual(['r1', 'r2'])
    })

    it('putRecipe 覆盖已有记录', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1' }))
      await repo.putRecipe(makeRecipe({ id: 'r1', classificationId: 'cat-1' }))

      const got = await repo.getRecipe('r1')
      expect(got?.classificationId).toBe('cat-1')
    })

    it('deleteRecipe 彻底删除菜谱及其版本与制作记录', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      await repo.deleteRecipe('r1')

      expect(await repo.getRecipe('r1')).toBeUndefined()
      expect(await repo.getVersion('v1')).toBeUndefined()
      expect(await repo.getAttempt('a1')).toBeUndefined()
    })

    it('putRecipe 深拷贝——修改原对象不污染存储', async () => {
      const recipe = makeRecipe({ id: 'r1', collectionIds: ['c1'] })
      await repo.putRecipe(recipe)

      recipe.collectionIds.push('c2')

      const got = await repo.getRecipe('r1')
      expect(got?.collectionIds).toEqual(['c1'])
    })

    it('putVersion 深拷贝——修改原对象不污染存储', async () => {
      const version = makeVersion({ id: 'v1', recipeId: 'r1', tags: ['早餐'] })
      await repo.putVersion(version)

      version.tags.push('减脂')

      const got = await repo.getVersion('v1')
      expect(got?.tags).toEqual(['早餐'])
    })
  })

  // ── 切片 2：搜索 ──
  describe('搜索', () => {
    it('按菜名搜索——大小写容错', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2', title: '可乐鸡翅' }))

      const results = await repo.queryRecipesByTitle('番茄')
      expect(results).toHaveLength(1)
      expect(results[0].id).toBe('r1')
    })

    it('按菜名搜索——空白容错', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))

      const results = await repo.queryRecipesByTitle('  番茄  ')
      expect(results).toHaveLength(1)
      expect(results[0].id).toBe('r1')
    })

    it('按食材名搜索', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(
        makeVersion({
          id: 'v1',
          recipeId: 'r1',
          ingredients: [{ name: '鸡胸肉', amount: 200, unit: 'g', optional: false }],
        }),
      )
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(
        makeVersion({
          id: 'v2',
          recipeId: 'r2',
          ingredients: [{ name: '番茄', amount: 2, unit: '个', optional: false }],
        }),
      )

      const results = await repo.queryRecipesByIngredient('鸡胸')
      expect(results).toHaveLength(1)
      expect(results[0].id).toBe('r1')
    })

    it('空查询返回空结果', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      expect(await repo.queryRecipesByTitle('')).toHaveLength(0)
      expect(await repo.queryRecipesByIngredient('   ')).toHaveLength(0)
    })
  })

  // ── 切片 2b：getAllTags ──
  describe('getAllTags', () => {
    it('返回所有活跃菜谱的标签去重列表', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', tags: ['快手菜', '早餐'] }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2', tags: ['早餐', '减脂餐'] }))

      const tags = await repo.getAllTags()
      expect(tags).toEqual(['减脂餐', '快手菜', '早餐'])
    })

    it('不含回收站菜谱的标签', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', tags: ['快手菜'] }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2', tags: ['下饭菜'] }))

      await repo.softDeleteRecipe('r2')

      const tags = await repo.getAllTags()
      expect(tags).toEqual(['快手菜'])
    })
  })

  // ── 切片 3：TrashBin ──
  describe('TrashBin', () => {
    it('软删除一道菜后，它从活跃列表消失、出现在回收站', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      await repo.softDeleteRecipe('r1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(0)

      const trash = await repo.listTrash()
      expect(trash).toHaveLength(1)
      expect(trash[0].recipe.id).toBe('r1')
      expect(trash[0].recipe.deletedAt).not.toBeNull()
      expect(trash[0].versions).toHaveLength(1)
      expect(trash[0].attempts).toHaveLength(1)
    })

    it('软删除的菜谱不出现在搜索结果中', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))

      await repo.softDeleteRecipe('r1')

      expect(await repo.queryRecipesByTitle('番茄')).toHaveLength(0)
      expect(await repo.queryRecipesByIngredient('番茄')).toHaveLength(0)
    })

    it('从回收站恢复一道菜后，它回到活跃列表', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.softDeleteRecipe('r1')

      await repo.restoreFromTrash('r1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].deletedAt).toBeNull()

      const trash = await repo.listTrash()
      expect(trash).toHaveLength(0)
    })

    it('restoreFromTrash 恢复菜谱时一并恢复被软删的分类', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await repo.softDeleteClassification('cat-1')
      await repo.restoreFromTrash('r1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r1')

      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
      expect(cats[0].id).toBe('cat-1')
    })

    it('软删菜谱后 getVersionsByRecipe / getAttemptsByRecipe 返回空', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      await repo.softDeleteRecipe('r1')

      expect(await repo.getVersionsByRecipe('r1')).toHaveLength(0)
      expect(await repo.getAttemptsByRecipe('r1')).toHaveLength(0)
    })

    it('彻底删除一道菜后，它从回收站也消失', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))
      await repo.softDeleteRecipe('r1')

      await repo.deleteRecipe('r1')

      expect(await repo.getRecipe('r1')).toBeUndefined()
      expect(await repo.listTrash()).toHaveLength(0)
      expect(await repo.getVersion('v1')).toBeUndefined()
      expect(await repo.getAttempt('a1')).toBeUndefined()
    })
  })

  // ── 切片 4：删除分类级联软删菜谱 ──
  describe('级联软删', () => {
    it('删除分类时，其下菜谱进入回收站', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r2', currentVersionId: 'v2', classificationId: null }),
      )
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))

      await repo.softDeleteClassification('cat-1')

      // 分类被软删
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(0)

      // r1 进回收站，r2 不受影响
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r2')

      const trash = await repo.listTrash()
      expect(trash).toHaveLength(1)
      expect(trash[0].recipe.id).toBe('r1')
    })

    it('listTrashClassifications 返回软删的分类', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await repo.softDeleteClassification('cat-1')

      const trashCats = await repo.listTrashClassifications()
      expect(trashCats).toHaveLength(1)
      expect(trashCats[0].id).toBe('cat-1')
      expect(trashCats[0].deletedAt).not.toBeNull()
    })

    it('restoreClassificationFromTrash 恢复分类及其下菜谱', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await repo.softDeleteClassification('cat-1')
      await repo.restoreClassificationFromTrash('cat-1')

      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
      expect(cats[0].id).toBe('cat-1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r1')
    })
  })

  // ── 切片 5：Backup 往返完整性 ──
  describe('Backup 往返', () => {
    it('导出后导入到新 repo，数据一致', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      const snapshot = await repo.exportAll()

      const repo2 = new InMemoryRepository()
      await repo2.importAll(snapshot)

      expect(await repo2.getRecipe('r1')).toEqual(await repo.getRecipe('r1'))
      expect(await repo2.getVersion('v1')).toEqual(await repo.getVersion('v1'))
      expect(await repo2.getAttempt('a1')).toEqual(await repo.getAttempt('a1'))
      expect(await repo2.getClassification('cat-1')).toEqual(
        await repo.getClassification('cat-1'),
      )
    })

    it('导出包含回收站数据', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.softDeleteRecipe('r1')

      const snapshot = await repo.exportAll()

      expect(snapshot.recipes).toHaveLength(1)
      expect(snapshot.recipes[0].deletedAt).not.toBeNull()
    })

    it('导入替换全部数据', async () => {
      await repo.putRecipe(makeRecipe({ id: 'old', currentVersionId: 'v-old' }))
      await repo.putVersion(makeVersion({ id: 'v-old', recipeId: 'old' }))

      await repo.importAll({
        recipes: [makeRecipe({ id: 'new', currentVersionId: 'v-new' })],
        versions: [makeVersion({ id: 'v-new', recipeId: 'new' })],
        attempts: [],
        classifications: [],
        collections: [],
        assets: [],
      })

      expect(await repo.getRecipe('old')).toBeUndefined()
      expect(await repo.getRecipe('new')).toBeDefined()
    })
  })

  // ── 切片 6：CookingAttempt 引用与计数 ──
  describe('CookingAttempt', () => {
    it('同一道菜的多条制作记录按 recipeId 列出', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1', date: '2026-01-01' }))
      await repo.putAttempt(makeAttempt({ id: 'a2', recipeId: 'r1', date: '2026-01-02' }))

      const attempts = await repo.getAttemptsByRecipe('r1')
      expect(attempts).toHaveLength(2)
    })

    it('narrative 可为空——只记制作次数', async () => {
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1', narrative: null }))

      const got = await repo.getAttempt('a1')
      expect(got?.narrative).toBeNull()
    })

    it('narrative 可后补后改', async () => {
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1', narrative: null }))

      await repo.putAttempt(
        makeAttempt({ id: 'a1', recipeId: 'r1', narrative: '太咸了，下次少放盐' }),
      )

      const got = await repo.getAttempt('a1')
      expect(got?.narrative).toBe('太咸了，下次少放盐')
    })
  })
})
