<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import type { Recipe, RecipeVersion, Classification, Collection } from '../db'
import type { Repository } from '../domain/repository'
import { compareTitles, type SortOrder } from '../domain/search-service'
import {
  countSubtree,
  createSubClassification,
  renameClassification,
} from '../domain/classification-service'
import { trashClassification } from '../domain/trash-service'
import { createCollection, renameCollection, deleteCollection } from '../domain/collection-service'
import { showConfirm } from '../composables/useDialog'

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
  sortOrder: SortOrder
  listMode?: 'classification' | 'collection'
}>(), {
  listMode: 'classification',
  currentCollectionId: null,
})

const emit = defineEmits<{
  select: [recipeId: string]
  createRecipe: [defaultClassificationId: string | null]
  enterClassification: [classificationId: string]
  enterCollection: [collectionId: string]
  navigate: [classificationId: string | null]
  updateSearchQuery: [value: string]
  updateSortOrder: [value: SortOrder]
  enterSearch: []
  classificationsChanged: []
  collectionsChanged: []
  renameRecipe: [recipeId: string, newTitle: string]
  deleteRecipe: [recipeId: string]
  backFromCollection: []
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

// ── 子树与标签筛选 ───────────────────────────────────────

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

/** 子树内的全部菜谱（标签筛选的范围）。根目录时为全部菜谱。 */
const subtreeRecipes = computed<RecipeListItem[]>(() => {
  const ids = subtreeIds.value
  if (ids === null) return props.items
  return props.items.filter(
    (item) => item.recipe.classificationId && ids.has(item.recipe.classificationId),
  )
})

/** 子树内用过的标签（去重、排序）。 */
const subtreeTags = computed<string[]>(() => {
  const tags = new Set<string>()
  for (const item of subtreeRecipes.value) {
    for (const tag of item.version.tags) {
      tags.add(tag)
    }
  }
  return [...tags].sort()
})

const selectedTag = ref<string | null>(null)

/** 实际展示的菜谱列表。无标签筛选时只显示直接归属的；有标签时扩展到子树。 */
const displayRecipes = computed<RecipeListItem[]>(() => {
  if (selectedTag.value) {
    return subtreeRecipes.value.filter((item) =>
      item.version.tags.includes(selectedTag.value!),
    )
  }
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
}

const mixedList = computed<MixedItem[]>(() => {
  // 辅助：按 sortOrder 排序
  const sortByOrder = (items: MixedItem[]): MixedItem[] =>
    items.sort((a, b) => compareTitles(a.name, b.name, props.sortOrder))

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
      return sortByOrder(recipes)
    }
    // 收藏夹根级：收藏夹节点 + 未归任何收藏夹的菜谱
    const cols: MixedItem[] = props.collections.map((c) => ({
      id: c.id,
      name: c.name,
      type: 'collection' as const,
      collection: c,
    }))
    const recipes: MixedItem[] = props.items
      .filter((item) => item.recipe.collectionIds.length === 0)
      .map((item) => ({
        id: item.recipe.id,
        name: item.version.title,
        type: 'recipe' as const,
        item,
      }))
    return [...sortByOrder(cols), ...sortByOrder(recipes)]
  }
  // ── 分类模式：分类节点在前 + recipe 在后 ──
  const cats: MixedItem[] = childClassifications.value.map((c) => ({
    id: c.id,
    name: c.name,
    type: 'classification' as const,
    classification: c,
  }))
  const recipes: MixedItem[] = displayRecipes.value.map((item) => ({
    id: item.recipe.id,
    name: item.version.title,
    type: 'recipe' as const,
    item,
  }))
  return [...sortByOrder(cats), ...sortByOrder(recipes)]
})

