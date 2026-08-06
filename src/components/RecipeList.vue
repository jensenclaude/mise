<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import type { Recipe, RecipeVersion, Classification } from '../db'
import type { Repository } from '../domain/repository'
import { compareTitles, type SortOrder } from '../domain/search-service'
import {
  countSubtree,
  createSubClassification,
  renameClassification,
} from '../domain/classification-service'
import { trashClassification } from '../domain/trash-service'

export interface RecipeListItem {
  recipe: Recipe
  version: RecipeVersion
}

const props = defineProps<{
  items: RecipeListItem[]
  classifications: Classification[]
  currentClassificationId: string | null
  repo: Repository
  searchQuery: string
  sortOrder: SortOrder
}>()

const emit = defineEmits<{
  select: [recipeId: string]
  createRecipe: [defaultClassificationId: string | null]
  enterClassification: [classificationId: string]
  navigate: [classificationId: string | null]
  updateSearchQuery: [value: string]
  updateSortOrder: [value: SortOrder]
  classificationsChanged: []
}>()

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

// ── 排序：分类节点与菜谱统一 A→Z 交错排序 ──────────────

/** 混合列表项——分类节点或菜谱项，统一按名字排序。 */
type MixedItem =
  | { type: 'classification'; classification: Classification }
  | { type: 'recipe'; item: RecipeListItem }

const mixedList = computed<MixedItem[]>(() => {
  const cats: MixedItem[] = childClassifications.value.map((c) => ({
    type: 'classification' as const,
    classification: c,
  }))
  const recipes: MixedItem[] = displayRecipes.value.map((item) => ({
    type: 'recipe' as const,
    item,
  }))
  // 统一按名字 A→Z 排序（分类用 name，菜谱用 title）
  return [...cats, ...recipes].sort((a, b) => {
    const nameA = a.type === 'classification' ? a.classification.name : a.item.version.title
    const nameB = b.type === 'classification' ? b.classification.name : b.item.version.title
    return compareTitles(nameA, nameB, props.sortOrder)
  })
})

// ── 搜索框 ───────────────────────────────────────────────

function onSearchInput(e: Event) {
  emit('updateSearchQuery', (e.target as HTMLInputElement).value)
}

// ── ⋯ 菜单 ───────────────────────────────────────────────

const showMenu = ref(false)

function toggleMenu() {
  showMenu.value = !showMenu.value
}

function closeMenu() {
  showMenu.value = false
}

// ── 重命名（内联编辑面包屑分类名）────────────────────────

const isRenaming = ref(false)
const renameValue = ref('')
const renameInputEl = ref<HTMLInputElement | null>(null)

function startRename() {
  closeMenu()
  if (!props.currentClassificationId) return
  const cat = props.classifications.find((c) => c.id === props.currentClassificationId)
  if (!cat) return
  isRenaming.value = true
  renameValue.value = cat.name
  nextTick(() => {
    renameInputEl.value?.focus()
    renameInputEl.value?.select()
  })
}

async function confirmRename() {
  if (!isRenaming.value) return
  const newName = renameValue.value.trim()
  isRenaming.value = false
  renameValue.value = ''
  if (!props.currentClassificationId) return
  const cat = props.classifications.find((c) => c.id === props.currentClassificationId)
  if (!cat) return
  // 空输入或未改名 → 还原，不提交
  if (newName && newName !== cat.name) {
    await renameClassification(props.repo, cat.id, newName)
    emit('classificationsChanged')
  }
}

function cancelRename() {
  isRenaming.value = false
  renameValue.value = ''
}

/** Enter 确认重命名——排除 IME 组词时的 Enter。 */
function onRenameKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  confirmRename()
}

async function handleDelete() {
  closeMenu()
  if (!props.currentClassificationId) return
  const cat = props.classifications.find((c) => c.id === props.currentClassificationId)
  if (!cat) return
  const { subClassifications, recipes } = await countSubtree(props.repo, cat.id)
  const msg = `删除'${cat.name}'将同时删除其下 ${subClassifications} 个子分类和 ${recipes} 道菜谱（含制作记录），全部进入回收站可恢复。`
  if (window.confirm(msg)) {
    await trashClassification(props.repo, cat.id)
    emit('classificationsChanged')
    emit('navigate', null)
  }
}

