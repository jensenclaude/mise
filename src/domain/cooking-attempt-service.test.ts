import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import { createRecipe, type DraftImage } from './recipe-service'
import {
  recordAttempt,
  updateAttemptNarrative,
  listAttempts,
  deleteAttempt,
} from './cooking-attempt-service'
import { makeClassification, fullFormData } from './test-helpers'
import type { Repository } from './repository'

describe('CookingAttemptService', () => {
  let repo: Repository
  let recipeId: string

  beforeEach(async () => {
    repo = new InMemoryRepository()
    await repo.putClassification(makeClassification())
    const { recipe } = await createRecipe(repo, fullFormData())
    recipeId = recipe.id
  })

  // ── 切片 1：记制作 → 计数正确 ──
  describe('recordAttempt + 计数', () => {
    it('记一次制作后，该菜做过 1 次', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      expect(attempt.recipeId).toBe(recipeId)
      expect(attempt.versionNumber).toBe(1)
      expect(attempt.date).toBe('2026-01-10')
      expect(attempt.narrative).toBeNull()

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(1)
    })

    it('记多次制作后，计数正确', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: null })
      await recordAttempt(repo, recipeId, { date: '2026-01-12', narrative: '不错' })
      await recordAttempt(repo, recipeId, { date: '2026-01-15', narrative: '太咸了' })

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(3)
    })

    it('记制作时引用当前版本的版本号', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      expect(attempt.versionNumber).toBe(1)
    })

    it('菜谱不存在时抛错', async () => {
      await expect(
        recordAttempt(repo, 'nonexistent', { date: '2026-01-10', narrative: null }),
      ).rejects.toThrow()
    })
  })

  // ── 切片 2：narrative 可空可后补 ──
  describe('narrative 可空可后补', () => {
    it('narrative 可为空——只记制作次数', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      expect(attempt.narrative).toBeNull()

      const got = await repo.getAttempt(attempt.id)
      expect(got?.narrative).toBeNull()
    })

    it('创建时有叙述，后补后改', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: '第一次做，还行',
      })

      expect(attempt.narrative).toBe('第一次做，还行')

      // 后改为新的叙述
      await updateAttemptNarrative(repo, attempt.id, '回顾：其实不太成功')

      const got = await repo.getAttempt(attempt.id)
      expect(got?.narrative).toBe('回顾：其实不太成功')
    })

    it('narrative 可后补——先记发生、后补内容', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      // 后补叙述
      await updateAttemptNarrative(repo, attempt.id, '太咸了，下次少放盐')

      const got = await repo.getAttempt(attempt.id)
      expect(got?.narrative).toBe('太咸了，下次少放盐')
    })

    it('narrative 可从有改为空', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: '临时写的',
      })

      await updateAttemptNarrative(repo, attempt.id, null)

      const got = await repo.getAttempt(attempt.id)
      expect(got?.narrative).toBeNull()
    })
  })

  // ── 切片 3：引用版本号不变 ──
  describe('引用版本号不变', () => {
    it('后补叙述后 versionNumber 不变', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })
      const originalVersionNumber = attempt.versionNumber

      await updateAttemptNarrative(repo, attempt.id, '补写叙述')

      const got = await repo.getAttempt(attempt.id)
      expect(got?.versionNumber).toBe(originalVersionNumber)
    })

    it('多次修改叙述后 versionNumber 始终不变', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: '第一次心得',
      })

      await updateAttemptNarrative(repo, attempt.id, '第二次心得')
      await updateAttemptNarrative(repo, attempt.id, '第三次心得')
      await updateAttemptNarrative(repo, attempt.id, null)

      const got = await repo.getAttempt(attempt.id)
      expect(got?.versionNumber).toBe(1)
      expect(got?.narrative).toBeNull()
    })
  })

  // ── 切片 4：软删后 attempt 隐藏 ──
  describe('软删后 attempt 隐藏', () => {
    it('菜谱软删后 listAttempts 返回空', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: null })
      await recordAttempt(repo, recipeId, { date: '2026-01-12', narrative: '不错' })

      await repo.softDeleteRecipe(recipeId)

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(0)
    })

    it('菜谱软删后 getAttempt 仍可取到（数据未销毁）', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      await repo.softDeleteRecipe(recipeId)

      // 单条 attempt 数据仍在（只是在列表中隐藏）
      const got = await repo.getAttempt(attempt.id)
      expect(got).toBeDefined()
    })

    it('恢复后 attempt 重新可见', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: null })
      await recordAttempt(repo, recipeId, { date: '2026-01-12', narrative: '不错' })

      await repo.softDeleteRecipe(recipeId)
      await repo.restoreFromTrash(recipeId)

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(2)
    })
  })

  // ── 切片 5：列表按时间倒序 ──
  describe('listAttempts 按时间倒序', () => {
    it('制作记录按日期倒序排列', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: '第一次' })
      await recordAttempt(repo, recipeId, { date: '2026-02-15', narrative: '第二次' })
      await recordAttempt(repo, recipeId, { date: '2026-01-25', narrative: '第三次' })

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(3)
      expect(attempts[0].date).toBe('2026-02-15')
      expect(attempts[1].date).toBe('2026-01-25')
      expect(attempts[2].date).toBe('2026-01-10')
    })

    it('只有一条记录时正常返回', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: null })

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(1)
    })

    it('无记录时返回空数组', async () => {
      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(0)
    })

    it('同日添加多条记录时，按 createdAt 倒序排列（最近创建的在前）', async () => {
      // 复现用户 bug：同日添加 1,2,3,4，展示乱序。
      // date 仅精确到日，同日多次制作靠 createdAt 区分先后。
      const base = '2026-01-10'
      const a1 = await recordAttempt(repo, recipeId, { date: base, narrative: '1' })
      const a2 = await recordAttempt(repo, recipeId, { date: base, narrative: '2' })
      const a3 = await recordAttempt(repo, recipeId, { date: base, narrative: '3' })
      const a4 = await recordAttempt(repo, recipeId, { date: base, narrative: '4' })

      // 显式覆盖 createdAt，避免同毫秒导致顺序不确定
      await repo.putAttempt({ ...a1, createdAt: '2026-01-10T10:00:00.000Z' })
      await repo.putAttempt({ ...a2, createdAt: '2026-01-10T11:00:00.000Z' })
      await repo.putAttempt({ ...a3, createdAt: '2026-01-10T12:00:00.000Z' })
      await repo.putAttempt({ ...a4, createdAt: '2026-01-10T13:00:00.000Z' })

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts).toHaveLength(4)
      // 同日：最近创建的在前
      expect(attempts[0].narrative).toBe('4')
      expect(attempts[1].narrative).toBe('3')
      expect(attempts[2].narrative).toBe('2')
      expect(attempts[3].narrative).toBe('1')
    })

    it('不同日期时仍按日期倒序（createdAt 不干扰跨日排序）', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: '早' })
      await recordAttempt(repo, recipeId, { date: '2026-02-15', narrative: '晚' })

      const attempts = await listAttempts(repo, recipeId)
      expect(attempts[0].narrative).toBe('晚')
      expect(attempts[1].narrative).toBe('早')
    })
  })

  // ── 切片 6：成品照图片管线 ──
  describe('成品照', () => {
    function makeAttemptDraft(): DraftImage {
      return {
        id: crypto.randomUUID(),
        newBlob: new Blob(['attempt-webp'], { type: 'image/webp' }),
        previewUrl: 'blob:attempt',
      }
    }

    it('recordAttempt 带成品照 → attempt.imageRefs 正确 + asset refCount=1', async () => {
      const draft = makeAttemptDraft()
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: '不错',
        images: [draft],
      })

      expect(attempt.imageRefs).toHaveLength(1)
      const ref = attempt.imageRefs[0]
      expect(ref.caption).toBeNull()

      const asset = await repo.getAsset(ref.assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })

    it('recordAttempt 不带图片 → imageRefs 为空', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })

      expect(attempt.imageRefs).toHaveLength(0)
    })

    it('updateAttemptNarrative 补图 → 新 asset 存入', async () => {
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
      })
      expect(attempt.imageRefs).toHaveLength(0)

      const draft = makeAttemptDraft()
      await updateAttemptNarrative(repo, attempt.id, '补图', [draft])

      const got = await repo.getAttempt(attempt.id)
      expect(got!.imageRefs).toHaveLength(1)
      expect(got!.narrative).toBe('补图')

      const asset = await repo.getAsset(got!.imageRefs[0].assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })

    it('updateAttemptNarrative 删图 → asset refCount 归零删除', async () => {
      const draft = makeAttemptDraft()
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
        images: [draft],
      })
      const assetId = attempt.imageRefs[0].assetId

      // 删图：传入空 images 数组
      await updateAttemptNarrative(repo, attempt.id, '删图', [])

      const got = await repo.getAttempt(attempt.id)
      expect(got!.imageRefs).toHaveLength(0)

      const asset = await repo.getAsset(assetId)
      expect(asset).toBeUndefined()
    })

    it('updateAttemptNarrative 保留已有图 → asset refCount 不变', async () => {
      const draft = makeAttemptDraft()
      const attempt = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
        images: [draft],
      })
      const assetId = attempt.imageRefs[0].assetId

      // 保留已有图，只改叙述
      const existingDraft: DraftImage = {
        id: assetId,
        existing: { assetId, caption: null },
        previewUrl: 'blob:existing',
      }
      await updateAttemptNarrative(repo, attempt.id, '改叙述', [existingDraft])

      const got = await repo.getAttempt(attempt.id)
      expect(got!.imageRefs).toHaveLength(1)
      expect(got!.narrative).toBe('改叙述')

      const asset = await repo.getAsset(assetId)
      expect(asset).toBeDefined()
      expect(asset!.refCount).toBe(1)
    })
  })

  // ── 切片：硬删除制作记录 ──
  describe('deleteAttempt', () => {
    it('删除后该菜做过次数减 1', async () => {
      await recordAttempt(repo, recipeId, { date: '2026-01-10', narrative: null })
      const a2 = await recordAttempt(repo, recipeId, { date: '2026-01-11', narrative: null })
      expect((await listAttempts(repo, recipeId)).length).toBe(2)

      await deleteAttempt(repo, a2.id)
      const remaining = await listAttempts(repo, recipeId)
      expect(remaining.length).toBe(1)
      expect(remaining[0].date).toBe('2026-01-10')
    })

    it('删除带图片的记录时递减 asset refCount，归零物理删', async () => {
      const blob = new Blob(['img'], { type: 'image/webp' })
      const draft: DraftImage = {
        id: crypto.randomUUID(),
        newBlob: blob,
        previewUrl: 'blob:fake',
      }
      const a = await recordAttempt(repo, recipeId, {
        date: '2026-01-10',
        narrative: null,
        images: [draft],
      })
      const assetId = a.imageRefs[0].assetId
      expect((await repo.getAsset(assetId))?.refCount).toBe(1)

      await deleteAttempt(repo, a.id)
      expect(await repo.getAsset(assetId)).toBeUndefined()
    })

    it('删除不存在的记录抛错', async () => {
      await expect(deleteAttempt(repo, 'nonexistent')).rejects.toThrow()
    })
  })
})
