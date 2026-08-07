<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { seedDefaults, type Recipe, type RecipeVersion, type Classification, type Collection, type CookingAttempt } from './db'
import { DexieRepository } from './domain/dexie-repository'
import { createRecipe, updateRecipe, renameRecipe, createVersion, type RecipeFormData, type DraftImage } from './domain/recipe-service'
import { recordAttempt, updateAttemptNarrative, listAttempts, deleteAttempt } from './domain/cooking-attempt-service'
import {
  listTrash,
  listTrashClassifications,
  restoreRecipe,
  restoreClassification,
  permanentlyDeleteRecipe,
  permanentlyDeleteClassification,
} from './domain/trash-service'
import { createBackup, serializeBackup, parseBackup, restoreBackup } from './domain/backup-service'
import { exportRecipe, parseRecipeFile, importRecipe, recipeFileName } from './domain/recipe-export-service'
import { clearImageCache } from './image-cache'
import type { TrashItem } from './domain/repository'
import type { SortOrder } from './domain/search-service'
import RecipeList, { type RecipeListItem } from './components/RecipeList.vue'
import RecipeForm from './components/RecipeForm.vue'
import RecipeDetail from './components/RecipeDetail.vue'
import TrashBin from './components/TrashBin.vue'
import SearchView from './components/SearchView.vue'
import ImagePreview from './components/ImagePreview.vue'

const repo = new DexieRepository()

// ── 图片预览 ─────────────────────────────────────────────

const imagePreview = ref<InstanceType<typeof ImagePreview> | null>(null)

function openImagePreview(url: string) {
  imagePreview.value?.open(url)
}

// ── 视图状态 ─────────────────────────────────────────────

type View = 'list' | 'search' | 'create' | 'detail' | 'edit' | 'trash'
const view = ref<View>('list')
const selectedRecipeId = ref<string | null>(null)
const previousView = ref<'list' | 'search'>('list') // 进详情前的视图，返回时恢复
const currentClassificationId = ref<string | null>(null)
const currentCollectionId = ref<string | null>(null)
const listMode = ref<'classification' | 'collection'>('classification')
const searchQuery = ref('')
const sortOrder = ref<SortOrder>('asc')
const createDefaultClassificationId = ref<string | null>(null)

// ── 数据 ─────────────────────────────────────────────────

const recipes = ref<Recipe[]>([])
const versions = ref<Map<string, RecipeVersion>>(new Map())
const classifications = ref<Classification[]>([])
const collections = ref<Collection[]>([])
const existingTags = ref<string[]>([])
const attempts = ref<CookingAttempt[]>([])
const ready = ref(false)

// ── 回收站数据 ───────────────────────────────────────────

const trashItems = ref<TrashItem[]>([])
const trashClassifications = ref<Classification[]>([])

// ── 当前选中的菜谱与版本 ─────────────────────────────────

const selectedRecipe = computed(() =>
  recipes.value.find((r) => r.id === selectedRecipeId.value) ?? null,
)

const selectedVersion = computed(() => {
  if (!selectedRecipe.value) return null
  return versions.value.get(selectedRecipe.value.currentVersionId) ?? null
})

/** 当前选中菜谱的全部版本（用于详情页版本弹层）。 */
const selectedVersions = computed<RecipeVersion[]>(() => {
  if (!selectedRecipe.value) return []
  return [...versions.value.values()].filter(
    (v) => v.recipeId === selectedRecipe.value!.id,
  )
})

const selectedClassification = computed(() => {
  if (!selectedRecipe.value?.classificationId) return null
  return classifications.value.find((c) => c.id === selectedRecipe.value!.classificationId) ?? null
})

const selectedAttempts = computed(() => {
  if (!selectedRecipe.value) return []
  return attempts.value.filter((a) => a.recipeId === selectedRecipe.value!.id)
})

// ── 列表数据（recipe + currentVersion 配对）──────────────

const listItems = computed<RecipeListItem[]>(() => {
  return recipes.value
    .map((recipe) => {
      const version = versions.value.get(recipe.currentVersionId)
      return version ? { recipe, version } : null
    })
    .filter((item): item is RecipeListItem => item !== null)
})

// ── 编辑模式初始数据 ─────────────────────────────────────

