import type { Recipe, RecipeVersion, CookingAttempt, Classification, BinaryAsset } from '../db'
import type { Repository } from './repository'
import { generateId, blobToBase64, base64ToBlob } from './utils'
import { createSubClassification } from './classification-service'

// ── 类型 ─────────────────────────────────────────────────

/** 序列化的 asset（blob 转 base64） */
interface SerializableAsset {
  id: string
  dataBase64: string
  type: string
  createdAt: string
  refCount: number
}

/** 导出的单个 recipe（不含外层 format 包装） */
interface ExportedRecipe {
  recipe: Recipe
  versions: RecipeVersion[]
  attempts: CookingAttempt[]
  assets: SerializableAsset[]
}

/** 导出的分类树节点 */
interface ExportTreeNode {
  name: string
  children: ExportTreeNode[]
  recipes: ExportedRecipe[]
}

/** 批量导出文件 */
export interface BatchExportFile {
  format: 'mise-batch-export'
  version: 1
  exportedAt: string
  tree: ExportTreeNode[]
  rootRecipes: ExportedRecipe[]
}

// ── 导出 ─────────────────────────────────────────────────

/** 取单个 recipe 的全部数据（versions + attempts + assets base64） */
async function collectRecipe(repo: Repository, recipeId: string): Promise<ExportedRecipe> {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) throw new Error(`菜谱不存在: ${recipeId}`)

  const versions = await repo.getVersionsByRecipe(recipeId)
  const attempts = await repo.getAttemptsByRecipe(recipeId)

  const assetIds = new Set<string>()
  for (const v of versions) {
    for (const ref of v.coverImageRefs) assetIds.add(ref.assetId)
    for (const step of v.steps) {
      for (const ref of step.imageRefs) assetIds.add(ref.assetId)
    }
  }
  for (const a of attempts) {
    for (const ref of a.imageRefs) assetIds.add(ref.assetId)
  }

  const assets: SerializableAsset[] = []
  for (const id of assetIds) {
    const asset = await repo.getAsset(id)
    if (asset) {
      const { dataBase64, type } = await blobToBase64(asset.blob)
      assets.push({ id: asset.id, dataBase64, type, createdAt: asset.createdAt, refCount: asset.refCount })
    }
  }

  return { recipe, versions, attempts, assets }
}

/** 递归构建分类树（含子分类 + 直接归属该分类的 recipe） */
async function buildTree(
  repo: Repository,
  classificationId: string,
  allClassifications: Classification[],
  allRecipes: Recipe[],
): Promise<ExportTreeNode> {
  const cat = allClassifications.find((c) => c.id === classificationId)
  if (!cat) throw new Error(`分类不存在: ${classificationId}`)

  // 直接归属此分类的 recipe
  const recipes: ExportedRecipe[] = []
  for (const r of allRecipes) {
    if (r.classificationId === classificationId) {
      recipes.push(await collectRecipe(repo, r.id))
    }
  }

  // 递归子分类
  const children: ExportTreeNode[] = []
  for (const child of allClassifications.filter((c) => c.parentId === classificationId)) {
    children.push(await buildTree(repo, child.id, allClassifications, allRecipes))
  }

  return { name: cat.name, children, recipes }
}

/**
 * 批量导出选中的分类（含子树）和 recipe。
 * 选中分类下子树内的 recipe 自动包含在树内。
 * 不属于选中分类的选中 recipe 放入 rootRecipes。
 */
export async function exportBatch(
  repo: Repository,
  selectedClassificationIds: string[],
  selectedRecipeIds: string[],
): Promise<BatchExportFile> {
  const allClassifications = await repo.getClassifications()
  const allRecipes = (await repo.getRecipes())

  // 收集选中分类子树内的所有 recipe id（避免重复出现在 rootRecipes）
  const treeRecipeIds = new Set<string>()
  const collectSubtreeRecipeIds = (classificationId: string) => {
    for (const r of allRecipes) {
      if (r.classificationId === classificationId) treeRecipeIds.add(r.id)
    }
    for (const child of allClassifications.filter((c) => c.parentId === classificationId)) {
      collectSubtreeRecipeIds(child.id)
    }
  }
  for (const cid of selectedClassificationIds) {
    collectSubtreeRecipeIds(cid)
  }

  // 构建分类树
  const tree: ExportTreeNode[] = []
  for (const cid of selectedClassificationIds) {
    tree.push(await buildTree(repo, cid, allClassifications, allRecipes))
  }

  // rootRecipes：选中但不在选中分类树内的 recipe
  const rootRecipes: ExportedRecipe[] = []
  for (const rid of selectedRecipeIds) {
    if (!treeRecipeIds.has(rid)) {
      rootRecipes.push(await collectRecipe(repo, rid))
    }
  }

  return {
    format: 'mise-batch-export',
    version: 1,
    exportedAt: new Date().toISOString(),
    tree,
    rootRecipes,
  }
}

// ── 解析 ─────────────────────────────────────────────────

/** 校验对象是否为合法 BatchExportFile */
function isValidBatchFile(data: unknown): data is BatchExportFile {
  if (!data || typeof data !== 'object') return false
  const obj = data as Record<string, unknown>
  return (
    obj.format === 'mise-batch-export' &&
    typeof obj.version === 'number' &&
    typeof obj.exportedAt === 'string' &&
    Array.isArray(obj.tree) &&
    Array.isArray(obj.rootRecipes)
  )
}