/** 返回上级目录：分类模式下找父分类，收藏夹模式下回收藏夹根级。 */
function goUp() {
  if (props.listMode === 'classification' && props.currentClassificationId) {
    const current = props.classifications.find((c) => c.id === props.currentClassificationId)
    emit('navigate', current?.parentId ?? null)
  } else if (props.listMode === 'collection' && props.currentCollectionId) {
    emit('backFromCollection')
  }
}

// ── 搜索框 ───────────────────────────────────────────────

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

  if (item.type === 'classification') {
    await renameClassification(props.repo, id, newName)
    emit('classificationsChanged')
  } else if (item.type === 'collection') {
    await renameCollection(props.repo, id, newName)
    emit('collectionsChanged')
  } else {
    emit('renameRecipe', id, newName)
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
    const msg = `删除 '${item.name}' 将同时删除其下 ${subClassifications} 个子分类和 ${recipes} 道菜谱（含制作记录），全部进入回收站可恢复。`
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
    await createSubClassification(props.repo, name, props.currentClassificationId)
    emit('classificationsChanged')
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
    await createCollection(props.repo, name)
    emit('collectionsChanged')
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
  await renameCollection(props.repo, currentCollection.value.id, newName)
  emit('collectionsChanged')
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
  if (selectedTag.value) return '该标签下没有菜谱。'
  if (props.listMode === 'collection') {
    if (props.currentCollectionId) return '这个收藏夹还没有菜谱。'
    return '还没有收藏夹，点「新建收藏夹」开始整理。'
  }
  return props.currentClassificationId === null
    ? '还没有菜谱，点「新建菜谱」开始记录。'
    : '该分类下还没有内容。'
})

// ── 标签筛选 ─────────────────────────────────────────────

function toggleTag(tag: string) {
  selectedTag.value = selectedTag.value === tag ? null : tag
}

/** 切换分类时清除标签筛选 + 关闭⋯菜单。 */
function enterClassification(id: string) {
  selectedTag.value = null
  closeItemMenu()
  emit('enterClassification', id)
}