const editInitialData = computed<RecipeFormData | null>(() => {
  if (!selectedVersion.value) return null
  const v = selectedVersion.value
  return {
    title: v.title,
    description: v.description,
    ingredients: v.ingredients.map((ing) => ({ ...ing })),
    steps: v.steps.map((s) => ({ ...s, imageRefs: [...s.imageRefs] })),
    classificationId: selectedRecipe.value?.classificationId ?? null,
    tags: [...v.tags],
    cookingTime: v.cookingTime,
    difficulty: v.difficulty,
    note: v.note,
    coverImages: v.coverImageRefs.map((ref) => ({
      id: ref.assetId,
      existing: ref,
      previewUrl: '',
    })) as DraftImage[],
    stepImages: v.steps.map((s) =>
      s.imageRefs.map((ref) => ({
        id: ref.assetId,
        existing: ref,
        previewUrl: '',
      })) as DraftImage[],
    ),
  }
})

// ── 数据加载 ─────────────────────────────────────────────

async function loadData() {
  const [allRecipes, allClassifications, allTags, allCollections] = await Promise.all([
    repo.getRecipes(),
    repo.getClassifications(),
    repo.getAllTags(),
    repo.getCollections(),
  ])
  recipes.value = allRecipes

  // 取每个菜谱的全部版本（不只是当前版本——版本弹层需要展示全部版本）
  const versionMap = new Map<string, RecipeVersion>()
  for (const r of allRecipes) {
    const allVersions = await repo.getVersionsByRecipe(r.id)
    for (const v of allVersions) {
      versionMap.set(v.id, v)
    }
  }
  versions.value = versionMap

  classifications.value = allClassifications
  collections.value = allCollections
  existingTags.value = allTags
}

async function refreshSelectedVersion() {
  if (!selectedRecipe.value) return
  // 重新加载该菜谱的全部版本
  const allVersions = await repo.getVersionsByRecipe(selectedRecipe.value.id)
  const newMap = new Map(versions.value)
  // 移除该菜谱旧版本数据
  for (const [vid, v] of newMap) {
    if (v.recipeId === selectedRecipe.value.id) {
      newMap.delete(vid)
    }
  }
  // 写入最新版本数据
  for (const v of allVersions) {
    newMap.set(v.id, v)
  }
  versions.value = newMap
  // 同时刷新 recipe（currentVersionId 可能已变）
  const gotRecipe = await repo.getRecipe(selectedRecipe.value.id)
  if (gotRecipe) {
    recipes.value = recipes.value.map((r) => (r.id === gotRecipe.id ? gotRecipe : r))
  }
}

async function loadAttempts(recipeId: string) {
  attempts.value = await listAttempts(repo, recipeId)
}

onMounted(async () => {
  await seedDefaults()
  await loadData()
  ready.value = true
})

// ── 导航 ─────────────────────────────────────────────────

/** 返回进详情前的视图（list 或 search）。保留当前分类/收藏夹位置。 */
function showList() {
  selectedRecipeId.value = null
  view.value = previousView.value
}

function showCreate(defaultClassificationId: string | null = null) {
  createDefaultClassificationId.value = defaultClassificationId
  view.value = 'create'
}

/** 进入分类（点分类节点）或跳转（面包屑），null=根目录。 */
function navigateToClassification(classificationId: string | null) {
  currentClassificationId.value = classificationId
}

/** 进入收藏夹详情（收藏夹模式下点收藏夹节点）。 */
function enterCollectionDetail(collectionId: string) {
  currentCollectionId.value = collectionId
}

/** 返回收藏夹根级。 */
function backToCollectionList() {
  currentCollectionId.value = null
}

/** 切换底部 tab。 */
function switchTab(mode: 'classification' | 'collection') {
  listMode.value = mode
  currentCollectionId.value = null
}

function updateSearchQuery(value: string) {
  searchQuery.value = value
}

function updateSortOrder(value: SortOrder) {
  sortOrder.value = value
}

function clearSearch() {
  searchQuery.value = ''
  previousView.value = 'list'
  view.value = 'list'
}

/** 点击搜索框时进入搜索视图——不等输入第一个字符，避免 IME 被截断。 */
function enterSearch() {
  if (view.value === 'list') {
    previousView.value = 'search'
    view.value = 'search'
  }
}

async function showDetail(recipeId: string) {
  if (view.value === 'list' || view.value === 'search') {
    previousView.value = view.value
  }
  selectedRecipeId.value = recipeId
  view.value = 'detail'
  await loadAttempts(recipeId)
}

/** 取消编辑，回详情页——丢弃草稿，恢复原数据。
 *  如果是"创建新版本后进编辑"的取消，删除新版本、恢复旧 currentVersion 指针。 */
