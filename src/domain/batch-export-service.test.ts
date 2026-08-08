import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { exportBatch, parseBatchFile, importBatch } from './batch-export-service'
import { createSubClassification } from './classification-service'
import { createRecipe } from './recipe-service'
import { fullFormData } from './test-helpers'
import type { Repository } from './repository'

describe('BatchExportService', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  describe('exportBatch', () => {
    it('导出空选中返回空树', async () => {
      const result = await exportBatch(repo, [], [])
      expect(result.tree).toEqual([])
      expect(result.rootRecipes).toEqual([])
      expect(result.format).toBe('mise-batch-export')
    })

    it('导出单个分类含子分类和 recipe', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      const beef = await createSubClassification(repo, '牛肉', meat.id)
      const { recipe } = await createRecipe(repo, fullFormData({ title: '红烧牛肉', classificationId: beef.id }))
      const { recipe: r2 } = await createRecipe(repo, fullFormData({ title: '番茄炒蛋', classificationId: meat.id }))

      const result = await exportBatch(repo, [meat.id], [])
      expect(result.tree).toHaveLength(1)
      expect(result.tree[0].name).toBe('肉类')
      expect(result.tree[0].children).toHaveLength(1)
      expect(result.tree[0].children[0].name).toBe('牛肉')
      expect(result.tree[0].recipes).toHaveLength(1)
      expect(result.tree[0].recipes[0].versions[0].title).toBe('番茄炒蛋')
      expect(result.tree[0].children[0].recipes).toHaveLength(1)
      expect(result.tree[0].children[0].recipes[0].versions[0].title).toBe('红烧牛肉')
      expect(result.rootRecipes).toEqual([])
    })

    it('选中 recipe 不在选中分类树内时放入 rootRecipes', async () => {
      const { recipe } = await createRecipe(repo, fullFormData({ title: '白切鸡' }))
      const result = await exportBatch(repo, [], [recipe.id])
      expect(result.tree).toEqual([])
      expect(result.rootRecipes).toHaveLength(1)
      expect(result.rootRecipes[0].versions[0].title).toBe('白切鸡')
    })

    it('选中 recipe 在选中分类树内时不重复出现在 rootRecipes', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      const { recipe } = await createRecipe(repo, fullFormData({ title: '红烧牛肉', classificationId: meat.id }))
      const result = await exportBatch(repo, [meat.id], [recipe.id])
      expect(result.rootRecipes).toEqual([])
      expect(result.tree[0].recipes).toHaveLength(1)
    })
  })

  describe('parseBatchFile', () => {
    it('合法 JSON 正常解析', () => {
      const json = JSON.stringify({
        format: 'mise-batch-export',
        version: 1,
        exportedAt: '2026-01-01',
        tree: [],
        rootRecipes: [],
      })
      const parsed = parseBatchFile(json)
      expect(parsed.format).toBe('mise-batch-export')
    })

    it('非 JSON 抛错', () => {
      expect(() => parseBatchFile('not json')).toThrow('无效的 JSON')
    })

    it('缺少 format 字段抛错', () => {
      expect(() => parseBatchFile(JSON.stringify({ version: 1, tree: [], rootRecipes: [] }))).toThrow('不是合法的批量导出文件')
    })
  })

  describe('importBatch', () => {
    it('导出→导入往返：分类和 recipe 都恢复', async () => {
      const meat = await createSubClassification(repo, '肉类', null)
      const beef = await createSubClassification(repo, '牛肉', meat.id)
      await createRecipe(repo, fullFormData({ title: '红烧牛肉', classificationId: beef.id }))
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋', classificationId: meat.id }))
      await createRecipe(repo, fullFormData({ title: '白切鸡', classificationId: null }))

      // 导出
      const rootRecipe = (await repo.getRecipes()).find((r) => r.classificationId === null)!
      const exported = await exportBatch(repo, [meat.id], [rootRecipe.id])
      const json = JSON.stringify(exported)

      // 导入到新 repo
      const repo2 = new InMemoryRepository()
      await importBatch(repo2, parseBatchFile(json))

      const cats = await repo2.getClassifications()
      expect(cats.map((c) => c.name).sort()).toEqual(['牛肉', '肉类'])
      const recipes = await repo2.getRecipes()
      expect(recipes).toHaveLength(3)
      expect(recipes.map((r) => r.classificationId).some((id) => id !== null)).toBe(true)
    })

    it('同名分类合并：已存在的分类不重复创建，子项放其下', async () => {
      // 先在目标库建一个同名分类
      const existingMeat = await createSubClassification(repo, '肉类', null)

      // 从源数据导出（另一个 repo）
      const repoSrc = new InMemoryRepository()
      const srcMeat = await createSubClassification(repoSrc, '肉类', null)
      const srcBeef = await createSubClassification(repoSrc, '牛肉', srcMeat.id)
      await createRecipe(repoSrc, fullFormData({ title: '红烧牛肉', classificationId: srcBeef.id }))
      const exported = await exportBatch(repoSrc, [srcMeat.id], [])

      // 导入到目标库——肉类应合并到已有
      await importBatch(repo, parseBatchFile(JSON.stringify(exported)))

      const cats = await repo.getClassifications()
      // 不应有两个"肉类"
      const meatCats = cats.filter((c) => c.name === '肉类')
      expect(meatCats).toHaveLength(1)
      expect(meatCats[0].id).toBe(existingMeat.id)

      // 牛肉应在已有肉类下
      const beefCats = cats.filter((c) => c.name === '牛肉')
      expect(beefCats).toHaveLength(1)
      expect(beefCats[0].parentId).toBe(existingMeat.id)

      // recipe 归到牛肉下
      const recipes = await repo.getRecipes()
      expect(recipes).toHaveLength(1)
      expect(recipes[0].classificationId).toBe(beefCats[0].id)
    })

    it('rootRecipes 导入后 classificationId 为 null', async () => {
      const repoSrc = new InMemoryRepository()
      const { recipe } = await createRecipe(repoSrc, fullFormData({ title: '白切鸡' }))
      const exported = await exportBatch(repoSrc, [], [recipe.id])

      await importBatch(repo, parseBatchFile(JSON.stringify(exported)))

      const recipes = await repo.getRecipes()
      expect(recipes).toHaveLength(1)
      expect(recipes[0].classificationId).toBeNull()
    })

    it('多级嵌套树导入', async () => {
      const repoSrc = new InMemoryRepository()
      const a = await createSubClassification(repoSrc, 'A', null)
      const b = await createSubClassification(repoSrc, 'B', a.id)
      const c = await createSubClassification(repoSrc, 'C', b.id)
      await createRecipe(repoSrc, fullFormData({ title: '菜谱C', classificationId: c.id }))
      const exported = await exportBatch(repoSrc, [a.id], [])

      await importBatch(repo, parseBatchFile(JSON.stringify(exported)))

      const cats = await repo.getClassifications()
      expect(cats.map((x) => x.name).sort()).toEqual(['A', 'B', 'C'])
      const catA = cats.find((x) => x.name === 'A')!
      const catB = cats.find((x) => x.name === 'B')!
      const catC = cats.find((x) => x.name === 'C')!
      expect(catB.parentId).toBe(catA.id)
      expect(catC.parentId).toBe(catB.id)
      const recipes = await repo.getRecipes()
      expect(recipes[0].classificationId).toBe(catC.id)
    })
  })
})
