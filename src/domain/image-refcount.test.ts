import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import type { BinaryAsset, Recipe, RecipeVersion, CookingAttempt, ImageReference } from '../db'
import type { BackupSnapshot } from './repository'

function makeBlob(): Blob {
  return new Blob(['fake-image'], { type: 'image/webp' })
}

function makeAsset(id: string, refCount = 1): BinaryAsset {
  return { id, blob: makeBlob(), createdAt: '2026-01-01T00:00:00Z', refCount }
}

function makeImageRef(assetId: string): ImageReference {
  return { assetId, caption: null }
}

function makeVersion(recipeId: string, coverRef?: ImageReference): RecipeVersion {
  return {
    id: `v-${recipeId}`,
    recipeId,
    versionNumber: 1,
    title: '测试菜',
    description: null,
    ingredients: [],
    steps: [],
    tags: [],
    coverImageRefs: coverRef ? [coverRef] : [],
    cookingTime: null,
    difficulty: null,
    note: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    deletedAt: null,
  }
}

function makeRecipe(id: string, versionId: string): Recipe {
  return {
    id,
    currentVersionId: versionId,
    classificationId: null,
    collectionIds: [],
    createdAt: '2026-01-01T00:00:00Z',
    deletedAt: null,
  }
}

function makeAttempt(id: string, recipeId: string, versionNumber: number, refs: ImageReference[]): CookingAttempt {
  return {
    id,
    recipeId,
    versionNumber,
    date: '2026-01-01',
    createdAt: '2026-01-01T00:00:00Z',
    narrative: null,
    imageRefs: refs,
  }
}

describe('BinaryAsset refCount 生命周期', () => {
  let repo: InMemoryRepository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  it('applyImageChanges 新增 asset 时写入', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const got = await repo.getAsset('a1')
    expect(got).toBeDefined()
    expect(got!.refCount).toBe(1)
  })

  it('applyImageChanges 递减 refCount 但不归零时保留 asset', async () => {
    const asset = makeAsset('a1', 2)
    await repo.applyImageChanges([asset], [])
    await repo.applyImageChanges([], ['a1'])
    const got = await repo.getAsset('a1')
    expect(got).toBeDefined()
    expect(got!.refCount).toBe(1)
  })

  it('applyImageChanges refCount 归零时物理删除 asset', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    await repo.applyImageChanges([], ['a1'])
    const got = await repo.getAsset('a1')
    expect(got).toBeUndefined()
  })

  it('彻底删除菜谱时递减其版本引用的 asset refCount', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const recipe = makeRecipe('r1', 'v-r1')
    const version = makeVersion('r1', ref)
    await repo.putRecipe(recipe)
    await repo.putVersion(version)
    await repo.deleteRecipe('r1')
    const got = await repo.getAsset('a1')
    expect(got).toBeUndefined()
  })

  it('彻底删除菜谱时递减其 attempt 引用的 asset refCount', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const recipe = makeRecipe('r1', 'v-r1')
    const version = makeVersion('r1')
    const attempt = makeAttempt('at1', 'r1', 1, [ref])
    await repo.putRecipe(recipe)
    await repo.putVersion(version)
    await repo.putAttempt(attempt)
    await repo.deleteRecipe('r1')
    const got = await repo.getAsset('a1')
    expect(got).toBeUndefined()
  })

  it('软删菜谱不动 refCount、不删 asset', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const recipe = makeRecipe('r1', 'v-r1')
    const version = makeVersion('r1', ref)
    await repo.putRecipe(recipe)
    await repo.putVersion(version)
    await repo.softDeleteRecipe('r1')
    const got = await repo.getAsset('a1')
    expect(got).toBeDefined()
    expect(got!.refCount).toBe(1)
  })

  it('同一 asset 被版本和 attempt 共用时，删一个不删 asset，全删才归零', async () => {
    // a1 同时被版本封面和 attempt 引用 → refCount=2
    const asset = makeAsset('a1', 2)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const recipe = makeRecipe('r1', 'v-r1')
    const version = makeVersion('r1', ref)
    const attempt = makeAttempt('at1', 'r1', 1, [ref])
    await repo.putRecipe(recipe)
    await repo.putVersion(version)
    await repo.putAttempt(attempt)

    // 删 attempt → refCount 降到 1，asset 保留
    await repo.deleteAttempt('at1')
    expect((await repo.getAsset('a1'))?.refCount).toBe(1)

    // 删版本 → refCount 降到 0，asset 删除
    await repo.deleteVersion('v-r1')
    expect(await repo.getAsset('a1')).toBeUndefined()
  })

  it('deleteVersion 递减 refCount', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const version = makeVersion('r1', ref)
    await repo.putVersion(version)
    await repo.deleteVersion('v-r1')
    expect(await repo.getAsset('a1')).toBeUndefined()
  })

  it('deleteAttempt 递减 refCount', async () => {
    const asset = makeAsset('a1', 1)
    await repo.applyImageChanges([asset], [])
    const ref = makeImageRef('a1')
    const attempt = makeAttempt('at1', 'r1', 1, [ref])
    await repo.putAttempt(attempt)
    await repo.deleteAttempt('at1')
    expect(await repo.getAsset('a1')).toBeUndefined()
  })

  it('Backup 往返保留 refCount', async () => {
    const asset = makeAsset('a1', 3)
    await repo.applyImageChanges([asset], [])
    const snapshot: BackupSnapshot = await repo.exportAll()
    const repo2 = new InMemoryRepository()
    await repo2.importAll(snapshot)
    const got = await repo2.getAsset('a1')
    expect(got).toBeDefined()
    expect(got!.refCount).toBe(3)
  })
})
