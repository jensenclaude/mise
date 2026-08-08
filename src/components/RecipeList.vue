<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue'
import type { Recipe, RecipeVersion, Classification, Collection } from '../db'
import type { Repository } from '../domain/repository'
import { compareTitles, compareItems, SORT_KEY_LABELS, SORT_KEYS, type SortOrder, type SortConfig, type SortKey, type SortableItem } from '../domain/search-service'
import {
  countSubtree,
  createSubClassification,
  renameClassification,
} from '../domain/classification-service'
import { trashClassification } from '../domain/trash-service'
import { createCollection, renameCollection, deleteCollection } from '../domain/collection-service'
import { showConfirm, showAlert } from '../composables/useDialog'
import LazyImage from './LazyImage.vue'
import { DIFFICULTY_LABELS, moveRecipe } from '../domain/recipe-service'
import { moveClassification } from '../domain/classification-service'
import ClassificationTreeSelect from './ClassificationTreeSelect.vue'

export interface RecipeListItem {
  recipe: Recipe
  version: RecipeVersion
}

const props = withDefaults(defineProps<{
  items: RecipeListItem[]
  classifications: Classification[]
  collections: Collection[]
  currentClassificationId: string | null
  currentCollectionId?: string | null
  repo: Repository
  searchQuery: string
  sortConfig: SortConfig
  listMode?: 'classification' | 'collection' | 'library'
}>(), {
  listMode: 'classification',
  currentCollectionId: null,
})

const emit = defineEmits<{
  select: [recipeId: string]
  createRecipe: [defaultClassificationId: string | null, defaultCollectionId?: string | null]
  enterClassification: [classificationId: string]
  enterCollection: [collectionId: string]
  navigate: [classificationId: string | null]
  updateSearchQuery: [value: string]
  updateSortConfig: [value: SortConfig]
  enterSearch: []
  classificationsChanged: []
  collectionsChanged: []
  renameRecipe: [recipeId: string, newTitle: string]
  deleteRecipe: [recipeId: string]
  backFromCollection: []
  batchExport: [classificationIds: string[], recipeIds: string[]]
}>()

// ── 模式与当前收藏夹 ─────────────────────────────────────

/** 当前选中的收藏夹对象（仅在 collection 模式 + currentCollectionId 非空时存在）。 */
const currentCollection = computed(() =>
  props.currentCollectionId
    ? props.collections.find((c) => c.id === props.currentCollectionId) ?? null
    : null,
)

// ── 面包屑路径 ───────────────────────────────────────────

/** 从 classifications 数组同步计算当前分类的完整路径（根→当前）。 */
const breadcrumb = computed<Classification[]>(() => {
  if (!props.currentClassificationId) return []
  const path: Classification[] = []
  let current = props.classifications.find((c) => c.id === props.currentClassificationId)
  while (current) {
    path.unshift(current)
    current = current.parentId
      ? props.classifications.find((c) => c.id === current!.parentId)
      : undefined
  }
  return path
})

// ── 列表内容 ─────────────────────────────────────────────

/** 当前分类的直接子分类节点（根目录时为所有根级分类）。 */
const childClassifications = computed<Classification[]>(() => {
  if (props.currentClassificationId === null) {
    return props.classifications.filter((c) => c.parentId === null)
  }
  return props.classifications.filter((c) => c.parentId === props.currentClassificationId)
})

/** 直接归属当前分类的菜谱（根目录时为未分类菜谱 classificationId=null）。 */
const directRecipes = computed<RecipeListItem[]>(() => {
  if (props.currentClassificationId === null) {
    return props.items.filter((item) => item.recipe.classificationId === null)
  }
  return props.items.filter(
    (item) => item.recipe.classificationId === props.currentClassificationId,
  )
})

// ── 子树 ─────────────────────────────────────────────────

/** 预计算：每个分类 id → 子树下（含自身）的菜谱总数。一次性遍历，避免重复递归。 */
const recipeCountByClassification = computed<Map<string, number>>(() => {
  // 1. 构建 parentId → childIds 映射
  const childrenMap = new Map<string | null, string[]>()
  for (const c of props.classifications) {
    const list = childrenMap.get(c.parentId) ?? []
    list.push(c.id)
    childrenMap.set(c.parentId, list)
  }
  // 2. 递归收集每个分类的子树 id 集
  const subtreeIds = new Map<string, Set<string>>()
  const collectSubtree = (id: string): Set<string> => {
    if (subtreeIds.has(id)) return subtreeIds.get(id)!
    const ids = new Set<string>([id])
    for (const childId of childrenMap.get(id) ?? []) {
      for (const sid of collectSubtree(childId)) ids.add(sid)
    }
    subtreeIds.set(id, ids)
    return ids
  }
  for (const c of props.classifications) collectSubtree(c.id)
  // 3. 统计每个分类的菜谱数
  const counts = new Map<string, number>()
  for (const [catId, ids] of subtreeIds) {
    counts.set(catId, props.items.filter((item) =>
      item.recipe.classificationId && ids.has(item.recipe.classificationId),
    ).length)
  }
  return counts
})

/** 当前分类子树的所有分类 id（含自身）。根目录时为 null（代表全部）。 */
const subtreeIds = computed<Set<string> | null>(() => {
  if (props.currentClassificationId === null) return null
  const ids = new Set<string>([props.currentClassificationId])
  const collect = (parentId: string) => {
    for (const c of props.classifications) {
      if (c.parentId === parentId && !ids.has(c.id)) {
        ids.add(c.id)
        collect(c.id)
      }
    }
  }
  collect(props.currentClassificationId)
  return ids
})

/** 子树内的全部菜谱。根目录时为全部菜谱。 */
const subtreeRecipes = computed<RecipeListItem[]>(() => {
  const ids = subtreeIds.value
  if (ids === null) return props.items
  return props.items.filter(
    (item) => item.recipe.classificationId && ids.has(item.recipe.classificationId),
  )
})

