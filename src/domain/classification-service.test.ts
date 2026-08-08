import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import {
  createSubClassification,
  renameClassification,
  countSubtree,
  getClassificationPath,
  getRootClassifications,
  getChildClassifications,
  moveClassification,
} from './classification-service'
import { makeClassification, fullFormData } from './test-helpers'
import { createRecipe } from './recipe-service'
import type { Repository } from './repository'

describe('ClassificationService', () => {
  let repo: Repository

  beforeEach(async () => {
    repo = new InMemoryRepository()
  })

  describe('createSubClassification', () => {
    it('在根目录创建分类（parentId=null）', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      expect(cat.name).toBe('肉类')
      expect(cat.parentId).toBeNull()
      const got = await repo.getClassification(cat.id)
      expect(got).toBeDefined()
    })

    it('在指定父分类下创建子分类', async () => {
      const parent = await createSubClassification(repo, '肉类', null)
      const child = await createSubClassification(repo, '牛肉', parent.id)
      expect(child.parentId).toBe(parent.id)
    })
  })

  describe('renameClassification', () => {
    it('重命名分类', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      await renameClassification(repo, cat.id, '肉菜')
      const got = await repo.getClassification(cat.id)
      expect(got!.name).toBe('肉菜')
    })

    it('重命名不影响子分类和菜谱', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      const child = await createSubClassification(repo, '牛肉', cat.id)
      const { recipe } = await createRecipe(repo, { ...fullFormData(), classificationId: cat.id })
      await renameClassification(repo, cat.id, '肉菜')
      const gotChild = await repo.getClassification(child.id)
      expect(gotChild!.parentId).toBe(cat.id) // 子分类父 id 不变
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe!.classificationId).toBe(cat.id) // 菜谱归属 id 不变
    })
  })

  describe('countSubtree', () => {
    it('统计空分类子树：0 子分类 0 菜谱', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      const count = await countSubtree(repo, cat.id)
      expect(count).toEqual({ subClassifications: 0, recipes: 0 })
    })

    it('统计含子分类和菜谱的子树', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      await createSubClassification(repo, '牛肉', meat.id)
      await createSubClassification(repo, '鸡肉', meat.id)
      await createRecipe(repo, { ...fullFormData({ title: '红烧牛肉' }), classificationId: meat.id })
      await createRecipe(repo, { ...fullFormData({ title: '宫保鸡丁' }), classificationId: (await repo.getClassifications()).find(c => c.name === '鸡肉')!.id })

      const count = await countSubtree(repo, meat.id)
      expect(count.subClassifications).toBe(2)
      expect(count.recipes).toBe(2) // meat 下 1 + 鸡肉下 1
    })

    it('统计多层嵌套子树', async () => {
      const a = await createSubClassification(repo, 'A', null)
      const b = await createSubClassification(repo, 'B', a.id)
      await createSubClassification(repo, 'C', b.id)
      const count = await countSubtree(repo, a.id)
      expect(count.subClassifications).toBe(2) // B, C
    })

    it('不含回收站中的分类和菜谱', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      await createSubClassification(repo, '牛肉', cat.id)
      await createRecipe(repo, { ...fullFormData(), classificationId: cat.id })
      await repo.softDeleteClassification(cat.id)
      // 软删后 getClassifications 不返回它，countSubtree 从活跃数据统计
      const count = await countSubtree(repo, cat.id)
      expect(count.subClassifications).toBe(0)
      expect(count.recipes).toBe(0)
    })
  })

  describe('getClassificationPath', () => {
    it('根分类的路径只有自己', async () => {
      const cat = await createSubClassification(repo, '肉类', null)
      const path = await getClassificationPath(repo, cat.id)
      expect(path.map((c) => c.name)).toEqual(['肉类'])
    })

    it('多层嵌套返回完整路径从根到当前', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      const beef = await createSubClassification(repo, '牛肉', meat.id)
      const path = await getClassificationPath(repo, beef.id)
      expect(path.map((c) => c.name)).toEqual(['肉类', '牛肉'])
    })
  })

  describe('getRootClassifications', () => {
    it('只返回根级分类（parentId=null）', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      await createSubClassification(repo, '汤类', null)
      await createSubClassification(repo, '牛肉', meat.id) // 子级，不算根
      const roots = await getRootClassifications(repo)
      expect(roots.length).toBe(2) // 肉类、汤类
      expect(roots.every((c) => c.parentId === null)).toBe(true)
    })
  })

  describe('getChildClassifications', () => {
    it('返回指定父分类的直接子分类', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      await createSubClassification(repo, '牛肉', meat.id)
      await createSubClassification(repo, '鸡肉', meat.id)
      await createSubClassification(repo, '汤类', null) // 根级，不是 meat 的子
      const children = await getChildClassifications(repo, meat.id)
      expect(children.length).toBe(2)
      expect(children.map((c) => c.name).sort()).toEqual(['牛肉', '鸡肉'])
    })
  })

  // ── moveClassification ──
  describe('moveClassification', () => {
    it('正常移动到另一个分类下', async () => {
      const a = await createSubClassification(repo, 'A', null)
      const b = await createSubClassification(repo, 'B', null)
      const c = await createSubClassification(repo, 'C', null)
      await moveClassification(repo, c.id, a.id)
      const children = await getChildClassifications(repo, a.id)
      expect(children.map((x) => x.name)).toEqual(['C'])
      const rootCats = await getRootClassifications(repo)
      expect(rootCats.map((x) => x.name).sort()).toEqual(['A', 'B'])
    })

    it('移动到根级（parentId=null）', async () => {
      const a = await createSubClassification(repo, 'A', null)
      const c = await createSubClassification(repo, 'C', a.id)
      await moveClassification(repo, c.id, null)
      const rootCats = await getRootClassifications(repo)
      expect(rootCats.map((x) => x.name).sort()).toEqual(['A', 'C'])
    })

    it('不能移动到自身', async () => {
      const a = await createSubClassification(repo, 'A', null)
      await expect(moveClassification(repo, a.id, a.id)).rejects.toThrow('不能移动到自身')
    })

    it('不能移动到直接子分类下（防循环）', async () => {
      const a = await createSubClassification(repo, 'A', null)
      const b = await createSubClassification(repo, 'B', a.id)
      await expect(moveClassification(repo, a.id, b.id)).rejects.toThrow('不能移动到自身子分类下')
    })

    it('不能移动到深层子分类下（防循环）', async () => {
      const a = await createSubClassification(repo, 'A', null)
      const b = await createSubClassification(repo, 'B', a.id)
      const c = await createSubClassification(repo, 'C', b.id)
      await expect(moveClassification(repo, a.id, c.id)).rejects.toThrow('不能移动到自身子分类下')
    })
  })
})
