import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { createRecipe } from './recipe-service'
import { recordAttempt } from './cooking-attempt-service'
import {
  trashRecipe,
  trashClassification,
  listTrash,
  listTrashClassifications,
  restoreRecipe,
  restoreClassification,
  permanentlyDeleteRecipe,
  permanentlyDeleteClassification,
} from './trash-service'
import { makeClassification, makeRecipe, makeVersion, makeAttempt, fullFormData } from './test-helpers'
import type { Repository } from './repository'

describe('TrashService', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  // ── 切片 1：软删菜谱 → 进回收站 ──
  describe('trashRecipe + listTrash', () => {
    it('软删菜谱后，菜谱及其版本与制作记录进入回收站', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())
      const attempt = await recordAttempt(repo, recipe.id, {
        date: '2026-01-10',
        narrative: '第一次做',
      })

      await trashRecipe(repo, recipe.id)

      // 从活跃列表消失
      const active = await repo.getRecipes()
      expect(active).toHaveLength(0)

      // 出现在回收站，含版本与制作记录
      const trash = await listTrash(repo)
      expect(trash).toHaveLength(1)
      expect(trash[0].recipe.id).toBe(recipe.id)
      expect(trash[0].recipe.deletedAt).not.toBeNull()
      expect(trash[0].versions).toHaveLength(1)
      expect(trash[0].versions[0].id).toBe(version.id)
      expect(trash[0].attempts).toHaveLength(1)
      expect(trash[0].attempts[0].id).toBe(attempt.id)
    })

    it('回收站按删除时间倒序排列', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))
      await repo.putRecipe(makeRecipe({ id: 'r3', currentVersionId: 'v3' }))
      await repo.putVersion(makeVersion({ id: 'v3', recipeId: 'r3' }))

      // 按不同时间软删
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', deletedAt: '2026-01-10T00:00:00.000Z' }),
      )
      await repo.putRecipe(
        makeRecipe({ id: 'r2', currentVersionId: 'v2', deletedAt: '2026-03-15T00:00:00.000Z' }),
      )
      await repo.putRecipe(
        makeRecipe({ id: 'r3', currentVersionId: 'v3', deletedAt: '2026-02-20T00:00:00.000Z' }),
      )

      const trash = await listTrash(repo)
      expect(trash).toHaveLength(3)
      expect(trash[0].recipe.id).toBe('r2') // 3月
      expect(trash[1].recipe.id).toBe('r3') // 2月
      expect(trash[2].recipe.id).toBe('r1') // 1月
    })

    it('软删不存在的菜谱时不抛错', async () => {
      await expect(trashRecipe(repo, 'nonexistent')).resolves.not.toThrow()
    })

    it('已软删的菜谱再次 trashRecipe 不重复操作', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await trashRecipe(repo, 'r1')
      const firstTrash = await listTrash(repo)
      const firstDeletedAt = firstTrash[0].recipe.deletedAt

      await trashRecipe(repo, 'r1')
      const secondTrash = await listTrash(repo)
      expect(secondTrash).toHaveLength(1)
      expect(secondTrash[0].recipe.deletedAt).toBe(firstDeletedAt)
    })
  })

  // ── 切片 2：恢复菜谱 → 回原位 ──
  describe('restoreRecipe', () => {
    it('恢复菜谱后，菜谱及其版本与制作记录回到活跃状态', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())
      const attempt = await recordAttempt(repo, recipe.id, {
        date: '2026-01-10',
        narrative: null,
      })

      await trashRecipe(repo, recipe.id)
      await restoreRecipe(repo, recipe.id)

      // 回到活跃列表
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe(recipe.id)
      expect(active[0].deletedAt).toBeNull()

      // 版本与制作记录恢复可见
      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(1)
      expect(versions[0].id).toBe(version.id)
      expect(versions[0].deletedAt).toBeNull()

      const attempts = await repo.getAttemptsByRecipe(recipe.id)
      expect(attempts).toHaveLength(1)
      expect(attempts[0].id).toBe(attempt.id)

      // 回收站为空
      const trash = await listTrash(repo)
      expect(trash).toHaveLength(0)
    })

    it('恢复不在回收站的菜谱时不操作', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await restoreRecipe(repo, 'r1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
    })
  })

  // ── 切片 3：彻底删除 → 永久销毁 ──
  describe('permanentlyDeleteRecipe', () => {
    it('彻底删除菜谱及其全部版本与制作记录', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())
      const attempt = await recordAttempt(repo, recipe.id, {
        date: '2026-01-10',
        narrative: '唯一一次',
      })

      await trashRecipe(repo, recipe.id)
      await permanentlyDeleteRecipe(repo, recipe.id)

      // 永久消失
      expect(await repo.getRecipe(recipe.id)).toBeUndefined()
      expect(await repo.getVersion(version.id)).toBeUndefined()
      expect(await repo.getAttempt(attempt.id)).toBeUndefined()

      // 回收站也清空
      const trash = await listTrash(repo)
      expect(trash).toHaveLength(0)
    })

    it('彻底删除不存在的菜谱时不抛错', async () => {
      await expect(permanentlyDeleteRecipe(repo, 'nonexistent')).resolves.not.toThrow()
    })

    it('彻底删除活跃菜谱时不操作（须先进回收站）', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      await permanentlyDeleteRecipe(repo, 'r1')

      // 活跃菜谱仍在
      expect(await repo.getRecipe('r1')).toBeDefined()
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
    })
  })

  // ── 切片 4：分类级联软删（树语义）──
  describe('trashClassification 级联软删', () => {
    it('删除分类时，其下菜谱进入回收站', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))
      // 不属于该分类的菜谱不受影响
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))

      await trashClassification(repo, 'cat-1')

      // 分类被软删
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(0)

      // r1 进回收站（含版本与制作记录），r2 不受影响
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r2')

      const trash = await listTrash(repo)
      expect(trash).toHaveLength(1)
      expect(trash[0].recipe.id).toBe('r1')
      expect(trash[0].versions).toHaveLength(1)
      expect(trash[0].attempts).toHaveLength(1)

      const trashCats = await listTrashClassifications(repo)
      expect(trashCats).toHaveLength(1)
      expect(trashCats[0].id).toBe('cat-1')
    })

    it('删除分类时级联软删子分类（树语义）', async () => {
      // 嵌套结构：肉类 → 牛肉 → 炖牛肉
      await repo.putClassification(makeClassification({ id: 'cat-meat', name: '肉类' }))
      await repo.putClassification(
        makeClassification({ id: 'cat-beef', name: '牛肉', parentId: 'cat-meat' }),
      )
      await repo.putClassification(
        makeClassification({ id: 'cat-stew', name: '炖牛肉', parentId: 'cat-beef' }),
      )
      // 三个分类各有一道菜
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-meat' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r2', currentVersionId: 'v2', classificationId: 'cat-beef' }),
      )
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r3', currentVersionId: 'v3', classificationId: 'cat-stew' }),
      )
      await repo.putVersion(makeVersion({ id: 'v3', recipeId: 'r3' }))
      // 不属于该子树的菜谱不受影响
      await repo.putClassification(makeClassification({ id: 'cat-soup', name: '汤类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r4', currentVersionId: 'v4', classificationId: 'cat-soup' }),
      )
      await repo.putVersion(makeVersion({ id: 'v4', recipeId: 'r4' }))

      await trashClassification(repo, 'cat-meat')

      // 子树全部分类被软删
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
      expect(cats[0].id).toBe('cat-soup')

      // 子树全部菜谱进回收站
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r4')

      const trash = await listTrash(repo)
      expect(trash).toHaveLength(3)
      const trashedIds = trash.map((t) => t.recipe.id).sort()
      expect(trashedIds).toEqual(['r1', 'r2', 'r3'])

      const trashCats = await listTrashClassifications(repo)
      expect(trashCats).toHaveLength(3)
      const trashedCatIds = trashCats.map((c) => c.id).sort()
      expect(trashedCatIds).toEqual(['cat-beef', 'cat-meat', 'cat-stew'])
    })

    it('软删分类时级联的版本与 attempt 一并 inTrash', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a2', recipeId: 'r1' }))

      await trashClassification(repo, 'cat-1')

      const trash = await listTrash(repo)
      expect(trash[0].versions).toHaveLength(1)
      expect(trash[0].versions[0].deletedAt).not.toBeNull()
      expect(trash[0].attempts).toHaveLength(2)
    })
  })

  // ── 切片 5：恢复分类（树语义）──
  describe('restoreClassification 级联恢复', () => {
    it('恢复分类时一并恢复其下菜谱', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      await trashClassification(repo, 'cat-1')
      await restoreClassification(repo, 'cat-1')

      // 分类恢复
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
      expect(cats[0].id).toBe('cat-1')
      expect(cats[0].deletedAt).toBeNull()

      // 菜谱恢复
      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r1')
      expect(active[0].deletedAt).toBeNull()

      // 版本与制作记录恢复
      const versions = await repo.getVersionsByRecipe('r1')
      expect(versions).toHaveLength(1)
      expect(versions[0].deletedAt).toBeNull()

      const attempts = await repo.getAttemptsByRecipe('r1')
      expect(attempts).toHaveLength(1)

      // 回收站清空
      expect(await listTrash(repo)).toHaveLength(0)
      expect(await listTrashClassifications(repo)).toHaveLength(0)
    })

    it('恢复分类时级联恢复子分类（树语义）', async () => {
      // 嵌套结构：肉类 → 牛肉 → 炖牛肉
      await repo.putClassification(makeClassification({ id: 'cat-meat', name: '肉类' }))
      await repo.putClassification(
        makeClassification({ id: 'cat-beef', name: '牛肉', parentId: 'cat-meat' }),
      )
      await repo.putClassification(
        makeClassification({ id: 'cat-stew', name: '炖牛肉', parentId: 'cat-beef' }),
      )
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-meat' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r2', currentVersionId: 'v2', classificationId: 'cat-beef' }),
      )
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r3', currentVersionId: 'v3', classificationId: 'cat-stew' }),
      )
      await repo.putVersion(makeVersion({ id: 'v3', recipeId: 'r3' }))

      await trashClassification(repo, 'cat-meat')
      await restoreClassification(repo, 'cat-meat')

      // 全部分类恢复
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(3)

      // 全部菜谱恢复
      const active = await repo.getRecipes()
      expect(active).toHaveLength(3)

      // 回收站清空
      expect(await listTrash(repo)).toHaveLength(0)
      expect(await listTrashClassifications(repo)).toHaveLength(0)
    })

    it('恢复不在回收站的分类时不操作', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))

      await restoreClassification(repo, 'cat-1')

      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
    })
  })

  // ── 切片 6：可见性——回收站内容被正常查询排除 ──
  describe('回收站内容被正常视图排除', () => {
    it('软删菜谱后不在 getRecipes 结果中', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))

      await trashRecipe(repo, 'r1')

      const active = await repo.getRecipes()
      expect(active).toHaveLength(1)
      expect(active[0].id).toBe('r2')
    })

    it('软删菜谱后不在搜索结果中', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2', title: '番茄鸡蛋汤' }))

      await trashRecipe(repo, 'r1')

      expect(await repo.queryRecipesByTitle('番茄')).toHaveLength(1)
      expect((await repo.queryRecipesByTitle('番茄'))[0].id).toBe('r2')
    })

    it('软删菜谱后其标签不在 getAllTags 结果中', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', tags: ['快手菜'] }))
      await repo.putRecipe(makeRecipe({ id: 'r2', currentVersionId: 'v2' }))
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2', tags: ['下饭菜'] }))

      await trashRecipe(repo, 'r1')

      const tags = await repo.getAllTags()
      expect(tags).toEqual(['下饭菜'])
    })

    it('软删分类后不在 getClassifications 结果中', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putClassification(makeClassification({ id: 'cat-2', name: '汤类' }))

      await trashClassification(repo, 'cat-1')

      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
      expect(cats[0].id).toBe('cat-2')
    })

    it('软删菜谱后 getVersionsByRecipe 与 getAttemptsByRecipe 返回空', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      await trashRecipe(repo, 'r1')

      expect(await repo.getVersionsByRecipe('r1')).toHaveLength(0)
      expect(await repo.getAttemptsByRecipe('r1')).toHaveLength(0)
    })
  })

  // ── 切片 7：回收站分类列表排序 ──
  describe('listTrashClassifications 按删除时间倒序', () => {
    it('分类回收站按删除时间倒序排列', async () => {
      await repo.putClassification(
        makeClassification({ id: 'cat-1', deletedAt: '2026-01-10T00:00:00.000Z' }),
      )
      await repo.putClassification(
        makeClassification({ id: 'cat-2', deletedAt: '2026-03-15T00:00:00.000Z' }),
      )
      await repo.putClassification(
        makeClassification({ id: 'cat-3', deletedAt: '2026-02-20T00:00:00.000Z' }),
      )

      const trashCats = await listTrashClassifications(repo)
      expect(trashCats).toHaveLength(3)
      expect(trashCats[0].id).toBe('cat-2') // 3月
      expect(trashCats[1].id).toBe('cat-3') // 2月
      expect(trashCats[2].id).toBe('cat-1') // 1月
    })
  })

  // ── 切片 8：彻底删除分类 ──
  describe('permanentlyDeleteClassification', () => {
    it('彻底删除分类及其子树（子分类 + 菜谱 + 版本 + CookingAttempt）', async () => {
      // 嵌套结构：肉类 → 牛肉
      await repo.putClassification(makeClassification({ id: 'cat-meat', name: '肉类' }))
      await repo.putClassification(
        makeClassification({ id: 'cat-beef', name: '牛肉', parentId: 'cat-meat' }),
      )
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-meat' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r2', currentVersionId: 'v2', classificationId: 'cat-beef' }),
      )
      await repo.putVersion(makeVersion({ id: 'v2', recipeId: 'r2' }))

      await trashClassification(repo, 'cat-meat')
      await permanentlyDeleteClassification(repo, 'cat-meat')

      // 全部永久消失
      expect(await repo.getClassification('cat-meat')).toBeUndefined()
      expect(await repo.getClassification('cat-beef')).toBeUndefined()
      expect(await repo.getRecipe('r1')).toBeUndefined()
      expect(await repo.getRecipe('r2')).toBeUndefined()
      expect(await repo.getVersion('v1')).toBeUndefined()
      expect(await repo.getVersion('v2')).toBeUndefined()
      expect(await repo.getAttempt('a1')).toBeUndefined()

      // 回收站清空
      expect(await listTrash(repo)).toHaveLength(0)
      expect(await listTrashClassifications(repo)).toHaveLength(0)
    })

    it('彻底删除不存在的分类时不抛错', async () => {
      await expect(permanentlyDeleteClassification(repo, 'nonexistent')).resolves.not.toThrow()
    })

    it('彻底删除活跃分类时不操作（须先进回收站）', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))

      await permanentlyDeleteClassification(repo, 'cat-1')

      // 活跃分类仍在
      expect(await repo.getClassification('cat-1')).toBeDefined()
      const cats = await repo.getClassifications()
      expect(cats).toHaveLength(1)
    })
  })
})