// ── 新建子分类（内联输入）────────────────────────────────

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

// ── 标签筛选 ─────────────────────────────────────────────

function toggleTag(tag: string) {
  selectedTag.value = selectedTag.value === tag ? null : tag
}

/** 切换分类时清除标签筛选 + 关闭⋯菜单。 */
function enterClassification(id: string) {
  selectedTag.value = null
  closeMenu()
  emit('enterClassification', id)
}

function navigateTo(id: string | null) {
  selectedTag.value = null
  closeMenu()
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
      />
      <button
        class="sort-toggle"
        :title="sortOrder === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
        @click="emit('updateSortOrder', sortOrder === 'asc' ? 'desc' : 'asc')"
      >
        {{ sortOrder === 'asc' ? 'A→Z' : 'Z→A' }}
      </button>
    </div>

    <!-- 面包屑 + ⋯ 菜单 -->
    <div class="breadcrumb-bar">
      <nav class="breadcrumb">
        <span class="crumb crumb-root" @click="navigateTo(null)">/</span>
        <!-- 非最后一段（根 crumb 已是 /，第一段前不再加分隔符） -->
        <template v-for="(c, i) in breadcrumb.slice(0, -1)" :key="c.id">
          <span class="crumb" @click="navigateTo(c.id)">{{ c.name }}</span>
          <span class="crumb-sep">/</span>
        </template>
        <!-- 最后一段：重命名时显示输入框，否则显示 span -->
        <template v-if="breadcrumb.length > 0">
          <input
            v-if="isRenaming"
            ref="renameInputEl"
            v-model="renameValue"
            type="text"
            class="rename-input"
            @keydown.enter="onRenameKeydown"
            @keydown.esc="cancelRename"
            @blur="confirmRename"
          />
          <span v-else class="crumb" @click="navigateTo(breadcrumb[breadcrumb.length - 1].id)">
            {{ breadcrumb[breadcrumb.length - 1].name }}
          </span>
        </template>
      </nav>
      <div v-if="currentClassificationId" class="menu-wrapper">
        <button class="btn-menu" :class="{ active: showMenu }" @click="toggleMenu">⋯</button>
        <div v-if="showMenu" class="menu-dropdown">
          <button class="menu-item" @click="startRename">重命名</button>
          <button class="menu-item menu-danger" @click="handleDelete">删除分类</button>
        </div>
      </div>
    </div>

    <!-- 新建按钮行 -->
    <div class="create-bar">
      <button class="btn-create" @click="emit('createRecipe', currentClassificationId)">
        + 新建菜谱
      </button>
      <button class="btn-create-sub" @click="startCreateClassification">
        + 新建子分类
      </button>
    </div>

    <!-- 标签筛选 -->
    <div v-if="subtreeTags.length > 0" class="filter-bar">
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

    <!-- 内联新建子分类输入项（列表顶部，空列表时也能显示） -->
    <div v-if="isCreatingClassification" class="new-classification-item">
      <span class="folder-icon">📁</span>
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

    <!-- 混合列表 -->
    <p
      v-if="mixedList.length === 0"
      class="empty-state"
    >
      {{ selectedTag
        ? '该标签下没有菜谱。'
        : currentClassificationId === null
          ? '还没有菜谱，点「新建菜谱」开始记录。'
          : '该分类下还没有内容。' }}
    </p>

    <ul v-else class="mixed-list">
      <!-- 统一 A→Z 排序的混合列表：分类节点与菜谱交错 -->
      <li
        v-for="entry in mixedList"
        :key="entry.type === 'classification' ? entry.classification.id : entry.item.recipe.id"
        :class="entry.type === 'classification' ? 'classification-item' : 'recipe-item'"
        @click="entry.type === 'classification' ? enterClassification(entry.classification.id) : emit('select', entry.item.recipe.id)"
      >
        <template v-if="entry.type === 'classification'">
          <span class="folder-icon">📁</span>
          <span class="classification-name">{{ entry.classification.name }}</span>
        </template>
        <template v-else>
          <span class="recipe-title">{{ entry.item.version.title }}</span>
          <span v-if="entry.item.version.tags.length > 0" class="recipe-tags">
            {{ entry.item.version.tags.join(' · ') }}
          </span>
        </template>
      </li>
    </ul>

  </div>
</template>

<style scoped>
.recipe-list-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
}