/** 实际展示的菜谱列表——直接归属当前分类的菜谱。 */
const displayRecipes = computed<RecipeListItem[]>(() => {
  return directRecipes.value
})

// ── 排序：目录项在前，recipe 在后，各自按 A→Z 或 Z→A 排序 ──

/** 混合列表项——收藏夹节点、分类节点或菜谱项，统一接口：id、name、可重命名、可删除。 */
interface MixedItem {
  id: string
  name: string
  type: 'collection' | 'classification' | 'recipe'
  classification?: Classification
  collection?: Collection
  item?: RecipeListItem
  /** 分类子树下的菜谱总数（仅分类项有） */
  recipeCount?: number
}

/** 把 RecipeListItem 适配为可排序项。 */
function toSortable(item: RecipeListItem): SortableItem {
  return {
    id: item.recipe.id,
    title: item.version.title,
    createdAt: item.recipe.createdAt,
    updatedAt: item.recipe.lastModifiedAt,
    difficulty: item.version.difficulty,
    cookingTime: item.version.cookingTime,
  }
}

const mixedList = computed<MixedItem[]>(() => {
  // 目录项（分类/收藏夹）按名称排序
  const sortDirs = (items: MixedItem[]): MixedItem[] =>
    items.sort((a, b) => compareTitles(a.name, b.name, props.sortConfig.direction))
  // 菜谱项按 sortConfig（主键→菜名→id）排序
  const sortRecipes = (items: MixedItem[]): MixedItem[] =>
    items.sort((a, b) => {
      if (!a.item || !b.item) return 0
      return compareItems(toSortable(a.item), toSortable(b.item), props.sortConfig)
    })

  if (props.listMode === 'library') {
    // ── 库模式：所有菜谱 ──
    const recipes: MixedItem[] = props.items.map((item) => ({
      id: item.recipe.id,
      name: item.version.title,
      type: 'recipe' as const,
      item,
    }))
    return sortRecipes(recipes)
  }
  if (props.listMode === 'collection') {
    // ── 收藏夹模式 ──
    if (props.currentCollectionId) {
      // 进入某收藏夹：只有 recipe，无子目录
      const recipes: MixedItem[] = props.items
        .filter((item) => item.recipe.collectionIds.includes(props.currentCollectionId!))
        .map((item) => ({
          id: item.recipe.id,
          name: item.version.title,
          type: 'recipe' as const,
          item,
        }))
      return sortRecipes(recipes)
    }
    // 收藏夹根级：只显示收藏夹节点——菜谱只存在于收藏夹内
    const cols: MixedItem[] = props.collections.map((c) => ({
      id: c.id,
      name: c.name,
      type: 'collection' as const,
      collection: c,
    }))
    return sortDirs(cols)
  }
  // ── 分类模式：分类节点在前 + recipe 在后 ──
  const cats: MixedItem[] = childClassifications.value.map((c) => ({
    id: c.id,
    name: c.name,
    type: 'classification' as const,
    classification: c,
    recipeCount: recipeCountByClassification.value.get(c.id) ?? 0,
  }))
  const recipes: MixedItem[] = displayRecipes.value.map((item) => ({
    id: item.recipe.id,
    name: item.version.title,
    type: 'recipe' as const,
    item,
  }))
  return [...sortDirs(cats), ...sortRecipes(recipes)]
})

/** 返回上级目录：分类模式下找父分类，收藏夹模式下回收藏夹根级。 */
function goUp() {
  if (props.listMode === 'classification' && props.currentClassificationId) {
    const current = props.classifications.find((c) => c.id === props.currentClassificationId)
    emit('navigate', current?.parentId ?? null)
  }
}

// ── 难度标签 ───────────────────────────────────────────────

function difficultyLabel(d: 'easy' | 'medium' | 'hard' | null): string {
  return d ? DIFFICULTY_LABELS[d] : ''
}

// ── 批量操作 ─────────────────────────────────────────────

const batchMode = ref(false)
const selectedIds = ref<Set<string>>(new Set())
const showMoveTarget = ref(false)
const targetClassificationId = ref<string | null>(null)

function enterBatch() {
  batchMode.value = true
  selectedIds.value = new Set()
  showMoveTarget.value = false
}
function exitBatch() {
  batchMode.value = false
  selectedIds.value = new Set()
  showMoveTarget.value = false
}

// 切换视图模式时自动退出批量操作（避免跨视图混选）
watch(() => props.listMode, () => {
  if (batchMode.value) exitBatch()
})
watch(() => props.currentClassificationId, () => {
  if (batchMode.value) exitBatch()
})
watch(() => props.currentCollectionId, () => {
  if (batchMode.value) exitBatch()
})

