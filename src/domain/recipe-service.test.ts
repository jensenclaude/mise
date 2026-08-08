import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import {
  createRecipe,
  updateRecipe,
  getCurrentVersion,
  createVersion,
  type DraftImage,
} from './recipe-service'
import { makeClassification, fullFormData } from './test-helpers'
import type { Repository } from './repository'

describe('RecipeService', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  // ── 切片 1：创建菜谱 → 取回一致 ──
  describe('createRecipe', () => {
    it('创建菜谱后按 id 取回，内容一致', async () => {
      await repo.putClassification(makeClassification())
      const data = fullFormData()

      const { recipe, version } = await createRecipe(repo, data)

      // Recipe 持久化，字段正确
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe).toEqual(recipe)
      expect(gotRecipe!.currentVersionId).toBe(version.id)
      expect(gotRecipe!.classificationId).toBe('cat-1')
      expect(gotRecipe!.deletedAt).toBeNull()
      expect(gotRecipe!.collectionIds).toEqual([])

      // Version 持久化，内容一致
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion).toEqual(version)
      expect(gotVersion!.versionNumber).toBe(1)
      expect(gotVersion!.recipeId).toBe(recipe.id)
      expect(gotVersion!.title).toBe('番茄炒蛋')
      expect(gotVersion!.ingredients).toHaveLength(2)
      expect(gotVersion!.steps).toHaveLength(2)
      expect(gotVersion!.cookingTime).toBe(15)
      expect(gotVersion!.difficulty).toBe('easy')
      expect(gotVersion!.note).toBe('注意火候，不要炒老')
    })

    it('currentVersionId 指向隐式创建的唯一版本', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData({ title: '可乐鸡翅' }))

      expect(recipe.currentVersionId).toBe(version.id)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(1)
      expect(versions[0].id).toBe(version.id)
      expect(versions[0].versionNumber).toBe(1)
    })

    it('菜名必填——空标题抛错', async () => {
      await expect(createRecipe(repo, fullFormData({ title: '' }))).rejects.toThrow()
    })

    it('created/updated 时间戳已设置', async () => {
      const { version } = await createRecipe(repo, fullFormData())

      expect(version.createdAt).toBeTruthy()
      expect(version.updatedAt).toBe(version.createdAt)
    })
  })

  // ── 切片 2：编辑持久化 ──
  describe('updateRecipe', () => {
    it('编辑任意字段后持久化', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '家常菜' }))
      await repo.putClassification(makeClassification({ id: 'cat-2', name: '肉类' }))
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const updated = fullFormData({
        title: '番茄炒蛋改良版',
        description: '改进版',
        ingredients: [
          { name: '番茄', amount: 3, unit: '个', optional: false },
          { name: '鸡蛋', amount: 4, unit: '个', optional: false },
          { name: '葱花', amount: null, unit: null, optional: true },
        ],
        steps: [
          { order: 1, description: '番茄切块', duration: null, imageRefs: [] },
          { order: 2, description: '鸡蛋打散', duration: null, imageRefs: [] },
          { order: 3, description: '热锅下油，先炒鸡蛋再放番茄', duration: null, imageRefs: [] },
        ],
        classificationId: 'cat-2',
        cookingTime: 20,
        difficulty: 'medium',
        note: '少放油，大火快炒',
      })

      await updateRecipe(repo, recipe.id, updated)

      // Version 字段更新
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.title).toBe('番茄炒蛋改良版')
      expect(gotVersion!.description).toBe('改进版')
      expect(gotVersion!.ingredients).toHaveLength(3)
      expect(gotVersion!.steps).toHaveLength(3)
      expect(gotVersion!.cookingTime).toBe(20)
      expect(gotVersion!.difficulty).toBe('medium')
      expect(gotVersion!.note).toBe('少放油，大火快炒')

      // Recipe 字段更新（classificationId 在 Recipe 上）
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe!.classificationId).toBe('cat-2')

      // updatedAt 已刷新为有效时间戳
      expect(gotVersion!.updatedAt).toBeTruthy()
    })

    it('编辑不存在的菜谱抛错', async () => {
      await expect(updateRecipe(repo, 'nonexistent', fullFormData())).rejects.toThrow()
    })

    it('编辑后版本号不变（仍为 v1）', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      await updateRecipe(repo, recipe.id, fullFormData({ title: '改个名' }))

      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.versionNumber).toBe(1)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(1)
    })

    it('只改分类不更新 lastModifiedAt', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1' }))
      await repo.putClassification(makeClassification({ id: 'cat-2' }))
      const { recipe } = await createRecipe(repo, fullFormData({ classificationId: 'cat-1' }))
      const before = (await repo.getRecipe(recipe.id))!.lastModifiedAt
      await new Promise((r) => setTimeout(r, 10))
      // 只改分类，内容完全不变
      await updateRecipe(repo, recipe.id, fullFormData({ classificationId: 'cat-2' }))
      const after = (await repo.getRecipe(recipe.id))!.lastModifiedAt
      expect(after).toBe(before)
    })

    it('改内容更新 lastModifiedAt', async () => {
      const { recipe } = await createRecipe(repo, fullFormData())
      const before = (await repo.getRecipe(recipe.id))!.lastModifiedAt
      await new Promise((r) => setTimeout(r, 10))
      await updateRecipe(repo, recipe.id, fullFormData({ title: '改名了' }))
      const after = (await repo.getRecipe(recipe.id))!.lastModifiedAt
      expect(after).not.toBe(before)
    })
  })

  // ── 切片 3：软删后不在正常列表 ──
  describe('softDeleteRecipe', () => {
    it('软删后从活跃列表消失，但数据仍在', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      await repo.softDeleteRecipe(recipe.id)

      const active = await repo.getRecipes()
      expect(active).toHaveLength(0)

      // Recipe 仍存在（在回收站中）
      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe).toBeDefined()
      expect(gotRecipe!.deletedAt).not.toBeNull()

      // Version 数据仍在
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion).toBeDefined()
    })

    it('软删后 getCurrentVersion 返回 undefined（通过 getVersionsByRecipe 为空）', async () => {
      const { recipe } = await createRecipe(repo, fullFormData())

      await repo.softDeleteRecipe(recipe.id)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(0)
    })
  })

  // ── 切片 4：getCurrentVersion 辅助函数 ──
  describe('getCurrentVersion', () => {
    it('返回 currentVersionId 指向的版本', async () => {
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const current = await getCurrentVersion(repo, recipe)
      expect(current).toEqual(version)
    })

    it('菜谱不存在时返回 undefined', async () => {
      const fakeRecipe = {
        id: 'nonexistent',
        currentVersionId: 'nonexistent-v',
        classificationId: null,
        collectionIds: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        lastModifiedAt: '2026-01-01T00:00:00.000Z',
        deletedAt: null,
      }
      const current = await getCurrentVersion(repo, fakeRecipe)
      expect(current).toBeUndefined()
    })
  })

  // ── 切片 5：createVersion 从当前版本创建新版本 ──
  describe('createVersion', () => {
    it('从 currentVersion 复制完整副本，versionNumber 递增', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const newVersion = await createVersion(repo, recipe.id)

      expect(newVersion.versionNumber).toBe(2)
      expect(newVersion.id).not.toBe(version.id)
      expect(newVersion.recipeId).toBe(recipe.id)
      // 内容与原版本一致
      expect(newVersion.title).toBe(version.title)
      expect(newVersion.ingredients).toEqual(version.ingredients)
      expect(newVersion.steps).toEqual(version.steps)
      expect(newVersion.note).toBe(version.note)
      expect(newVersion.difficulty).toBe(version.difficulty)
      expect(newVersion.cookingTime).toBe(version.cookingTime)
    })

    it('创建后 recipe.currentVersionId 指向新版本', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const newVersion = await createVersion(repo, recipe.id)

      const gotRecipe = await repo.getRecipe(recipe.id)
      expect(gotRecipe!.currentVersionId).toBe(newVersion.id)
      expect(gotRecipe!.currentVersionId).not.toBe(version.id)
    })

    it('新版本独立——改原版本不影响新版本', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())

      const newVersion = await createVersion(repo, recipe.id)

      // 改原版本（现在是非当前版本）的 title
      await repo.putVersion({ ...version, title: '改了原版本' })

      const gotNew = await repo.getVersion(newVersion.id)
      expect(gotNew!.title).toBe('番茄炒蛋')
    })

    it('多版本场景下 versionNumber 取最大值+1', async () => {
      await repo.putClassification(makeClassification())
      const { recipe } = await createRecipe(repo, fullFormData())

      const v2 = await createVersion(repo, recipe.id)
      const v3 = await createVersion(repo, recipe.id)

      expect(v2.versionNumber).toBe(2)
      expect(v3.versionNumber).toBe(3)

      const versions = await repo.getVersionsByRecipe(recipe.id)
      expect(versions).toHaveLength(3)
    })

    it('菜谱不存在时抛错', async () => {
      await expect(createVersion(repo, 'nonexistent')).rejects.toThrow()
    })

    it('图片引用复用 assetId——asset refCount 不变', async () => {
      await repo.putClassification(makeClassification())
      const coverDraft: DraftImage = {
        id: crypto.randomUUID(),
        newBlob: new Blob(['cover-webp'], { type: 'image/webp' }),
        previewUrl: 'blob:cover',
      }
      const { recipe, version } = await createRecipe(
        repo,
        fullFormData({ coverImages: [coverDraft] }),
      )
      const assetId = version.coverImageRefs[0].assetId

      const newVersion = await createVersion(repo, recipe.id)

      // 新版本复用同一个 assetId
      expect(newVersion.coverImageRefs).toHaveLength(1)
      expect(newVersion.coverImageRefs[0].assetId).toBe(assetId)

      // asset refCount +1（新版本复用旧版本 asset，每版本引用算独立 ref）
      const asset = await repo.getAsset(assetId)
      expect(asset!.refCount).toBe(2)
    })
  })

  // ── 切片 6：图片管线 ──
  describe('图片管线', () => {
    function makeCoverDraft(): DraftImage {
      return {
        id: crypto.randomUUID(),
        newBlob: new Blob(['cover-webp'], { type: 'image/webp' }),
        previewUrl: 'blob:cover',
      }
    }

    function makeStepDraft(): DraftImage {
      return {
        id: crypto.randomUUID(),
        newBlob: new Blob(['step-webp'], { type: 'image/webp' }),
        previewUrl: 'blob:step',
      }
    }

    it('createRecipe 带封面图草稿 → asset 存入 + refCount=1 + coverImageRefs 正确', async () => {
      await repo.putClassification(makeClassification())
      const coverDraft = makeCoverDraft()
      const data = fullFormData({ coverImages: [coverDraft] })

      const { version } = await createRecipe(repo, data)

      // coverImageRefs 正确
      expect(version.coverImageRefs).toHaveLength(1)
      const ref = version.coverImageRefs[0]
      expect(ref.caption).toBeNull()

      // asset 存入 + refCount=1
      const asset = await repo.getAsset(ref.assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })

    it('createRecipe 带步骤图草稿 → step.imageRefs 正确 + asset refCount=1', async () => {
      await repo.putClassification(makeClassification())
      const stepDraft = makeStepDraft()
      const data = fullFormData({
        steps: [
          { order: 1, description: 'step1', duration: null, imageRefs: [] },
          { order: 2, description: 'step2', duration: null, imageRefs: [] },
        ],
        stepImages: [[stepDraft], []],
      })

      const { version } = await createRecipe(repo, data)

      expect(version.steps).toHaveLength(2)
      expect(version.steps[0].imageRefs).toHaveLength(1)
      expect(version.steps[1].imageRefs).toHaveLength(0)

      const asset = await repo.getAsset(version.steps[0].imageRefs[0].assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })

    it('updateRecipe 删图 → applyImageChanges 递减 refCount + 归零删', async () => {
      await repo.putClassification(makeClassification())
      const coverDraft = makeCoverDraft()
      const data = fullFormData({ coverImages: [coverDraft] })
      const { recipe, version } = await createRecipe(repo, data)

      const assetId = version.coverImageRefs[0].assetId

      // 编辑：删掉封面图
      await updateRecipe(repo, recipe.id, fullFormData({ coverImages: [] }))

      // asset 应被物理删除
      const got = await repo.getAsset(assetId)
      expect(got).toBeUndefined()

      // version.coverImageRefs 清空
      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.coverImageRefs).toHaveLength(0)
    })

    it('updateRecipe 加图 → 新 asset 存入', async () => {
      await repo.putClassification(makeClassification())
      const { recipe, version } = await createRecipe(repo, fullFormData())

      expect(version.coverImageRefs).toHaveLength(0)

      // 编辑：加一张封面图
      const newDraft = makeCoverDraft()
      await updateRecipe(repo, recipe.id, fullFormData({ coverImages: [newDraft] }))

      const gotVersion = await repo.getVersion(version.id)
      expect(gotVersion!.coverImageRefs).toHaveLength(1)

      const asset = await repo.getAsset(gotVersion!.coverImageRefs[0].assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })

    it('updateRecipe 保留已有图 → asset refCount 不变', async () => {
      await repo.putClassification(makeClassification())
      const coverDraft = makeCoverDraft()
      const { recipe, version } = await createRecipe(repo, fullFormData({ coverImages: [coverDraft] }))
      const assetId = version.coverImageRefs[0].assetId

      // 编辑：保留已有图（existing）
      const existingDraft: DraftImage = {
        id: assetId,
        existing: { assetId, caption: null },
        previewUrl: 'blob:existing',
      }
      await updateRecipe(repo, recipe.id, fullFormData({ coverImages: [existingDraft] }))

      // asset 仍在，refCount 仍为 1
      const asset = await repo.getAsset(assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })
  })
})
