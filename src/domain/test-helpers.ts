import type { Classification } from '../db'
import type { RecipeFormData } from './recipe-service'

/** 测试夹具：构造一个 Classification，可用 overrides 覆盖任意字段。 */
export function makeClassification(overrides: Partial<Classification> = {}): Classification {
  return {
    id: 'cat-1',
    name: '家常菜',
    parentId: null,
    deletedAt: null,
    ...overrides,
  }
}

/** 测试夹具：构造一份完整的 RecipeFormData，可用 overrides 覆盖任意字段。 */
export function fullFormData(overrides: Partial<RecipeFormData> = {}): RecipeFormData {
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