/** 解析 JSON 字符串为 BatchExportFile，校验结构 */
export function parseBatchFile(json: string): BatchExportFile {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('无效的 JSON 格式')
  }
  if (!isValidBatchFile(data)) {
    throw new Error('不是合法的批量导出文件')
  }
  return data
}

// ── 导入 ─────────────────────────────────────────────────

/**
 * 导入单个 ExportedRecipe——所有 id 重新生成，classificationId 由调用方指定。
 */
async function importExportedRecipe(
  repo: Repository,
  data: ExportedRecipe,
  classificationId: string | null,
): Promise<Recipe> {
  const recipeIdMap = new Map<string, string>()
  const versionIdMap = new Map<string, string>()
  const assetIdMap = new Map<string, string>()
  const attemptIdMap = new Map<string, string>()

  const newRecipeId = generateId()
  recipeIdMap.set(data.recipe.id, newRecipeId)
  for (const v of data.versions) versionIdMap.set(v.id, generateId())
  for (const a of data.attempts) attemptIdMap.set(a.id, generateId())
  for (const a of data.assets) assetIdMap.set(a.id, generateId())

  // assets——refCount 按实际引用次数重新计算（而非保留源库的 refCount）
  const assetRefCount = new Map<string, number>()
  for (const v of data.versions) {
    for (const ref of v.coverImageRefs) {
      assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
    }
    for (const step of v.steps) {
      for (const ref of step.imageRefs) {
        assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
      }
    }
  }
  for (const a of data.attempts) {
    for (const ref of a.imageRefs) {
      assetRefCount.set(ref.assetId, (assetRefCount.get(ref.assetId) ?? 0) + 1)
    }
  }
  for (const a of data.assets) {
    const newId = assetIdMap.get(a.id)!
    const blob = base64ToBlob(a.dataBase64, a.type)
    const refCount = assetRefCount.get(a.id) ?? 1
    await repo.putAsset({ id: newId, blob, createdAt: a.createdAt, refCount })
  }
  // versions
  for (const v of data.versions) {
    const newVersionId = versionIdMap.get(v.id)!
    const remapped: RecipeVersion = {
      ...v,
      id: newVersionId,
      recipeId: newRecipeId,
      coverImageRefs: v.coverImageRefs.map((ref) => ({
        assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
        caption: ref.caption,
      })),
      steps: v.steps.map((s) => ({
        ...s,
        imageRefs: s.imageRefs.map((ref) => ({
          assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
          caption: ref.caption,
        })),
      })),
    }
    await repo.putVersion(remapped)
  }
  // attempts
  for (const a of data.attempts) {
    const newAttemptId = attemptIdMap.get(a.id)!
    const remapped: CookingAttempt = {
      ...a,
      id: newAttemptId,
      recipeId: newRecipeId,
      imageRefs: a.imageRefs.map((ref) => ({
        assetId: assetIdMap.get(ref.assetId) ?? ref.assetId,
        caption: ref.caption,
      })),
    }
    await repo.putAttempt(remapped)
  }
  // recipe
  const newCurrentVersionId = versionIdMap.get(data.recipe.currentVersionId)!
  const remappedRecipe: Recipe = {
    ...data.recipe,
    id: newRecipeId,
    currentVersionId: newCurrentVersionId,
    classificationId,
    collectionIds: [],
  }
  await repo.putRecipe(remappedRecipe)
  return remappedRecipe
}

/**
 * 递归导入分类树——按 name + 父级匹配已有分类：
 * 同名分类已存在 → 复用其 id，子项放其下
 * 不存在 → 创建新分类（createSubClassification）
 */
async function importTreeNode(
  repo: Repository,
  node: ExportTreeNode,
  parentId: string | null,
  existingClassifications: Classification[],
): Promise<void> {
  // 按 name + parentId 匹配已有分类
  const existing = existingClassifications.find(
    (c) => c.name === node.name && c.parentId === parentId,
  )

  let classificationId: string
  if (existing) {
    classificationId = existing.id
  } else {
    const created = await createSubClassification(repo, node.name, parentId)
    classificationId = created.id
    // 加入已列表，供子节点匹配
    existingClassifications.push(created)
  }

  // 导入该分类下的 recipe
  for (const r of node.recipes) {
    await importExportedRecipe(repo, r, classificationId)
  }

  // 递归子分类
  for (const child of node.children) {
    await importTreeNode(repo, child, classificationId, existingClassifications)
  }
}

/**
 * 批量导入——分类按同名匹配，recipe id 全部重生成。
 * 导入后刷新数据由调用方处理。
 */
export async function importBatch(
  repo: Repository,
  file: BatchExportFile,
): Promise<void> {
  const existingClassifications = await repo.getClassifications()

  for (const node of file.tree) {
    await importTreeNode(repo, node, null, existingClassifications)
  }

  // rootRecipes：不归任何分类
  for (const r of file.rootRecipes) {
    await importExportedRecipe(repo, r, null)
  }
}
