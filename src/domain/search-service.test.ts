import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { searchRecipes, matchesQuery } from './search-service'
import { createRecipe } from './recipe-service'
import { makeClassification, fullFormData } from './test-helpers'
import type { Repository } from './repository'

describe('SearchService', () => {
  let repo: Repository

  beforeEach(async () => {
    repo = new InMemoryRepository()
    await repo.putClassification(makeClassification())
  })

  // ── 切片 1：按菜名命中 ──
  describe('按菜名命中', () => {
    it('菜名子串匹配——搜"番茄"命中"番茄炒蛋"', async () => {
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))
      await createRecipe(
        repo,
        fullFormData({
          title: '可乐鸡翅',
          ingredients: [
            { name: '鸡翅', amount: 6, unit: '只', optional: false },
            { name: '可乐', amount: 1, unit: '罐', optional: false },
          ],
        }),
      )

      const results = await searchRecipes(repo, '番茄')
      expect(results).toHaveLength(1)
      expect(results[0].id).toBeDefined()
    })

    it('菜名完整匹配也能命中', async () => {
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))

      const results = await searchRecipes(repo, '番茄炒蛋')
      expect(results).toHaveLength(1)
    })
  })

  // ── 切片 2：按食材命中 ──
  describe('按食材命中', () => {
    it('食材名子串匹配——搜"鸡胸"命中含"鸡胸肉"的菜谱', async () => {
      await createRecipe(
        repo,
        fullFormData({
          title: '香煎鸡胸',
          ingredients: [
            { name: '鸡胸肉', amount: 200, unit: 'g', optional: false },
          ],
        }),
      )
      await createRecipe(
        repo,
        fullFormData({
          title: '番茄炒蛋',
          ingredients: [
            { name: '番茄', amount: 2, unit: '个', optional: false },
          ],
        }),
      )

      const results = await searchRecipes(repo, '鸡胸')
      expect(results).toHaveLength(1)
    })

    it('同一菜谱的菜名和食材同时命中只返回一次', async () => {
      await createRecipe(
        repo,
        fullFormData({
          title: '番茄炒蛋',
          ingredients: [
            { name: '番茄', amount: 2, unit: '个', optional: false },
          ],
        }),
      )

      const results = await searchRecipes(repo, '番茄')
      expect(results).toHaveLength(1)
    })
  })

  // ── 切片 3：大小写容错 ──
  describe('大小写容错', () => {
    it('菜名大小写不敏感——搜"tomato"命中"Tomato Soup"', async () => {
      await createRecipe(
        repo,
        fullFormData({ title: 'Tomato Soup' }),
      )

      const results = await searchRecipes(repo, 'tomato')
      expect(results).toHaveLength(1)
    })

    it('食材名大小写不敏感——搜"CHICKEN"命中"chicken"', async () => {
      await createRecipe(
        repo,
        fullFormData({
          title: 'Grilled Chicken',
          ingredients: [
            { name: 'chicken breast', amount: 1, unit: 'piece', optional: false },
          ],
        }),
      )

      const results = await searchRecipes(repo, 'CHICKEN')
      expect(results).toHaveLength(1)
    })
  })

  // ── 切片 4：空白容错 ──
  describe('空白容错', () => {
    it('搜索词首尾空白被忽略', async () => {
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))

      const results = await searchRecipes(repo, '  番茄  ')
      expect(results).toHaveLength(1)
    })

    it('纯空白搜索词等同于空搜索', async () => {
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))
      await createRecipe(repo, fullFormData({ title: '可乐鸡翅' }))

      const results = await searchRecipes(repo, '   ')
      expect(results).toHaveLength(2)
    })
  })

  // ── 切片 5：回收站菜谱不命中 ──
  describe('回收站菜谱不命中', () => {
    it('软删后的菜谱不出现在搜索结果中', async () => {
      const { recipe } = await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))
      await createRecipe(
        repo,
        fullFormData({
          title: '可乐鸡翅',
          ingredients: [
            { name: '鸡翅', amount: 6, unit: '只', optional: false },
            { name: '可乐', amount: 1, unit: '罐', optional: false },
          ],
        }),
      )

      await repo.softDeleteRecipe(recipe.id)

      const results = await searchRecipes(repo, '番茄')
      expect(results).toHaveLength(0)
    })

    it('回收站菜谱按食材搜索也不命中', async () => {
      const { recipe } = await createRecipe(
        repo,
        fullFormData({
          title: '香煎鸡胸',
          ingredients: [
            { name: '鸡胸肉', amount: 200, unit: 'g', optional: false },
          ],
        }),
      )

      await repo.softDeleteRecipe(recipe.id)

      const results = await searchRecipes(repo, '鸡胸')
      expect(results).toHaveLength(0)
    })
  })

  // ── 切片 6：空关键词恢复完整列表 ──
  describe('空关键词恢复完整列表', () => {
    it('空字符串返回所有活跃菜谱', async () => {
      await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))
      await createRecipe(repo, fullFormData({ title: '可乐鸡翅' }))
      await createRecipe(repo, fullFormData({ title: '红烧肉' }))

      const results = await searchRecipes(repo, '')
      expect(results).toHaveLength(3)
    })

    it('空关键词时回收站菜谱仍不出现', async () => {
      const { recipe } = await createRecipe(repo, fullFormData({ title: '番茄炒蛋' }))
      await createRecipe(repo, fullFormData({ title: '可乐鸡翅' }))

      await repo.softDeleteRecipe(recipe.id)

      const results = await searchRecipes(repo, '')
      expect(results).toHaveLength(1)
    })
  })

  // ── 切片 7：matchesQuery 纯函数 ──
  describe('matchesQuery', () => {
    it('空查询始终返回 true', () => {
      expect(matchesQuery('番茄炒蛋', ['番茄'], '')).toBe(true)
      expect(matchesQuery('', [], '')).toBe(true)
    })

    it('纯空白查询等同于空查询', () => {
      expect(matchesQuery('番茄炒蛋', ['番茄'], '  ')).toBe(true)
    })

    it('菜名子串匹配', () => {
      expect(matchesQuery('番茄炒蛋', ['鸡蛋'], '番茄')).toBe(true)
    })

    it('食材名子串匹配', () => {
      expect(matchesQuery('红烧肉', ['五花肉', '冰糖'], '五花')).toBe(true)
    })

    it('大小写不敏感', () => {
      expect(matchesQuery('Tomato', ['tomato'], 'TOMATO')).toBe(true)
    })

    it('不匹配时返回 false', () => {
      expect(matchesQuery('番茄炒蛋', ['番茄'], '可乐')).toBe(false)
    })
  })
})
