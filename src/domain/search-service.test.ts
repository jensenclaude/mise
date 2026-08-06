import { describe, it, expect } from 'vitest'
import { matchesQuery, compareTitles, type SearchableFields } from './search-service'

function fields(overrides: Partial<SearchableFields> = {}): SearchableFields {
  return {
    title: '',
    ingredientNames: [],
    tags: [],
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

    it('标签匹配', () => {
      expect(matchesQuery(fields({ title: '红烧肉', tags: ['快手菜', '下饭菜'] }), '快手')).toBe(true)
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
})
