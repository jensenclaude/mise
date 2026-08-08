import type { Classification } from '../db'
import type { Repository } from './repository'
import { generateId } from './utils'

/**
 * 创建一个子分类。
 * parentId 为 null 时创建根级分类。
 */
export async function createSubClassification(
  repo: Repository,
  name: string,
  parentId: string | null,
): Promise<Classification> {
  const cat: Classification = {
    id: generateId(),
    name,
    parentId,
    deletedAt: null,
  }
  await repo.putClassification(cat)
  return cat
}

/**
 * 重命名分类——只改 name，id/parentId 不变。
 * 菜谱的 classificationId 和子分类的 parentId 指向 id，不受影响。
 */
export async function renameClassification(
  repo: Repository,
  id: string,
  newName: string,
): Promise<void> {
  const cat = await repo.getClassification(id)
  if (!cat) throw new Error(`分类不存在: ${id}`)
  await repo.putClassification({ ...cat, name: newName })
}

/**
 * 统计一个分类子树下的子分类数和菜谱数（不含分类自身，含递归子树）。
 * 用于删除确认提示显示影响范围。只统计活跃数据（不含回收站）。
 */
export async function countSubtree(
  repo: Repository,
  classificationId: string,
): Promise<{ subClassifications: number; recipes: number }> {
  const allCats = await repo.getClassifications() // 活跃分类
  const allRecipes = await repo.getRecipes() // 活跃菜谱

  // 递归收集子树所有分类 id（不含自身）
  const subtreeIds = new Set<string>()
  const collect = (parentId: string) => {
    for (const c of allCats) {
      if (c.parentId === parentId && !subtreeIds.has(c.id)) {
        subtreeIds.add(c.id)
        collect(c.id)
      }
    }
  }
  collect(classificationId)

  // 统计子树（含自身）下的菜谱
  const allIds = new Set([classificationId, ...subtreeIds])
  const recipeCount = allRecipes.filter((r) => r.classificationId && allIds.has(r.classificationId)).length

  return { subClassifications: subtreeIds.size, recipes: recipeCount }
}

/**
 * 获取分类从根到当前的完整路径（面包屑用）。
 * 返回数组从根开始，到当前分类结束。
 */
export async function getClassificationPath(
  repo: Repository,
  classificationId: string,
): Promise<Classification[]> {
  const path: Classification[] = []
  let current = await repo.getClassification(classificationId)
  while (current) {
    path.unshift(current)
    if (current.parentId) {
      current = await repo.getClassification(current.parentId)
    } else {
      break
    }
  }
  return path
}

/**
 * 获取所有根级分类（parentId=null，活跃）。
 */
export async function getRootClassifications(repo: Repository): Promise<Classification[]> {
  const all = await repo.getClassifications()
  return all.filter((c) => c.parentId === null)
}

/**
 * 获取指定父分类的直接子分类（活跃）。
 */
export async function getChildClassifications(
  repo: Repository,
  parentId: string,
): Promise<Classification[]> {
  const all = await repo.getClassifications()
  return all.filter((c) => c.parentId === parentId)
}

/**
 * 移动分类到新的父分类下（改 parentId）。
 * 防循环：不能移动到自身或自身子树下。
 */
export async function moveClassification(
  repo: Repository,
  id: string,
  newParentId: string | null,
): Promise<void> {
  const cat = await repo.getClassification(id)
  if (!cat) throw new Error(`分类不存在: ${id}`)
  if (newParentId === id) throw new Error('不能移动到自身')
  // 防循环：检查 newParentId 的祖先链不含 id
  if (newParentId) {
    const path = await getClassificationPath(repo, newParentId)
    if (path.some((c) => c.id === id)) {
      throw new Error('不能移动到自身子分类下')
    }
  }
  await repo.putClassification({ ...cat, parentId: newParentId })
}