async function showDetailFromEdit() {
  if (versionCreatedFromEdit.value && selectedRecipeId.value) {
    // 回滚：删除新版本，恢复旧 currentVersion
    const recipe = await repo.getRecipe(selectedRecipeId.value)
    if (recipe) {
      const newVersionId = recipe.currentVersionId
      await repo.putRecipe({ ...recipe, currentVersionId: versionCreatedFromEdit.value })
      await repo.deleteVersion(newVersionId)
      clearImageCache()
    }
    versionCreatedFromEdit.value = null
  }
  if (selectedRecipeId.value) {
    await refreshSelectedVersion()
    view.value = 'detail'
  } else {
    view.value = 'list'
  }
}

function showEdit() {
  if (selectedRecipeId.value) {
    view.value = 'edit'
  }
}

// ── 创建菜谱 ─────────────────────────────────────────────

async function handleCreate(data: RecipeFormData) {
  const { recipe } = await createRecipe(repo, data)
  // 刷新数据
  await loadData()
  selectedRecipeId.value = recipe.id
  view.value = 'detail'
  await loadAttempts(recipe.id)
}

// ── 编辑手动保存 ─────────────────────────────────────────

async function handleEditSubmit(data: RecipeFormData) {
  if (!selectedRecipeId.value) return
  await updateRecipe(repo, selectedRecipeId.value, data)
  clearImageCache() // 旧 asset 可能被物理删除，清悬空 objectURL
  versionCreatedFromEdit.value = null // 保存成功，不需要回滚
  // 刷新当前选中菜谱的版本数据
  await refreshSelectedVersion()
  // 刷新标签列表（可能新增了标签）
  existingTags.value = await repo.getAllTags()
  // 保存后返回详情页（不回主列表）
  view.value = 'detail'
}

// ── 删除菜谱（软删）─────────────────────────────────────

async function handleDelete(recipeId: string) {
  await repo.softDeleteRecipe(recipeId)
  await loadData()
  showList()
}

// ── 重命名菜谱（列表项内联重命名）─────────────────────────

async function handleRenameRecipe(recipeId: string, newTitle: string) {
  await renameRecipe(repo, recipeId, newTitle)
  await loadData()
}

// ── 版本管理 ─────────────────────────────────────────────

/** 切换版本——更新 recipe.currentVersionId + 刷新详情页。 */
async function handleSwitchVersion(recipeId: string, versionId: string) {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) return
  await repo.putRecipe({ ...recipe, currentVersionId: versionId })
  await refreshSelectedVersion()
}

/** 创建新版本前的 currentVersionId——取消编辑时回滚用。 */
const versionCreatedFromEdit = ref<string | null>(null)

/** 创建新版本——从当前版本复制 + 进编辑页。取消编辑时删除新版本、恢复旧指针。 */
async function handleCreateVersion(recipeId: string) {
  const recipe = await repo.getRecipe(recipeId)
  if (!recipe) return
  versionCreatedFromEdit.value = recipe.currentVersionId // 记住旧的
  await createVersion(repo, recipeId)
  await refreshSelectedVersion()
  view.value = 'edit'
}

/** 删除非当前版本——确认 + repo.deleteVersion + 刷新。 */
async function handleDeleteVersion(versionId: string) {
  await repo.deleteVersion(versionId)
  clearImageCache()
  await refreshSelectedVersion()
}

// ── 回收站 ───────────────────────────────────────────────

async function loadTrash() {
  trashItems.value = await listTrash(repo)
  trashClassifications.value = await listTrashClassifications(repo)
}

function showTrash() {
  view.value = 'trash'
  loadTrash()
}

async function handleRestoreRecipe(recipeId: string) {
  await restoreRecipe(repo, recipeId)
  await loadTrash()
  await loadData()
}

async function handlePermanentlyDeleteRecipe(recipeId: string) {
  await permanentlyDeleteRecipe(repo, recipeId)
  clearImageCache() // 彻底删除连 asset 一起物理删，清缓存
  await loadTrash()
}

async function handleRestoreClassification(classificationId: string) {
  await restoreClassification(repo, classificationId)
  await loadTrash()
  await loadData()
}

async function handlePermanentlyDeleteClassification(classificationId: string) {
  await permanentlyDeleteClassification(repo, classificationId)
  clearImageCache() // 级联彻底删除连 asset 一起物理删
  await loadTrash()
}

// ── 记一次制作 ─────────────────────────────────────────────

async function handleRecordAttempt(date: string, narrative: string | null, images: DraftImage[]) {
  if (!selectedRecipeId.value) return
  await recordAttempt(repo, selectedRecipeId.value, { date, narrative, images })
  await loadAttempts(selectedRecipeId.value)
}

// ── 后补/修改制作记录叙述 ───────────────────────────────

