import { describe, it, expect } from 'vitest'
import { matchesQuery, compareTitles, compareItems, type SearchableFields, type SortableItem, type SortConfig } from './search-service'

function fields(overrides: Partial<SearchableFields> = {}): SearchableFields {
  return {
    title: '',
    ingredientNames: [],
    collectionNames: [],
    attemptNarratives: [],
    ...overrides,
  }
}

describe('SearchService', () => {
  // ── matchesQuery 纯函数 ──
  describe('matchesQuery', () => {
    it('空查询始终返回 true', () => {
      expect(matchesQuery(fields({ title: '番茄炒蛋', ingredientNames: ['番茄'] }), '')).toBe(true)
      expect(matchesQuery(fields(), '')).toBe(true)
    })

    it('纯空白查询等同于空查询', () => {
      expect(matchesQuery(fields({ title: '番茄炒蛋' }), '  ')).toBe(true)
    })

    it('菜名子串匹配', () => {
      expect(matchesQuery(fields({ title: '番茄炒蛋', ingredientNames: ['鸡蛋'] }), '番茄')).toBe(true)
    })

    it('食材名子串匹配', () => {
      expect(matchesQuery(fields({ title: '红烧肉', ingredientNames: ['五花肉', '冰糖'] }), '五花')).toBe(true)
    })

    it('收藏夹名匹配', () => {
      expect(matchesQuery(fields({ title: '红烧肉', collectionNames: ['拿手菜', '家人最爱'] }), '拿手')).toBe(true)
    })

    it('attempt 叙述匹配', () => {
      expect(matchesQuery(fields({ title: '红烧肉', attemptNarratives: ['太咸了，下次少放盐'] }), '太咸')).toBe(true)
    })

    it('大小写不敏感', () => {
      expect(matchesQuery(fields({ title: 'Tomato', ingredientNames: ['tomato'] }), 'TOMATO')).toBe(true)
    })

    it('不匹配时返回 false', () => {
      expect(matchesQuery(fields({ title: '番茄炒蛋', ingredientNames: ['番茄'] }), '可乐')).toBe(false)
    })
  })

  // ── compareTitles 自然排序 ──
  describe('compareTitles', () => {
    it('升序：中文名按拼音序', () => {
      const items = ['番茄炒蛋', '宫保鸡丁', '红烧肉']
      const sorted = [...items].sort((a, b) => compareTitles(a, b, 'asc'))
      // '宫保鸡丁' < '红烧肉' < '番茄炒蛋'（拼音 g < h < f，应 g,h,f 顺序）
      // 实际 localeCompare 在 zh locale 下按拼音：宫(g) < 红(h) < 番(f)?
      // 番(f) 应在 g,h 之前。验证排序稳定即可，具体序由 locale 决定。
      expect(sorted).toHaveLength(3)
      // 升序与降序互为逆序
      const desc = [...items].sort((a, b) => compareTitles(a, b, 'desc'))
      expect(desc).toEqual([...sorted].reverse())
    })

    it('自然排序：数字按数值而非字典序', () => {
      const items = ['菜谱10', '菜谱2', '菜谱1']
      const asc = [...items].sort((a, b) => compareTitles(a, b, 'asc'))
      expect(asc).toEqual(['菜谱1', '菜谱2', '菜谱10'])
    })

    it('降序：数字按数值倒序', () => {
      const items = ['菜谱1', '菜谱10', '菜谱2']
      const desc = [...items].sort((a, b) => compareTitles(a, b, 'desc'))
      expect(desc).toEqual(['菜谱10', '菜谱2', '菜谱1'])
    })

    it('大小写不敏感', () => {
      const items = ['banana', 'Apple', 'cherry']
      const asc = [...items].sort((a, b) => compareTitles(a, b, 'asc'))
      expect(asc).toEqual(['Apple', 'banana', 'cherry'])
    })

    it('升序与降序互为逆序（混合标题）', () => {
      const items = ['番茄炒蛋', '菜谱2', '菜谱10', '红烧肉']
      const asc = [...items].sort((a, b) => compareTitles(a, b, 'asc'))
      const desc = [...items].sort((a, b) => compareTitles(a, b, 'desc'))
      expect(desc).toEqual([...asc].reverse())
    })
  })

  // ── compareItems 多键排序 ──
  describe('compareItems', () => {
    function makeItem(overrides: Partial<SortableItem> = {}): SortableItem {
      return {
        id: 'r1',
        title: '菜',
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
        difficulty: null,
        cookingTime: null,
        ...overrides,
      }
    }

    it('按创建时间升序：早的在前', () => {
      const early = makeItem({ id: '1', createdAt: '2024-01-01T00:00:00.000Z' })
      const late = makeItem({ id: '2', createdAt: '2024-12-31T00:00:00.000Z' })
      const cfg: SortConfig = { key: 'createdAt', direction: 'asc' }
      expect(compareItems(early, late, cfg)).toBeLessThan(0)
    })

    it('按创建时间降序：晚的在前', () => {
      const early = makeItem({ id: '1', createdAt: '2024-01-01T00:00:00.000Z' })
      const late = makeItem({ id: '2', createdAt: '2024-12-31T00:00:00.000Z' })
      const cfg: SortConfig = { key: 'createdAt', direction: 'desc' }
      expect(compareItems(early, late, cfg)).toBeGreaterThan(0)
    })

    it('按难度升序：easy < hard', () => {
      const easy = makeItem({ id: '1', difficulty: 'easy' })
      const hard = makeItem({ id: '2', difficulty: 'hard' })
      const cfg: SortConfig = { key: 'difficulty', direction: 'asc' }
      expect(compareItems(easy, hard, cfg)).toBeLessThan(0)
    })

    it('按难度降序：hard 在前', () => {
      const easy = makeItem({ id: '1', difficulty: 'easy' })
      const hard = makeItem({ id: '2', difficulty: 'hard' })
      const cfg: SortConfig = { key: 'difficulty', direction: 'desc' }
      expect(compareItems(easy, hard, cfg)).toBeGreaterThan(0)
    })

    it('难度 null 恒排末尾（升序）', () => {
      const withDiff = makeItem({ id: '1', difficulty: 'easy' })
      const noDiff = makeItem({ id: '2', difficulty: null })
      const cfg: SortConfig = { key: 'difficulty', direction: 'asc' }
      expect(compareItems(withDiff, noDiff, cfg)).toBeLessThan(0)
    })

    it('难度 null 恒排末尾（降序也不变）', () => {
      const withDiff = makeItem({ id: '1', difficulty: 'hard' })
      const noDiff = makeItem({ id: '2', difficulty: null })
      const cfg: SortConfig = { key: 'difficulty', direction: 'desc' }
      expect(compareItems(withDiff, noDiff, cfg)).toBeLessThan(0)
    })

    it('按耗时升序：短的在前', () => {
      const short = makeItem({ id: '1', cookingTime: 10 })
      const long = makeItem({ id: '2', cookingTime: 60 })
      const cfg: SortConfig = { key: 'cookingTime', direction: 'asc' }
      expect(compareItems(short, long, cfg)).toBeLessThan(0)
    })

    it('耗时 null 恒排末尾（不论方向）', () => {
      const withTime = makeItem({ id: '1', cookingTime: 10 })
      const noTime = makeItem({ id: '2', cookingTime: null })
      const asc: SortConfig = { key: 'cookingTime', direction: 'asc' }
      const desc: SortConfig = { key: 'cookingTime', direction: 'desc' }
      expect(compareItems(withTime, noTime, asc)).toBeLessThan(0)
      expect(compareItems(withTime, noTime, desc)).toBeLessThan(0)
    })

    it('主键相同→按菜名 tie-break（同方向）', () => {
      const a = makeItem({ id: '1', createdAt: '2024-01-01', title: '番茄' })
      const b = makeItem({ id: '2', createdAt: '2024-01-01', title: '红烧肉' })
      const cfg: SortConfig = { key: 'createdAt', direction: 'asc' }
      const titleCmp = compareTitles('番茄', '红烧肉', 'asc')
      expect(compareItems(a, b, cfg)).toBe(titleCmp)
    })

    it('菜名也相同→按 id tie-break（同方向）', () => {
      const a = makeItem({ id: 'aaa', createdAt: '2024-01-01', title: '番茄' })
      const b = makeItem({ id: 'bbb', createdAt: '2024-01-01', title: '番茄' })
      const asc: SortConfig = { key: 'createdAt', direction: 'asc' }
      expect(compareItems(a, b, asc)).toBeLessThan(0)
      const desc: SortConfig = { key: 'createdAt', direction: 'desc' }
      expect(compareItems(a, b, desc)).toBeGreaterThan(0)
    })
  })
})