function toggleSelect(id: string) {
  const s = new Set(selectedIds.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  selectedIds.value = s
}
function isSelected(id: string) {
  return selectedIds.value.has(id)
}

const allSelected = computed(() =>
  mixedList.value.length > 0 && selectedIds.value.size === mixedList.value.length,
)

/** 选中的项里是否含收藏夹 */
const selectedHasCollection = computed(() =>
  [...selectedIds.value].some((id) =>
    mixedList.value.find((m) => m.id === id)?.type === 'collection',
  ),
)
/** 选中的项里是否含非收藏夹（recipe/分类） */
const selectedHasNonCollection = computed(() =>
  [...selectedIds.value].some((id) => {
    const t = mixedList.value.find((m) => m.id === id)?.type
    return t === 'recipe' || t === 'classification'
  }),
)
/** 是否含分类（删除提示文案用） */
const selectedHasClassification = computed(() =>
  [...selectedIds.value].some((id) =>
    mixedList.value.find((m) => m.id === id)?.type === 'classification',
  ),
)

/** 移动至分类：不含收藏夹才可用（收藏夹不能移分类） */
const canMove = computed(() =>
  selectedIds.value.size > 0 &&
  !selectedHasCollection.value,
)
/** 删除：不混合收藏夹+其他类型才可用 */
const canDelete = computed(() =>
  selectedIds.value.size > 0 &&
  !(selectedHasCollection.value && selectedHasNonCollection.value),
)
/** 导出：不混合收藏夹+其他类型才可用 */
const canExport = computed(() =>
  selectedIds.value.size > 0 &&
  !(selectedHasCollection.value && selectedHasNonCollection.value),
)

/** 选中的分类及其所有子分类的 id——移动至分类时禁用这些目标 */
const disabledClassificationIds = computed(() => {
  const ids = new Set<string>()
  for (const id of selectedIds.value) {
    const item = mixedList.value.find((m) => m.id === id)
    if (item?.type !== 'classification') continue
    ids.add(id)
    // 递归收集子分类
    const collect = (parentId: string) => {
      for (const c of props.classifications) {
        if (c.parentId === parentId && !ids.has(c.id)) {
          ids.add(c.id)
          collect(c.id)
        }
      }
    }
    collect(id)
  }
  return [...ids]
})

/** 删除确认文案——按选中类型 */
function batchDeleteMsg(): string {
  const count = selectedIds.value.size
  if (selectedHasCollection.value && !selectedHasNonCollection.value) {
    return `确定删除选中的 ${count} 个收藏夹？收藏夹内的菜谱不会被删除，只是取消关联。`
  }
  if (selectedHasClassification.value) {
    return `确定删除选中的 ${count} 项？分类删除会级联子树，全部进入回收站。`
  }
  return `确定删除选中的 ${count} 道菜谱？全部进入回收站。`
}

function toggleSelectAll() {
  if (allSelected.value) {
    selectedIds.value = new Set()
  } else {
    selectedIds.value = new Set(mixedList.value.map((m) => m.id))
  }
}

async function batchDelete() {
  const count = selectedIds.value.size
  if (count === 0) return
  if (!await showConfirm(batchDeleteMsg())) return
  const errors: string[] = []
  for (const id of selectedIds.value) {
    const item = mixedList.value.find((m) => m.id === id)
    if (!item) continue
    try {
      if (item.type === 'classification') {
        await trashClassification(props.repo, id)
      } else if (item.type === 'recipe') {
        await props.repo.softDeleteRecipe(id)
      } else if (item.type === 'collection') {
        await deleteCollection(props.repo, id)
      }
    } catch (e) {
      errors.push(`${item.name}: ${e instanceof Error ? e.message : String(e)}`)
    }
  }
  if (errors.length > 0) {
    await showAlert(`${count - errors.length} 项删除成功，${errors.length} 项失败：\n${errors.join('\n')}`)
  }
  emit('classificationsChanged')
  emit('collectionsChanged')
  exitBatch()
}

async function batchMoveTo(classificationId: string | null) {
  if (selectedIds.value.size === 0) return
  for (const id of selectedIds.value) {
    const item = mixedList.value.find((m) => m.id === id)
    if (!item) continue
    try {
      if (item.type === 'classification') {
        await moveClassification(props.repo, id, classificationId)
      } else if (item.type === 'recipe') {
        await moveRecipe(props.repo, id, classificationId)
      }
    } catch (e) {
      await showAlert('移动失败：' + (e instanceof Error ? e.message : String(e)))
    }
  }
  emit('classificationsChanged')
  exitBatch()
}

function batchExport() {
  const classificationIds: string[] = []
  const recipeIds: string[] = []
  for (const id of selectedIds.value) {
    const item = mixedList.value.find((m) => m.id === id)
    if (!item) continue
    if (item.type === 'classification') classificationIds.push(id)
    else if (item.type === 'recipe') recipeIds.push(id)
  }
  emit('batchExport', classificationIds, recipeIds)
  exitBatch()
}

function onSearchInput(e: Event) {
  emit('updateSearchQuery', (e.target as HTMLInputElement).value)
}

// ── 项级 ⋯ 菜单 ─────────────────────────────────────────

const openMenuId = ref<string | null>(null)

function toggleItemMenu(id: string) {
  openMenuId.value = openMenuId.value === id ? null : id
}

function closeItemMenu() {
  openMenuId.value = null
  showSortKeyMenu.value = false
}

// 点击空白处关闭⋯菜单与排序键菜单（菜单 wrapper 有 @click.stop，点击菜单内不会误触）
onMounted(() => document.addEventListener('click', closeItemMenu))
onUnmounted(() => document.removeEventListener('click', closeItemMenu))

// ── 排序键菜单 ───────────────────────────────────────────

const showSortKeyMenu = ref(false)

function toggleSortKeyMenu() {
  showSortKeyMenu.value = !showSortKeyMenu.value
}

function selectSortKey(key: SortKey) {
  showSortKeyMenu.value = false
  emit('updateSortConfig', { ...props.sortConfig, key })
}

function toggleSortDirection() {
  emit('updateSortConfig', {
    ...props.sortConfig,
    direction: props.sortConfig.direction === 'asc' ? 'desc' : 'asc',
  })
}

// ── 项级重命名（内联编辑列表项名）────────────────────────

const renamingItemId = ref<string | null>(null)
const renameValue = ref('')
const renameInputEl = ref<HTMLInputElement | null>(null)

/** 函数 ref——v-for 内 ref 是数组，用函数 ref 取第一个元素。 */
function setRenameInput(el: Element | { focus: () => void } | any) {
  renameInputEl.value = Array.isArray(el) ? el[0] : el
}

function startRename(item: MixedItem) {
  closeItemMenu()
  renamingItemId.value = item.id
  renameValue.value = item.name
  nextTick(() => {
    renameInputEl.value?.focus()
    renameInputEl.value?.select()
  })
}

async function confirmRename() {
  if (!renamingItemId.value) return
  const newName = renameValue.value.trim()
  const id = renamingItemId.value
  renamingItemId.value = null
  renameValue.value = ''
  if (!newName) return // 空输入取消

  // 找到对应项，按类型调不同操作
  const item = mixedList.value.find((m) => m.id === id)
  if (!item) return
  if (newName === item.name) return // 未改名

  try {
    if (item.type === 'classification') {
      await renameClassification(props.repo, id, newName)
      emit('classificationsChanged')
    } else if (item.type === 'collection') {
      await renameCollection(props.repo, id, newName)
      emit('collectionsChanged')
    } else {
      emit('renameRecipe', id, newName)
    }
  } catch (e) {
    await showAlert('重命名失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

function cancelRename() {
  renamingItemId.value = null
  renameValue.value = ''
}

/** Enter 确认重命名——排除 IME 组词时的 Enter。 */
function onRenameKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  confirmRename()
}

// ── 项级删除 ─────────────────────────────────────────────

async function handleDelete(item: MixedItem) {
  closeItemMenu()
  if (item.type === 'classification') {
    const { subClassifications, recipes } = await countSubtree(props.repo, item.id)
    const msg = `删除 '${item.name}' 将同时删除其下 ${subClassifications} 个子分类和 ${recipes} 道菜谱（含制作记录），全部进入回收站。`
    if (await showConfirm(msg)) {
      await trashClassification(props.repo, item.id)
      emit('classificationsChanged')
      // 如果删的是当前分类，回根目录
      if (props.currentClassificationId === item.id) {
        emit('navigate', null)
      }
    }
  } else if (item.type === 'collection') {
    const msg = `确定删除收藏夹「${item.name}」？收藏夹内的菜谱不会被删除，只是取消关联。`
    if (await showConfirm(msg)) {
      await deleteCollection(props.repo, item.id)
      emit('collectionsChanged')
    }
  } else {
    if (await showConfirm(`确定删除'${item.name}'？这道菜谱及其制作记录将进入回收站。`)) {
      emit('deleteRecipe', item.id)
    }
  }
}

// ── 新建分类（内联输入）────────────────────────────────

const newClassificationName = ref('')
const isCreatingClassification = ref(false)
const newClassificationInput = ref<HTMLInputElement | null>(null)

function startCreateClassification() {
  isCreatingClassification.value = true
  newClassificationName.value = ''
  // 下一个 tick 后聚焦（等 DOM 渲染）
  nextTick(() => {
    newClassificationInput.value?.focus()
  })
}

async function confirmCreateClassification() {
  if (!isCreatingClassification.value) return
  const name = newClassificationName.value.trim()
  isCreatingClassification.value = false
  newClassificationName.value = ''
  if (name) {
    try {
      await createSubClassification(props.repo, name, props.currentClassificationId)
      emit('classificationsChanged')
    } catch (e) {
      await showAlert('新建分类失败：' + (e instanceof Error ? e.message : String(e)))
    }
  }
}

function cancelCreateClassification() {
  isCreatingClassification.value = false
  newClassificationName.value = ''
}

/** Enter 确认新建——排除 IME 组词时的 Enter。 */
function onCreateKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  confirmCreateClassification()
}

// ── 新建收藏夹（内联输入，仅根目录）──────────────────────

const newCollectionName = ref('')
const isCreatingCollection = ref(false)
const newCollectionInput = ref<HTMLInputElement | null>(null)

function startCreateCollection() {
  isCreatingCollection.value = true
  newCollectionName.value = ''
  nextTick(() => {
    newCollectionInput.value?.focus()
  })
}

async function confirmCreateCollection() {
  if (!isCreatingCollection.value) return
  const name = newCollectionName.value.trim()
  isCreatingCollection.value = false
  newCollectionName.value = ''
  if (name) {
    try {
      await createCollection(props.repo, name)
      emit('collectionsChanged')
    } catch (e) {
      await showAlert('新建收藏夹失败：' + (e instanceof Error ? e.message : String(e)))
    }
  }
}

function cancelCreateCollection() {
  isCreatingCollection.value = false
  newCollectionName.value = ''
}

function onCollectionCreateKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  confirmCreateCollection()
}

// ── 收藏夹头部 ⋯ 菜单（收藏夹内部视图）────────────────────

const showCollectionHeaderMenu = ref(false)

function toggleCollectionHeaderMenu() {
  showCollectionHeaderMenu.value = !showCollectionHeaderMenu.value
}

function closeCollectionHeaderMenu() {
  showCollectionHeaderMenu.value = false
}

const isRenamingCollectionHeader = ref(false)
const collectionHeaderRenameValue = ref('')
const collectionHeaderRenameInput = ref<HTMLInputElement | null>(null)

function startCollectionHeaderRename() {
  closeCollectionHeaderMenu()
  isRenamingCollectionHeader.value = true
  collectionHeaderRenameValue.value = currentCollection.value?.name ?? ''
  nextTick(() => {
    collectionHeaderRenameInput.value?.focus()
    collectionHeaderRenameInput.value?.select()
  })
}

async function confirmCollectionHeaderRename() {
  if (!isRenamingCollectionHeader.value) return
  const newName = collectionHeaderRenameValue.value.trim()
  isRenamingCollectionHeader.value = false
  collectionHeaderRenameValue.value = ''
  if (!newName || !currentCollection.value || newName === currentCollection.value.name) return
  try {
    await renameCollection(props.repo, currentCollection.value.id, newName)
    emit('collectionsChanged')
  } catch (e) {
    await showAlert('重命名失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

function cancelCollectionHeaderRename() {
  isRenamingCollectionHeader.value = false
  collectionHeaderRenameValue.value = ''
}

function onCollectionHeaderRenameKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Enter') confirmCollectionHeaderRename()
  else if (e.key === 'Escape') cancelCollectionHeaderRename()
}

async function handleDeleteCurrentCollection() {
  closeCollectionHeaderMenu()
  if (!currentCollection.value) return
  const msg = `确定删除收藏夹「${currentCollection.value.name}」？收藏夹内的菜谱不会被删除，只是取消关联。`
  if (await showConfirm(msg)) {
    await deleteCollection(props.repo, currentCollection.value.id)
    emit('collectionsChanged')
    emit('backFromCollection')
  }
}

// ── 空状态文案 ───────────────────────────────────────────

const emptyStateMessage = computed(() => {
  if (props.listMode === 'library') {
    return '还没有菜谱，点「新建菜谱」开始记录。'
  }
  if (props.listMode === 'collection') {
    if (props.currentCollectionId) return '这个收藏夹还没有菜谱。'
    return '还没有收藏夹，点「新建收藏夹」开始整理。'
  }
  return props.currentClassificationId === null
    ? '还没有菜谱，点「新建菜谱」开始记录。'
    : '该分类下还没有内容。'
})

/** 切换分类时关闭⋯菜单。 */
function enterClassification(id: string) {
  closeItemMenu()
  emit('enterClassification', id)
}

function navigateTo(id: string | null) {
  closeItemMenu()
  emit('navigate', id)
}
</script>

<template>
  <div class="recipe-list-view">
    <!-- 标题 -->
    <div class="list-header">
      <h1>MiSE</h1>
      <p class="tagline">个人专属菜谱</p>
    </div>

    <!-- 搜索框 + 排序 -->
    <div class="search-bar">
      <input
        :value="searchQuery"
        type="search"
        placeholder="按菜名或食材搜索…"
        class="search-input"
        @input="onSearchInput"
        @focus="emit('enterSearch')"
      />
      <div class="sort-bar">
        <div class="sort-key-wrapper" @click.stop>
          <button class="sort-key-btn" @click="toggleSortKeyMenu">
            {{ SORT_KEY_LABELS[sortConfig.key] }} <span class="caret">▼</span>
          </button>
          <div v-if="showSortKeyMenu" class="sort-key-dropdown">
            <button
              v-for="key in SORT_KEYS"
              :key="key"
              class="sort-key-option"
              :class="{ active: sortConfig.key === key }"
              @click="selectSortKey(key)"
            >
              {{ SORT_KEY_LABELS[key] }}
            </button>
          </div>
        </div>
        <button
          class="sort-dir-btn"
          :title="sortConfig.direction === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
          @click="toggleSortDirection"
        >
          {{ sortConfig.direction === 'asc' ? '↑' : '↓' }}
        </button>
      </div>
    </div>

    <!-- 新建按钮行 / 批量操作栏 -->
    <div class="create-bar">
      <template v-if="!batchMode">
        <button
          v-if="listMode === 'classification' || listMode === 'library' || currentCollectionId"
          class="btn-create"
          @click="emit('createRecipe', listMode === 'classification' ? currentClassificationId : null, listMode === 'collection' ? currentCollectionId : null)"
        >
          + 新建菜谱
        </button>
        <button v-if="listMode === 'classification'" class="btn-create-sub" @click="startCreateClassification">
          + 新建分类
        </button>
        <button
          v-if="listMode === 'collection' && !currentCollectionId"
          class="btn-create-sub"
          @click="startCreateCollection"
        >
          + 新建收藏夹
        </button>
        <button class="btn-batch" @click="enterBatch">批量操作</button>
      </template>
      <template v-else>
        <button class="btn-batch-action" @click="toggleSelectAll">{{ allSelected ? '取消全选' : '全选' }}</button>
        <button class="btn-batch-action" :disabled="!canMove" @click="showMoveTarget = !showMoveTarget">移动至分类</button>
        <button class="btn-batch-danger" :disabled="!canDelete" @click="batchDelete">删除({{ selectedIds.size }})</button>
        <button class="btn-batch-action" :disabled="!canExport" @click="batchExport">导出</button>
        <button class="btn-batch-cancel" @click="exitBatch">取消</button>
      </template>
    </div>

    <!-- 批量移动至分类下拉 -->
    <div v-if="batchMode && showMoveTarget" class="batch-move-target">
      <ClassificationTreeSelect
        v-model="targetClassificationId"
        :classifications="classifications"
        :default-open="true"
        :hide-trigger="true"
        :disabled-id="currentClassificationId"
        :disabled-ids="disabledClassificationIds"
        @update:modelValue="batchMoveTo"
      />
    </div>

    <!-- 面包屑（分类模式）-->
    <div v-if="listMode === 'classification'" class="breadcrumb-bar">
      <nav class="breadcrumb">
        <span class="crumb crumb-root" @click="navigateTo(null)">根目录</span>
        <!-- 非最后一段 -->
        <template v-for="(c, i) in breadcrumb.slice(0, -1)" :key="c.id">
          <span class="crumb-sep">/</span>
          <span class="crumb" @click="navigateTo(c.id)">{{ c.name }}</span>
        </template>
        <!-- 最后一段 -->
        <template v-if="breadcrumb.length > 0">
          <span class="crumb-sep">/</span>
          <span class="crumb" @click="navigateTo(breadcrumb[breadcrumb.length - 1].id)">
            {{ breadcrumb[breadcrumb.length - 1].name }}
          </span>
        </template>
      </nav>
    </div>

    <!-- 收藏夹头部（收藏夹模式 + 进入某收藏夹）-->
    <div v-if="listMode === 'collection' && currentCollection" class="collection-header">
      <button class="btn-back" :disabled="batchMode" @click="emit('backFromCollection')">← 返回</button>
      <div class="header-title-area">
        <input
          v-if="isRenamingCollectionHeader"
          ref="collectionHeaderRenameInput"
          v-model="collectionHeaderRenameValue"
          type="text"
          class="rename-input"
          @keydown="onCollectionHeaderRenameKeydown"
          @blur="confirmCollectionHeaderRename"
        />
        <h2 v-else>{{ currentCollection.name }}</h2>
      </div>
      <div class="header-menu-wrapper" @click.stop>
        <button class="btn-menu" @click="toggleCollectionHeaderMenu">⋯</button>
        <div v-if="showCollectionHeaderMenu" class="menu-dropdown">
          <button class="menu-item" @click="startCollectionHeaderRename">重命名</button>
          <button class="menu-item menu-danger" @click="handleDeleteCurrentCollection">删除收藏夹</button>
        </div>
      </div>
    </div>

    <!-- 上级目录按钮（非根目录时显示，紧贴列表上方） -->
    <button
      v-if="listMode === 'classification' && currentClassificationId !== null && !batchMode"
      class="btn-up"
      @click="goUp"
    >
      ← 返回上级
    </button>

    <!-- 内联新建分类输入项（仅分类模式） -->
    <div v-if="listMode === 'classification' && isCreatingClassification" class="new-classification-item">
      <span class="classification-bar"></span>
      <input
        ref="newClassificationInput"
        v-model="newClassificationName"
        type="text"
        placeholder="输入分类名称…"
        class="new-classification-input"
        @keydown.enter="onCreateKeydown"
        @keydown.esc="cancelCreateClassification"
        @blur="confirmCreateClassification"
      />
    </div>

    <!-- 内联新建收藏夹输入项（仅收藏夹模式根级） -->
    <div v-if="listMode === 'collection' && !currentCollectionId && isCreatingCollection" class="new-classification-item">
      <span class="classification-bar collection-bar"></span>
      <input
        ref="newCollectionInput"
        v-model="newCollectionName"
        type="text"
        placeholder="输入收藏夹名称…"
        class="new-classification-input"
        @keydown.enter="onCollectionCreateKeydown"
        @keydown.esc="cancelCreateCollection"
        @blur="confirmCreateCollection"
      />
    </div>

    <!-- 混合列表 -->
    <p
      v-if="mixedList.length === 0"
      class="empty-state"
    >
      {{ emptyStateMessage }}
    </p>

    <ul v-else class="mixed-list">
      <!-- 统一 A→Z 排序的混合列表：分类节点与菜谱交错，每项右侧有⋯菜单 -->
      <li
        v-for="entry in mixedList"
        :key="entry.id"
        :class="[entry.type === 'recipe' ? 'recipe-item' : 'classification-item', { 'menu-open': openMenuId === entry.id, 'batch-selected': isSelected(entry.id) }]"
        @click="batchMode ? toggleSelect(entry.id) : (entry.type === 'classification' ? enterClassification(entry.id) : entry.type === 'collection' ? emit('enterCollection', entry.id) : emit('select', entry.id))"
      >
        <template v-if="entry.type === 'classification'">
          <span class="classification-bar"></span>
        </template>
        <template v-else-if="entry.type === 'collection'">
          <span class="classification-bar collection-bar"></span>
        </template>

        <!-- 重命名时显示输入框，否则显示名字 -->
        <input
          v-if="renamingItemId === entry.id"
          :ref="setRenameInput"
          v-model="renameValue"
          type="text"
          class="item-rename-input"
          @click.stop
          @keydown.enter="onRenameKeydown"
          @keydown.esc="cancelRename"
          @blur="confirmRename"
        />
        <template v-else>
          <span v-if="entry.type === 'classification'" class="classification-name">{{ entry.name }}</span>
          <span v-if="entry.type === 'classification' && entry.recipeCount !== undefined" class="classification-count">{{ entry.recipeCount }}</span>
          <span v-else-if="entry.type === 'collection'" class="classification-name">{{ entry.name }}</span>
          <template v-else>
            <LazyImage
              v-if="entry.item && entry.item.version.coverImageRefs[0]"
              :asset-id="entry.item.version.coverImageRefs[0].assetId"
              :repo="repo"
              alt="封面"
              width="56px"
              height="56px"
              class="recipe-cover"
            />
            <div v-else class="recipe-cover recipe-cover-empty"></div>
            <div class="recipe-info">
              <span class="recipe-title">{{ entry.name }}</span>
              <div class="recipe-meta">
                <span v-if="entry.item && entry.item.version.difficulty" class="meta-chip" :class="`meta-chip-${entry.item.version.difficulty}`">
                  {{ difficultyLabel(entry.item.version.difficulty) }}
                </span>
                <span v-if="entry.item && entry.item.version.cookingTime" class="meta-text">
                  {{ entry.item.version.cookingTime }} 分钟
                </span>
                <span v-if="entry.item && entry.item.version.description" class="recipe-desc">
                  {{ entry.item.version.description }}
                </span>
              </div>
            </div>
          </template>
        </template>

        <!-- 项级⋯菜单 -->
        <div v-if="!batchMode && renamingItemId !== entry.id" class="item-menu-wrapper" @click.stop>
          <button class="btn-item-menu" @click="toggleItemMenu(entry.id)">⋯</button>
          <div v-if="openMenuId === entry.id" class="item-menu-dropdown">
            <button class="menu-item" @click="startRename(entry)">重命名</button>
            <button class="menu-item menu-danger" @click="handleDelete(entry)">删除</button>
          </div>
        </div>
      </li>
    </ul>

  </div>
</template>

<style scoped>
.recipe-list-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 0 120px;
}

.list-header {
  margin-bottom: 20px;
}

.btn-up {
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 18px;
  color: var(--accent-primary);
  font-family: var(--font-display);
  font-size: 14px;
  cursor: pointer;
  margin-bottom: 12px;
  display: inline-flex;
  align-items: center;
  transition: all var(--dur-fast) var(--ease-out);
}
.btn-up:hover {
  background: var(--bg-hover);
  border-color: var(--accent-primary);
}
.btn-up:active {
  transform: scale(0.96);
}

.list-header h1 {
  font-size: 32px;
  margin: 0 0 4px;
  font-family: var(--font-display);
  color: var(--text-primary);
  letter-spacing: 0.5px;
}

.tagline {
  color: var(--text-secondary);
  margin: 0;
  font-style: italic;
  font-size: 14px;
}

/* 搜索框 + 排序 */
.search-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.search-input {
  flex: 1;
  padding: 10px 14px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: 16px;
  font-family: inherit;
  box-sizing: border-box;
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px rgba(76, 175, 80, 0.15);
}

.sort-bar {
  display: flex;
  gap: 6px;
  align-items: center;
}

.sort-key-wrapper {
  position: relative;
}

.sort-key-btn {
  padding: 10px 12px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
}

.sort-key-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.caret {
  font-size: 10px;
  opacity: 0.7;
  margin-left: 2px;
}

.sort-key-dropdown {
  position: absolute;
  right: 0;
  top: 100%;
  margin-top: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  z-index: 60;
  min-width: 120px;
  overflow: hidden;
  transform-origin: top right;
  animation: dropdownIn 200ms var(--ease-out);
}

.sort-key-option {
  display: block;
  width: 100%;
  padding: 8px 16px;
  background: none;
  border: none;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  color: var(--text-primary);
}

.sort-key-option:hover {
  background: var(--bg-hover);
}

.sort-key-option.active {
  color: var(--accent-primary);
  font-weight: 600;
}

.sort-dir-btn {
  padding: 10px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 16px;
  color: var(--text-secondary);
  cursor: pointer;
  font-family: inherit;
}

.sort-dir-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

/* 面包屑 + ⋯ 菜单 */
.breadcrumb-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
  position: relative;
}

.breadcrumb {
  flex: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 14px;
}

.crumb {
  color: var(--text-secondary);
  cursor: pointer;
  transition: color var(--dur-fast) var(--ease-out);
}

.crumb:hover {
  color: var(--accent-primary);
}

/* 面包屑最后一段（当前页）用主色 */
.breadcrumb > span:last-child.crumb {
  color: var(--accent-primary);
}

.crumb-sep {
  color: var(--text-muted);
}

/* 收藏夹头部（进入收藏夹后的 header）*/
.collection-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 20px;
}