async function handleUpdateAttemptNarrative(attemptId: string, narrative: string | null, images?: DraftImage[]) {
  await updateAttemptNarrative(repo, attemptId, narrative, images)
  if (selectedRecipeId.value) {
    await loadAttempts(selectedRecipeId.value)
  }
}

// ── 删除制作记录 ─────────────────────────────────────────

async function handleDeleteAttempt(attemptId: string) {
  await deleteAttempt(repo, attemptId)
  clearImageCache()
  if (selectedRecipeId.value) {
    await loadAttempts(selectedRecipeId.value)
  }
}

// ── 备份与恢复 ───────────────────────────────────────────

const importInput = ref<HTMLInputElement | null>(null)

async function handleExport() {
  const backup = await createBackup(repo)
  const json = serializeBackup(backup)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const date = new Date().toISOString().slice(0, 10)
  a.download = `mise-backup-${date}.json`
  a.click()
  URL.revokeObjectURL(url)
}

function triggerImport() {
  importInput.value?.click()
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  try {
    const text = await file.text()
    const backup = parseBackup(text)

    if (!confirm('导入将覆盖当前全部数据，且不可撤销。确定继续？')) {
      input.value = ''
      return
    }

    await restoreBackup(repo, backup)
    await loadData()
    currentClassificationId.value = null
    currentCollectionId.value = null
    searchQuery.value = ''
    showList()
  } catch (e) {
    alert(`导入失败：${e instanceof Error ? e.message : '未知错误'}`)
  } finally {
    input.value = ''
  }
}

// ── 单菜导出与导入 ───────────────────────────────────────

const recipeImportInput = ref<HTMLInputElement | null>(null)

/** 导出当前详情页菜谱为 .recipe.json 文件并触发浏览器下载。 */
async function handleExportRecipe(recipeId: string) {
  const exportData = await exportRecipe(repo, recipeId)
  // exportData 来自 repo（非响应式），直接序列化即可——不走 Vue Proxy
  const json = JSON.stringify(exportData, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  const currentVersion = exportData.versions.find(
    (v) => v.id === exportData.recipe.currentVersionId,
  )
  a.download = recipeFileName(currentVersion?.title ?? 'recipe')
  a.click()
  URL.revokeObjectURL(url)
}

function triggerRecipeImport() {
  recipeImportInput.value?.click()
}

/** 导入单个 .recipe.json——解析、确认、写库、刷新。 */
async function handleImportRecipeFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  try {
    const text = await file.text()
    const recipeFile = parseRecipeFile(text)
    const currentVersion = recipeFile.versions.find(
      (v) => v.id === recipeFile.recipe.currentVersionId,
    )
    const title = currentVersion?.title ?? '未命名'

    if (!confirm(`导入这道菜谱「${title}」？`)) {
      input.value = ''
      return
    }

    await importRecipe(repo, recipeFile)
    await loadData()
    // 导入后菜谱出现在根目录（未分类）——切回根目录让它可见
    currentClassificationId.value = null
    alert(`已导入菜谱「${title}」`)
  } catch (e) {
    alert(`导入失败：${e instanceof Error ? e.message : '未知错误'}`)
  } finally {
    input.value = ''
  }
}
</script>

