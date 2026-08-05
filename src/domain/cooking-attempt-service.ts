import type { CookingAttempt, ImageReference, BinaryAsset } from '../db'
import type { Repository } from './repository'
import type { DraftImage } from './recipe-service'
import { generateId } from './utils'

// ── 类型 ─────────────────────────────────────────────────

/** 记制作时的输入——日期 + 可选叙述 + 成品照草稿。 */
export interface AttemptInput {
  date: string
  narrative: string | null
  images?: DraftImage[]
}

// ── 领域服务 ─────────────────────────────────────────────

/**
 * 为菜谱记一次制作：引用 (recipeId, currentVersion.versionNumber)，
 * 写入 Repository。narrative 可空——只记"做过一次"这个事实。
 * 菜谱或当前版本不存在时抛错。
 */
export async function recordAttempt(
  repo: Repository,
  recipeId: string,
  input: AttemptInput,
): Promise<CookingAttempt> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) {
    throw new Error(`菜谱不存在: ${recipeId}`)
  }

  const version = await repo.getVersion(recipe.currentVersionId)
  if (!version) {
    throw new Error(`版本不存在: ${recipe.currentVersionId}`)
  }

  const timestamp = new Date().toISOString()

  // ── 处理成品照草稿：新建 asset + 生成 ImageReference ──
  const imageRefs: ImageReference[] = []
  const newAssets: BinaryAsset[] = []

  for (const draft of input.images ?? []) {
    if (draft.newBlob) {
      const assetId = generateId()
      newAssets.push({
        id: assetId,
        blob: draft.newBlob,
        createdAt: timestamp,
        refCount: 1,
      })
      imageRefs.push({ assetId, caption: null })
    } else if (draft.existing) {
      imageRefs.push(draft.existing)
    }
  }

  const attempt: CookingAttempt = {
    id: generateId(),
    recipeId,
    versionNumber: version.versionNumber,
    date: input.date,
    createdAt: timestamp,
    narrative: input.narrative,
    imageRefs,
  }

  // 制作记录写入与图片 asset 写入在同一事务（ADR-0005）
  await repo.commitAttemptWithImages(attempt, newAssets, [])
  return attempt
}

/**
 * 后补/修改某条制作记录的叙述与成品照。
 * narrative 可从空改为有内容、从有内容改为空、或改为新内容。
 * images 为成品照草稿，传入时对比已有引用算出增删，一次性提交。
 * versionNumber 不变——做的是哪个版本就是哪个版本。
 * attempt 不存在时抛错。
 */
export async function updateAttemptNarrative(
  repo: Repository,
  attemptId: string,
  narrative: string | null,
  images?: DraftImage[],
): Promise<void> {
  const attempt = await repo.getAttempt(attemptId)
  if (!attempt) {
    throw new Error(`制作记录不存在: ${attemptId}`)
  }

  const timestamp = new Date().toISOString()
  const newAssets: BinaryAsset[] = []
  const removedAssetIds: string[] = []

  const oldAssetIds = new Set(attempt.imageRefs.map((r) => r.assetId))
  const retainedAssetIds = new Set<string>()

  const imageRefs: ImageReference[] = []
  if (images) {
    for (const draft of images) {
      if (draft.newBlob) {
        const assetId = generateId()
        newAssets.push({ id: assetId, blob: draft.newBlob, createdAt: timestamp, refCount: 1 })
        imageRefs.push({ assetId, caption: null })
      } else if (draft.existing) {
        imageRefs.push(draft.existing)
        retainedAssetIds.add(draft.existing.assetId)
      }
    }

    for (const oldId of oldAssetIds) {
      if (!retainedAssetIds.has(oldId)) {
        removedAssetIds.push(oldId)
      }
    }
  } else {
    // 没传 images，保持原有引用
    imageRefs.push(...attempt.imageRefs)
  }

  const updated: CookingAttempt = {
    ...attempt,
    narrative,
    imageRefs,
  }

  // 制作记录写入与图片引用变更在同一事务（ADR-0005）
  await repo.commitAttemptWithImages(updated, newAssets, removedAssetIds)
}

/**
 * 列出某道菜的全部制作记录，按制作日期倒序排列；同日多条按创建时刻倒序。
 * createdAt 作为同日次序键——date 仅精确到日，同日多次制作需靠 createdAt 区分先后。
 * 菜谱被软删时返回空（回收站中的 attempt 不在正常视图中展示）。
 */
export async function listAttempts(
  repo: Repository,
  recipeId: string,
): Promise<CookingAttempt[]> {
  const attempts = await repo.getAttemptsByRecipe(recipeId)
  return attempts.sort((a, b) => {
    const byDate = b.date.localeCompare(a.date)
    if (byDate !== 0) return byDate
    // 同日：按 createdAt 倒序；旧数据无 createdAt 时视为最早
    const ca = a.createdAt ?? ''
    const cb = b.createdAt ?? ''
    return cb.localeCompare(ca)
  })
}

/**
 * 硬删除一条制作记录——直接从 Repository 移除（不进回收站）。
 * repo.deleteAttempt 会递减其引用的 asset refCount，归零物理删。
 * attempt 不存在时抛错。UI 层应在调用前用确认对话框防误删。
 */
export async function deleteAttempt(repo: Repository, attemptId: string): Promise<void> {
  const attempt = await repo.getAttempt(attemptId)
  if (!attempt) {
    throw new Error(`制作记录不存在: ${attemptId}`)
  }
  await repo.deleteAttempt(attemptId)
}