function navigateTo(id: string | null) {
  selectedTag.value = null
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
      <button
        class="sort-toggle"
        :title="sortOrder === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
        @click="emit('updateSortOrder', sortOrder === 'asc' ? 'desc' : 'asc')"
      >
        {{ sortOrder === 'asc' ? 'A→Z' : 'Z→A' }}
      </button>
    </div>

    <!-- 新建按钮行 -->
    <div class="create-bar">
      <button class="btn-create" @click="emit('createRecipe', listMode === 'classification' ? currentClassificationId : null)">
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
    </div>

    <!-- 面包屑 / 收藏夹头部（tab 切换时淡出淡入） -->
    <Transition name="header-slide">
      <div v-if="listMode === 'classification'" key="breadcrumb" class="breadcrumb-bar">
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
      <div v-else-if="listMode === 'collection' && currentCollection" key="collection-header" class="collection-header">
        <button class="btn-back" @click="emit('backFromCollection')">← 返回</button>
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
          <h2 v-else>⭐ {{ currentCollection.name }}</h2>
        </div>
        <div class="header-menu-wrapper" @click.stop>
          <button class="btn-menu" @click="toggleCollectionHeaderMenu">⋯</button>
          <div v-if="showCollectionHeaderMenu" class="menu-dropdown">
            <button class="menu-item" @click="startCollectionHeaderRename">重命名</button>
            <button class="menu-item menu-danger" @click="handleDeleteCurrentCollection">删除收藏夹</button>
          </div>
        </div>
      </div>
    </Transition>

    <!-- 内容区域（tab 切换时从下滑上来覆盖面包屑） -->
    <Transition name="content-rise">
    <div :key="listMode + (currentCollectionId ?? '')" class="content-area">
    <!-- 上级目录按钮（非根目录时显示，紧贴列表上方） -->
    <button
      v-if="(listMode === 'classification' && currentClassificationId !== null) || (listMode === 'collection' && currentCollectionId)"
      class="btn-up"
      @click="goUp"
    >
      ← 返回上级
    </button>

    <!-- 标签筛选（仅分类模式）-->
    <div v-if="listMode === 'classification' && subtreeTags.length > 0" class="filter-bar">
      <button
        v-for="tag in subtreeTags"
        :key="tag"
        class="filter-chip"
        :class="{ active: selectedTag === tag }"
        @click="toggleTag(tag)"
      >
        {{ tag }}
      </button>
    </div>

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
        :class="entry.type === 'recipe' ? 'recipe-item' : 'classification-item'"
        @click="entry.type === 'classification' ? enterClassification(entry.id) : entry.type === 'collection' ? emit('enterCollection', entry.id) : emit('select', entry.id)"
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
          <span v-else-if="entry.type === 'collection'" class="classification-name">{{ entry.name }}</span>
          <span v-else class="recipe-title">{{ entry.name }}</span>
          <span v-if="entry.type === 'recipe' && entry.item && entry.item.version.tags.length > 0" class="recipe-tags">
            {{ entry.item.version.tags.join(' · ') }}
          </span>
        </template>

        <!-- 项级⋯菜单 -->
        <div v-if="renamingItemId !== entry.id" class="item-menu-wrapper" @click.stop>
          <button class="btn-item-menu" @click="toggleItemMenu(entry.id)">⋯</button>
          <div v-if="openMenuId === entry.id" class="item-menu-dropdown">
            <button class="menu-item" @click="startRename(entry)">重命名</button>
            <button class="menu-item menu-danger" @click="handleDelete(entry)">删除</button>
          </div>
        </div>
      </li>
    </ul>
    </div>
    </Transition>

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
  font-size: 15px;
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

.sort-toggle {
  padding: 10px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
}

.sort-toggle:hover {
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
  background: none;
  border: none;
  font-size: 15px;
  cursor: pointer;
  color: var(--text-secondary);
  padding: 6px 12px;
  border-radius: var(--radius-full);
  font-family: inherit;
}

.btn-back:hover {
  background: var(--bg-elevated);
  color: var(--text-primary);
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
  border: none;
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

/* 标签筛选 */
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.filter-chip {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  padding: 4px 14px;
  font-size: 13px;
  color: var(--text-secondary);
  cursor: pointer;
  font-family: inherit;
}

.filter-chip:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.filter-chip.active {
  background: var(--accent-primary);
  color: var(--bg-base);
  border-color: var(--accent-primary);
  font-weight: 600;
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
  padding: 14px 16px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: var(--radius-md);
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  animation: itemEnter var(--dur-normal) var(--ease-out) both;
  transition: background var(--dur-fast) var(--ease-out),
              transform var(--dur-fast) var(--ease-out),
              box-shadow var(--dur-fast) var(--ease-out);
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

.recipe-tags {
  font-size: 12px;
  color: var(--text-muted);
}

/* Tab 切换：面包屑/收藏夹头部淡出 */
.header-slide-leave-active {
  transition: all 200ms var(--ease-in-out);
  overflow: hidden;
}
.header-slide-leave-to {
  opacity: 0;
  transform: translateY(-8px);
  max-height: 0;
}
.header-slide-enter-active {
  transition: all 280ms var(--ease-out);
  overflow: hidden;
}
.header-slide-enter-from {
  opacity: 0;
  transform: translateY(-8px);
}

/* Tab 切换：内容区域从下方滑上来覆盖面包屑 */
.content-rise-enter-active {
  transition: all 320ms var(--ease-out);
}
.content-rise-enter-from {
  opacity: 0;
  transform: translateY(20px);
}
.content-rise-leave-active {
  transition: all 150ms var(--ease-in-out);
}
.content-rise-leave-to {
  opacity: 0;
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
  .header-slide-enter-active,
  .header-slide-leave-active,
  .content-rise-enter-active,
  .content-rise-leave-active {
    transition-duration: 100ms !important;
    transform: none !important;
  }
}
</style>