<template>
  <main>
    <p v-if="!ready">加载中…</p>

    <!-- 列表视图（分类目录 / 收藏夹）-->
    <div v-else-if="view === 'list'" class="list-wrapper">
      <RecipeList
        :items="listItems"
        :classifications="classifications"
        :collections="collections"
        :current-classification-id="currentClassificationId"
        :current-collection-id="currentCollectionId"
        :list-mode="listMode"
        :repo="repo"
        :search-query="searchQuery"
        :sort-order="sortOrder"
        @select="showDetail"
        @create-recipe="showCreate"
        @enter-classification="navigateToClassification"
        @enter-collection="enterCollectionDetail"
        @navigate="navigateToClassification"
        @update-search-query="updateSearchQuery"
        @update-sort-order="updateSortOrder"
        @enter-search="enterSearch"
        @classifications-changed="loadData"
        @collections-changed="loadData"
        @rename-recipe="handleRenameRecipe"
        @delete-recipe="handleDelete"
        @back-from-collection="backToCollectionList"
      />
      <button class="btn-trash-nav" @click="showTrash">回收站</button>
      <div class="backup-bar">
        <button class="btn-backup" @click="handleExport">导出备份</button>
        <button class="btn-backup" @click="triggerImport">导入恢复</button>
        <button class="btn-backup" @click="triggerRecipeImport">导入菜谱</button>
        <input
          ref="importInput"
          type="file"
          accept="application/json,.json"
          class="import-input"
          @change="handleImportFile"
        />
        <input
          ref="recipeImportInput"
          type="file"
          accept="application/json,.json,.recipe.json"
          class="import-input"
          @change="handleImportRecipeFile"
        />
      </div>
      <!-- 底部 tab 栏 -->
      <nav class="tab-bar">
        <button
          class="tab"
          :class="{ active: listMode === 'classification' }"
          @click="switchTab('classification')"
        >
          分类
        </button>
        <button
          class="tab"
          :class="{ active: listMode === 'collection' }"
          @click="switchTab('collection')"
        >
          收藏夹
        </button>
      </nav>
    </div>

    <!-- 搜索视图 -->
    <SearchView
      v-else-if="view === 'search'"
      :items="listItems"
      :collections="collections"
      :search-query="searchQuery"
      :sort-order="sortOrder"
      @select="showDetail"
      @update-search-query="updateSearchQuery"
      @update-sort-order="updateSortOrder"
      @back="clearSearch"
    />

    <!-- 新建视图 -->
    <RecipeForm
      v-else-if="view === 'create'"
      mode="create"
      :repo="repo"
      :classifications="classifications"
      :existing-tags="existingTags"
      :default-classification-id="createDefaultClassificationId"
      @submit="handleCreate"
      @back="showList"
      @preview-image="openImagePreview"
    />

    <!-- 详情视图 -->
    <RecipeDetail
      v-else-if="view === 'detail' && selectedRecipe && selectedVersion"
      :repo="repo"
      :recipe="selectedRecipe"
      :version="selectedVersion"
      :versions="selectedVersions"
      :classification="selectedClassification"
      :collections="collections"
      :attempts="selectedAttempts"
      @edit="showEdit"
      @delete="handleDelete"
      @export-recipe="handleExportRecipe"
      @back="showList"
      @record-attempt="handleRecordAttempt"
      @update-attempt-narrative="handleUpdateAttemptNarrative"
      @delete-attempt="handleDeleteAttempt"
      @preview-image="openImagePreview"
      @collections-changed="loadData"
      @switch-version="handleSwitchVersion"
      @create-version="handleCreateVersion"
      @delete-version="handleDeleteVersion"
    />

    <!-- 编辑视图 -->
    <RecipeForm
      v-else-if="view === 'edit' && editInitialData"
      mode="edit"
      :repo="repo"
      :initial-data="editInitialData"
      :classifications="classifications"
      :existing-tags="existingTags"
      @submit="handleEditSubmit"
      @cancel="showDetailFromEdit"
      @preview-image="openImagePreview"
    />

    <!-- 回收站视图 -->
    <TrashBin
      v-else-if="view === 'trash'"
      :trash-items="trashItems"
      :trash-classifications="trashClassifications"
      @restore-recipe="handleRestoreRecipe"
      @permanently-delete-recipe="handlePermanentlyDeleteRecipe"
      @restore-classification="handleRestoreClassification"
      @permanently-delete-classification="handlePermanentlyDeleteClassification"
      @back="showList"
    />

    <!-- 图片预览（全局，Teleport 到 body） -->
    <ImagePreview ref="imagePreview" />
  </main>
</template>

<style>
:root {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #1a1a1a;
  background: #ffffff;
}

body {
  margin: 0;
}

main {
  max-width: 640px;
  margin: 0 auto;
  padding: 0 16px;
}

.list-wrapper {
  position: relative;
}

.btn-trash-nav {
  position: fixed;
  bottom: 64px;
  right: 24px;
  background: #757575;
  color: #fff;
  border: none;
  border-radius: 20px;
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  z-index: 10;
}

.backup-bar {
  display: flex;
  gap: 12px;
  margin-top: 24px;
  padding-bottom: 120px;
}

.btn-backup {
  background: #f0f0f0;
  color: #333;
  border: 1px solid #ddd;
  border-radius: 8px;
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
}

.btn-backup:hover {
  background: #e8e8e8;
}

.import-input {
  display: none;
}

/* 底部 tab 栏 */
.tab-bar {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  background: #fff;
  border-top: 1px solid #e0e0e0;
  z-index: 10;
}

.tab {
  flex: 1;
  padding: 12px 0;
  background: none;
  border: none;
  border-right: 1px solid #d0d0d0;
  font-size: 15px;
  color: #888;
  cursor: pointer;
  font-family: inherit;
  text-align: center;
}

.tab:last-child {
  border-right: none;
}

.tab.active {
  color: #1976d2;
  font-weight: 600;
}
</style>
