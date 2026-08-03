import { describe, it, expect } from 'vitest'
import { matchesQuery } from './search-service'

describe('SearchService', () => {
  // ── matchesQuery 纯函数 ──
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