.list-header {
  margin-bottom: 20px;
}

.list-header h1 {
  font-size: 28px;
  margin: 0 0 4px;
}

.tagline {
  color: #888;
  margin: 0;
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
  border: 1px solid #ddd;
  border-radius: 8px;
  font-size: 15px;
  font-family: inherit;
  box-sizing: border-box;
}

.search-input:focus {
  outline: none;
  border-color: #1976d2;
}

.sort-toggle {
  padding: 10px 14px;
  border: 1px solid #ddd;
  border-radius: 8px;
  background: #fff;
  font-size: 14px;
  color: #555;
  cursor: pointer;
  white-space: nowrap;
}

.sort-toggle:hover {
  border-color: #1976d2;
  color: #1976d2;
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
  color: #1976d2;
  cursor: pointer;
}

.crumb:hover {
  text-decoration: underline;
}

.crumb-sep {
  color: #bbb;
}

.menu-wrapper {
  position: relative;
}

.btn-menu {
  background: none;
  border: 1px solid #ddd;
  border-radius: 4px;
  padding: 2px 10px;
  font-size: 18px;
  color: #666;
  cursor: pointer;
  line-height: 1;
}

.btn-menu.active {
  background: #f0f0f0;
}

.menu-dropdown {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  background: #fff;
  border: 1px solid #ddd;
  border-radius: 6px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  z-index: 20;
  min-width: 120px;
  overflow: hidden;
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
}

.menu-item:hover {
  background: #f5f5f5;
}

.menu-danger {
  color: #d32f2f;
}

/* 新建按钮行 */
.create-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

.btn-create {
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 8px 20px;
  font-size: 15px;
  cursor: pointer;
}

.btn-create-sub {
  background: #fff;
  color: #1976d2;
  border: 1px solid #1976d2;
  border-radius: 6px;
  padding: 8px 16px;
  font-size: 15px;
  cursor: pointer;
}

.btn-create-sub:hover {
  background: #e3f2fd;
}

/* 标签筛选 */
.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.filter-chip {
  background: #f5f5f5;
  border: 1px solid #e0e0e0;
  border-radius: 16px;
  padding: 4px 14px;
  font-size: 13px;
  color: #555;
  cursor: pointer;
}

.filter-chip.active {
  background: #1976d2;
  color: #fff;
  border-color: #1976d2;
}

/* 空状态 */
.empty-state {
  color: #aaa;
  font-size: 15px;
  text-align: center;
  padding: 40px 0;
}

/* 混合列表 */
.mixed-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.classification-item {
  padding: 14px 0;
  border-bottom: 1px solid #eee;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
}

.classification-item:hover {
  background: #fafafa;
}

.classification-item:hover .classification-name {
  color: #1976d2;
}

.folder-icon {
  font-size: 18px;
}

.new-classification-item {
  padding: 14px 0;
  border-bottom: 1px solid #eee;
  display: flex;
  align-items: center;
  gap: 8px;
  background: #f0f7ff;
}

.new-classification-input {
  flex: 1;
  border: 1px solid #1976d2;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 16px;
  font-family: inherit;
  outline: none;
}

.rename-input {
  border: 1px solid #1976d2;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 14px;
  font-family: inherit;
  outline: none;
  width: 120px;
}

.classification-name {
  font-size: 16px;
  font-weight: 500;
}

.list-divider {
  border-bottom: 2px solid #f0f0f0;
  margin: 0;
  padding: 0;
  height: 0;
  list-style: none;
}

.recipe-item {
  padding: 14px 0;
  border-bottom: 1px solid #eee;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.recipe-item:hover {
  background: #fafafa;
}

.recipe-item:hover .recipe-title {
  color: #1976d2;
}

.recipe-title {
  font-size: 16px;
  font-weight: 500;
}

.recipe-tags {
  font-size: 12px;
  color: #999;
}
</style>