.btn-back {
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 18px;
  color: var(--accent-primary);
  font-family: var(--font-display);
  font-size: 14px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  transition: all var(--dur-fast) var(--ease-out);
}

.btn-back:hover {
  background: var(--bg-hover);
  border-color: var(--accent-primary);
}

.btn-back:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.header-title-area {
  flex: 1;
}

.header-title-area h2 {
  margin: 0;
  font-size: 20px;
  font-family: var(--font-display);
  color: var(--accent-warm);
}

.header-menu-wrapper {
  position: relative;
}

.btn-menu {
  background: none;
  border: none;
  font-size: 18px;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px 8px;
  line-height: 1;
  border-radius: var(--radius-sm);
}

.btn-menu:hover {
  color: var(--text-primary);
  background: var(--bg-elevated);
}

.menu-dropdown {
  position: absolute;
  right: 0;
  top: 100%;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  z-index: 20;
  min-width: 120px;
  overflow: hidden;
  transform-origin: top right;
  animation: dropdownIn 200ms var(--ease-out);
}

@keyframes dropdownIn {
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
}

.menu-item {
  display: block;
  width: 100%;
  padding: 8px 16px;
  background: none;
  border: none;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  color: var(--text-primary);
}

.menu-item:hover {
  background: var(--bg-hover);
}

