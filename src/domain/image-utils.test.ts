import { describe, it, expect } from 'vitest'
import { computeScaledSize, IMAGE_TARGETS, WEBP_QUALITY, supportsOffscreenCanvas } from './image-utils'

describe('computeScaledSize', () => {
  it('横向图按宽缩放到目标最长边', () => {
    expect(computeScaledSize(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 })
  })

  it('竖向图按高缩放到目标最长边', () => {
    expect(computeScaledSize(3000, 4000, 1024)).toEqual({ width: 768, height: 1024 })
  })

  it('小于目标尺寸的图不放大', () => {
    expect(computeScaledSize(800, 600, 1024)).toEqual({ width: 800, height: 600 })
  })

  it('正好等于目标尺寸不缩放', () => {
    expect(computeScaledSize(1024, 768, 1024)).toEqual({ width: 1024, height: 768 })
  })

  it('步骤图目标 720', () => {
    expect(computeScaledSize(4000, 3000, IMAGE_TARGETS.step)).toEqual({ width: 720, height: 540 })
  })

  it('零或负尺寸原样返回', () => {
    expect(computeScaledSize(0, 0, 1024)).toEqual({ width: 0, height: 0 })
  })

  it('缩放后比例不变', () => {
    const { width, height } = computeScaledSize(4000, 2667, 1024)
    const ratioBefore = 4000 / 2667
    const ratioAfter = width / height
    expect(Math.abs(ratioBefore - ratioAfter)).toBeLessThan(0.01)
  })
})

describe('常量', () => {
  it('WEBP_QUALITY 是 0.8', () => {
    expect(WEBP_QUALITY).toBe(0.8)
  })

  it('封面 1024、步骤 720、成品照 1024', () => {
    expect(IMAGE_TARGETS.cover).toBe(1024)
    expect(IMAGE_TARGETS.step).toBe(720)
    expect(IMAGE_TARGETS.attempt).toBe(1024)
  })
})

describe('supportsOffscreenCanvas', () => {
  it('在 Node 测试环境返回 false', () => {
    expect(supportsOffscreenCanvas()).toBe(false)
  })
})
