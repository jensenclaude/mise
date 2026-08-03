import { describe, it, expect, beforeEach } from 'vitest'
import { InMemoryRepository } from './in-memory-repository'
import {
  createBackup,
  serializeBackup,
  parseBackup,
  restoreBackup,
} from './backup-service'
import {
  makeClassification,
  makeRecipe,
  makeVersion,
  makeAttempt,
  makeCollection,
  makeAsset,
} from './test-helpers'
import type { Repository } from './repository'

describe('BackupService', () => {
  let repo: Repository

  beforeEach(() => {
    repo = new InMemoryRepository()
  })

  // ── 切片 1：全库往返无损 ──
  describe('往返无损', () => {
    it('导出→序列化→解析→导入后，全部表数据一致', async () => {
      // 填入所有表的数据
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '家常菜' }))
      await repo.putClassification(makeClassification({ id: 'cat-2', name: '肉类', parentId: 'cat-1' }))
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1', narrative: '太咸了' }))
      await repo.putCollection(makeCollection({ id: 'col-1', name: '我的最爱' }))

      // 导出 → 序列化 → 解析 → 导入到新 repo
      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      // 逐表验证一致
      expect(await repo2.getRecipe('r1')).toEqual(await repo.getRecipe('r1'))
      expect(await repo2.getVersion('v1')).toEqual(await repo.getVersion('v1'))
      expect(await repo2.getAttempt('a1')).toEqual(await repo.getAttempt('a1'))
      expect(await repo2.getClassification('cat-1')).toEqual(await repo.getClassification('cat-1'))
      expect(await repo2.getClassification('cat-2')).toEqual(await repo.getClassification('cat-2'))
      expect(await repo2.getCollection('col-1')).toEqual(await repo.getCollection('col-1'))
    })

    it('回收站数据（inTrash）往返后保持一致', async () => {
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '肉类' }))
      await repo.putRecipe(
        makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }),
      )
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1' }))

      // 软删菜谱与分类 → 进回收站
      await repo.softDeleteRecipe('r1')
      await repo.softDeleteClassification('cat-1')

      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      // 回收站数据一致
      const trash1 = await repo.listTrash()
      const trash2 = await repo2.listTrash()
      expect(trash2).toHaveLength(trash1.length)
      expect(trash2[0].recipe.id).toBe(trash1[0].recipe.id)
      expect(trash2[0].recipe.deletedAt).toBe(trash1[0].recipe.deletedAt)
      expect(trash2[0].versions).toHaveLength(trash1[0].versions.length)
      expect(trash2[0].versions[0].deletedAt).not.toBeNull()

      const trashCats1 = await repo.listTrashClassifications()
      const trashCats2 = await repo2.listTrashClassifications()
      expect(trashCats2).toHaveLength(trashCats1.length)
      expect(trashCats2[0].id).toBe(trashCats1[0].id)
      expect(trashCats2[0].deletedAt).not.toBeNull()
    })

    it('分类树（嵌套结构）往返后保持一致', async () => {
      // 肉类 → 牛肉 → 炖牛肉
      await repo.putClassification(makeClassification({ id: 'cat-meat', name: '肉类' }))
      await repo.putClassification(
        makeClassification({ id: 'cat-beef', name: '牛肉', parentId: 'cat-meat' }),
      )
      await repo.putClassification(
        makeClassification({ id: 'cat-stew', name: '炖牛肉', parentId: 'cat-beef' }),
      )

      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      // 嵌套结构一致
      const beef2 = await repo2.getClassification('cat-beef')
      expect(beef2?.parentId).toBe('cat-meat')
      const stew2 = await repo2.getClassification('cat-stew')
      expect(stew2?.parentId).toBe('cat-beef')
    })

    it('导出→清空→导入后，同一 repo 数据与导出前完全一致', async () => {
      // 填入所有表的数据（含回收站状态）
      await repo.putClassification(makeClassification({ id: 'cat-1', name: '家常菜' }))
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1', classificationId: 'cat-1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1', title: '番茄炒蛋' }))
      await repo.putAttempt(makeAttempt({ id: 'a1', recipeId: 'r1', narrative: '太咸了' }))
      await repo.putCollection(makeCollection({ id: 'col-1', name: '我的最爱' }))

      // 导出快照
      const snapshot = await repo.exportAll()

      // 清空同一 repo（用空快照导入）
      await repo.importAll({
        recipes: [],
        versions: [],
        attempts: [],
        classifications: [],
        collections: [],
        assets: [],
      })

      // 确认清空
      expect(await repo.getRecipes()).toHaveLength(0)

      // 从导出前的快照还原
      await repo.importAll(snapshot)

      // 逐表验证与导出前一致
      expect(await repo.getRecipe('r1')).toEqual(snapshot.recipes.find((r) => r.id === 'r1'))
      expect(await repo.getVersion('v1')).toEqual(snapshot.versions.find((v) => v.id === 'v1'))
      expect(await repo.getAttempt('a1')).toEqual(snapshot.attempts.find((a) => a.id === 'a1'))
      expect(await repo.getClassification('cat-1')).toEqual(
        snapshot.classifications.find((c) => c.id === 'cat-1'),
      )
      expect(await repo.getCollection('col-1')).toEqual(
        snapshot.collections.find((c) => c.id === 'col-1'),
      )
    })
  })

  // ── 切片 2：BinaryAsset 往返 ──
  describe('BinaryAsset 往返', () => {
    it('Blob 经 base64 序列化后往返无损', async () => {
      const originalData = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
      await repo.putAsset(
        makeAsset({
          id: 'asset-1',
          blob: new Blob([originalData], { type: 'image/png' }),
        }),
      )

      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      const restored = await repo2.getAsset('asset-1')
      expect(restored).toBeDefined()
      expect(restored!.id).toBe('asset-1')
      expect(restored!.blob.type).toBe('image/png')
      // Blob 内容一致
      const restoredData = new Uint8Array(await restored!.blob.arrayBuffer())
      expect(Array.from(restoredData)).toEqual(Array.from(originalData))
    })

    it('无 asset 的库往返正常', async () => {
      await repo.putRecipe(makeRecipe({ id: 'r1', currentVersionId: 'v1' }))
      await repo.putVersion(makeVersion({ id: 'v1', recipeId: 'r1' }))

      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      expect(await repo2.getRecipe('r1')).toBeDefined()
      expect(await repo2.getVersion('v1')).toBeDefined()
    })
  })

  // ── 切片 3：结构校验 ──
  describe('结构校验', () => {
    it('无效 JSON 抛错', () => {
      expect(() => parseBackup('not valid json')).toThrow()
    })

    it('非对象 JSON 抛错', () => {
      expect(() => parseBackup('[1, 2, 3]')).toThrow()
    })

    it('缺少 version 字段抛错', () => {
      expect(() =>
        parseBackup(JSON.stringify({ recipes: [], versions: [] })),
      ).toThrow()
    })

    it('版本号不匹配抛错', () => {
      expect(() =>
        parseBackup(
          JSON.stringify({
            version: 99,
            exportedAt: '2026-01-01T00:00:00.000Z',
            recipes: [],
            versions: [],
            attempts: [],
            classifications: [],
            collections: [],
            assets: [],
          }),
        ),
      ).toThrow()
    })

    it('缺少必要表数组抛错', () => {
      expect(() =>
        parseBackup(
          JSON.stringify({
            version: 1,
            exportedAt: '2026-01-01T00:00:00.000Z',
            recipes: [],
            versions: [],
            // missing attempts, classifications, collections, assets
          }),
        ),
      ).toThrow()
    })
  })

  // ── 切片 4：导入覆盖 ──
  describe('导入覆盖', () => {
    it('导入替换原有全部数据', async () => {
      // 原有数据
      await repo.putRecipe(makeRecipe({ id: 'old-r', currentVersionId: 'old-v' }))
      await repo.putVersion(makeVersion({ id: 'old-v', recipeId: 'old-r' }))

      // 导入新数据
      const backup = await createBackup(new InMemoryRepository()) // 空库
      // 手动构造含新数据的备份
      backup.recipes = [makeRecipe({ id: 'new-r', currentVersionId: 'new-v' })]
      backup.versions = [makeVersion({ id: 'new-v', recipeId: 'new-r' })]

      await restoreBackup(repo, backup)

      // 旧数据被清除
      expect(await repo.getRecipe('old-r')).toBeUndefined()
      expect(await repo.getVersion('old-v')).toBeUndefined()
      // 新数据存在
      expect(await repo.getRecipe('new-r')).toBeDefined()
      expect(await repo.getVersion('new-v')).toBeDefined()
    })
  })

  // ── 切片 5：空库往返 ──
  describe('空库往返', () => {
    it('空库导出导入后仍为空', async () => {
      const backup = await createBackup(repo)
      expect(backup.recipes).toHaveLength(0)
      expect(backup.versions).toHaveLength(0)
      expect(backup.attempts).toHaveLength(0)
      expect(backup.classifications).toHaveLength(0)
      expect(backup.collections).toHaveLength(0)
      expect(backup.assets).toHaveLength(0)

      const json = serializeBackup(backup)
      const parsed = parseBackup(json)

      const repo2 = new InMemoryRepository()
      await restoreBackup(repo2, parsed)

      expect(await repo2.getRecipes()).toHaveLength(0)
      expect(await repo2.getClassifications()).toHaveLength(0)
    })
  })

  // ── 切片 6：备份文件元数据 ──
  describe('备份文件元数据', () => {
    it('备份文件包含版本号和导出时间', async () => {
      const backup = await createBackup(repo)
      expect(backup.version).toBe(1)
      expect(backup.exportedAt).toBeTruthy()
      // ISO 时间格式
      expect(new Date(backup.exportedAt).toISOString()).toBe(backup.exportedAt)
    })

    it('序列化后可被解析恢复元数据', async () => {
      const backup = await createBackup(repo)
      const json = serializeBackup(backup)
      const parsed = parseBackup(json)
      expect(parsed.version).toBe(1)
      expect(parsed.exportedAt).toBe(backup.exportedAt)
    })
  })
})
