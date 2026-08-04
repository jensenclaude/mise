import type { Classification, Recipe, RecipeVersion, CookingAttempt, Collection, BinaryAsset } from '../db'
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

/** 测试夹具：构造一个 Recipe，可用 overrides 覆盖任意字段。 */
export function makeRecipe(overrides: Partial<Recipe> = {}): Recipe {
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

/** 测试夹具：构造一个 RecipeVersion，可用 overrides 覆盖任意字段。 */
export function makeVersion(overrides: Partial<RecipeVersion> = {}): RecipeVersion {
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

/** 测试夹具：构造一条 CookingAttempt，可用 overrides 覆盖任意字段。 */
export function makeAttempt(overrides: Partial<CookingAttempt> = {}): CookingAttempt {
  return {
    id: 'a1',
    recipeId: 'recipe-1',
    versionNumber: 1,
    date: '2026-01-02T00:00:00.000Z',
    createdAt: '2026-01-02T00:00:00.000Z',
    narrative: null,
    imageRefs: [],
    ...overrides,
  }
}

/** 测试夹具：构造一个 Collection，可用 overrides 覆盖任意字段。 */
export function makeCollection(overrides: Partial<Collection> = {}): Collection {
  return {
    id: 'col-1',
    name: '我的最爱',
    isDefault: true,
    ...overrides,
  }
}

/** 测试夹具：构造一个 BinaryAsset，可用 overrides 覆盖任意字段。 */
export function makeAsset(overrides: Partial<BinaryAsset> = {}): BinaryAsset {
  return {
    id: 'asset-1',
    blob: new Blob(['fake-image-data'], { type: 'image/webp' }),
    createdAt: '2026-01-01T00:00:00.000Z',
    refCount: 1,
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
    coverImages: [],
    stepImages: [],
    ...overrides,
  }
}