.menu-danger {
  color: var(--danger);
}

/* 新建按钮行 */
.create-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
  flex-wrap: wrap;
}

.btn-create {
  background: var(--accent-primary);
  color: var(--bg-base);
  border: 1px solid transparent;
  border-radius: var(--radius-full);
  padding: 8px 20px;
  font-size: 15px;
  cursor: pointer;
  font-weight: 600;
  font-family: inherit;
  box-shadow: var(--shadow-sm);
}

.btn-create:hover {
  background: var(--accent-primary-dim);
  box-shadow: var(--shadow-md);
}

.btn-create-sub {
  background: transparent;
  color: var(--accent-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
  font-family: inherit;
}

.btn-create-sub:hover {
  background: var(--bg-elevated);
  border-color: var(--accent-primary);
}

/* 批量操作按钮 */
.btn-batch {
  margin-left: auto;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
  font-family: inherit;
  transition: all var(--dur-fast) var(--ease-out);
}
.btn-batch:hover {
  background: var(--bg-elevated);
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.btn-batch-action {
  background: transparent;
  color: var(--accent-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-action:hover {
  background: var(--bg-hover);
  border-color: var(--accent-primary);
}

.btn-batch-danger {
  background: transparent;
  color: var(--danger);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-danger:hover {
  background: rgba(229, 115, 115, 0.12);
  border-color: var(--danger);
}

.btn-batch-cancel {
  margin-left: auto;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-cancel:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.btn-batch-action:disabled,
.btn-batch-danger:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.batch-move-target {
  margin-bottom: 12px;
}

/* 批量选中项高亮 */
.classification-item.batch-selected,
.recipe-item.batch-selected {
  background: rgba(76, 175, 80, 0.1);
  border-color: var(--accent-primary);
}

/* 空状态 */
.empty-state {
  color: var(--text-muted);
  font-size: 16px;
  text-align: center;
  padding: 60px 0;
  font-family: var(--font-display);
  font-style: italic;
  line-height: 1.6;
}

/* 混合列表 */
.mixed-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

/* 列表项卡片基础 */
.classification-item,
.recipe-item {
  position: relative;
  padding: 14px 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: var(--radius-md);
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  min-height: 80px;
  animation: itemEnter var(--dur-normal) var(--ease-out) both;
  transition: background var(--dur-fast) var(--ease-out),
              transform var(--dur-fast) var(--ease-out),
              box-shadow var(--dur-fast) var(--ease-out);
}

/* 打开⋯菜单的项提升层级，避免下拉被下方项遮挡 */
.menu-open {
  z-index: 30;
}

.classification-item {
  border-left: 3px solid var(--accent-primary);
}

.classification-item:hover {
  background: var(--bg-hover);
  box-shadow: var(--shadow-sm);
}

.classification-item:hover .classification-name {
  color: var(--accent-primary);
}

/* recipe 项：比目录项更大，展示封面图 + 元信息 */
.recipe-item {
  padding: 12px 16px;
  gap: 14px;
  align-items: center;
}

.recipe-cover {
  flex-shrink: 0;
}

.recipe-cover-empty {
  width: 56px;
  height: 56px;
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
}

.recipe-info {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.recipe-meta {
  display: flex;
  gap: 8px;
  align-items: center;
}

.meta-chip {
  font-size: 12px;
  padding: 1px 8px;
  border-radius: var(--radius-full);
  white-space: nowrap;
}
.meta-chip-easy {
  color: var(--accent-primary);
  background: rgba(76, 175, 80, 0.12);
}
.meta-chip-medium {
  color: var(--accent-warm);
  background: rgba(232, 181, 99, 0.14);
}
.meta-chip-hard {
  color: var(--danger);
  background: rgba(229, 115, 115, 0.14);
}

.meta-text {
  font-size: 12px;
  color: var(--text-muted);
  white-space: nowrap;
}

.recipe-desc {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: 12px;
  color: var(--text-muted);
  -webkit-mask-image: linear-gradient(to right, #000 60%, transparent 100%);
  mask-image: linear-gradient(to right, #000 60%, transparent 100%);
}

/* recipe 项 hover 上移 */
.recipe-item:hover {
  background: var(--bg-hover);
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.recipe-item:hover .recipe-title {
  color: var(--accent-primary);
}

/* stagger 入场 */
.mixed-list li:nth-child(1) { animation-delay: 0ms; }
.mixed-list li:nth-child(2) { animation-delay: 40ms; }
.mixed-list li:nth-child(3) { animation-delay: 80ms; }
.mixed-list li:nth-child(4) { animation-delay: 120ms; }
.mixed-list li:nth-child(5) { animation-delay: 160ms; }
.mixed-list li:nth-child(6) { animation-delay: 200ms; }
.mixed-list li:nth-child(7) { animation-delay: 240ms; }
.mixed-list li:nth-child(8) { animation-delay: 280ms; }
.mixed-list li:nth-child(9) { animation-delay: 320ms; }
.mixed-list li:nth-child(10) { animation-delay: 360ms; }

@keyframes itemEnter {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.folder-icon {
  font-size: 18px;
}

/* 分类/收藏夹项的绿色竖线指示 */
.classification-bar {
  display: inline-block;
  width: 3px;
  height: 20px;
  background: var(--accent-primary);
  border-radius: 2px;
  margin-right: 10px;
  flex-shrink: 0;
}
.collection-bar {
  background: var(--accent-warm);
}

/* 内联新建分类/收藏夹输入项 */
.new-classification-item {
  padding: 14px 16px;
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-focus);
  border-radius: var(--radius-md);
  animation: inlineInputIn 200ms var(--ease-out);
}

@keyframes inlineInputIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.new-classification-input {
  flex: 1;
  border: 1px solid var(--border-focus);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  font-size: 16px;
  font-family: inherit;
  outline: none;
  background: var(--bg-base);
  color: var(--text-primary);
}

.rename-input {
  width: 100%;
  border: 1px solid var(--border-focus);
  border-radius: var(--radius-sm);
  padding: 6px 10px;
  font-size: 16px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
  background: var(--bg-base);
  color: var(--text-primary);
}

/* 项级⋯菜单 */
.item-menu-wrapper {
  margin-left: auto;
  position: relative;
  z-index: 50;
}

.btn-item-menu {
  background: none;
  border: none;
  font-size: 18px;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px 8px;
  line-height: 1;
  border-radius: var(--radius-sm);
}

.btn-item-menu:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}

.item-menu-dropdown {
  position: absolute;
  right: 0;
  top: 100%;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  z-index: 50;
  min-width: 100px;
  overflow: hidden;
  transform-origin: top right;
  animation: dropdownIn 200ms var(--ease-out);
}

.item-rename-input {
  border: 1px solid var(--border-focus);
  border-radius: var(--radius-sm);
  padding: 4px 8px;
  font-size: 16px;
  font-family: inherit;
  outline: none;
  flex: 1;
  background: var(--bg-base);
  color: var(--text-primary);
}

.classification-name {
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  color: var(--text-primary);
  transition: color var(--dur-fast) var(--ease-out);
}

.classification-count {
  font-size: 12px;
  color: var(--text-muted);
  background: var(--bg-surface);
  padding: 1px 8px;
  border-radius: var(--radius-full);
}

.list-divider {
  border-bottom: 2px solid var(--border-subtle);
  margin: 0;
  padding: 0;
  height: 0;
  list-style: none;
}

.recipe-title {
  font-family: var(--font-display);
  font-size: 16px;
  font-weight: 500;
  color: var(--text-primary);
  transition: color var(--dur-fast) var(--ease-out);
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .mixed-list li,
  .new-classification-item,
  .menu-dropdown,
  .item-menu-dropdown {
    animation: none !important;
  }
  .recipe-item:hover {
    transform: none !important;
  }
}
</style>
