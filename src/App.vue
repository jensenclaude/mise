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
import { exportRecipe, parseRecipeFile, recipeFileName, type RecipeExportFile } from './domain/recipe-export-service'
import type { RecipeImport } from './domain/recipe-import'
import { exportBatch, parseBatchFile, importBatch } from './domain/batch-export-service'
import { clearImageCache } from './image-cache'
import { downloadBlob } from './domain/utils'
import { showConfirm, showAlert } from './composables/useDialog'
import type { TrashItem } from './domain/repository'
import type { SortConfig } from './domain/search-service'
import RecipeList, { type RecipeListItem } from './components/RecipeList.vue'
import RecipeForm from './components/RecipeForm.vue'
import RecipeImportDialog from './components/RecipeImportDialog.vue'
import RecipeDetail from './components/RecipeDetail.vue'
import TrashBin from './components/TrashBin.vue'
import SearchView from './components/SearchView.vue'
import ImagePreview from './components/ImagePreview.vue'
import Modal from './components/Modal.vue'
import HelpModal from './components/HelpModal.vue'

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
const listMode = ref<'classification' | 'collection' | 'library'>('classification')
const searchQuery = ref('')
const sortConfig = ref<SortConfig>({ key: 'title', direction: 'asc' })
const createDefaultClassificationId = ref<string | null>(null)
const createDefaultCollectionId = ref<string | null>(null)
const createInitialData = ref<RecipeFormData>()

// ── 数据 ─────────────────────────────────────────────────

const recipes = ref<Recipe[]>([])
const versions = ref<Map<string, RecipeVersion>>(new Map())
const classifications = ref<Classification[]>([])
const collections = ref<Collection[]>([])
const attempts = ref<CookingAttempt[]>([])
const ready = ref(false)
const helpVisible = ref(false)

function showHelp() {
  helpVisible.value = true
}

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
  const [allRecipes, allClassifications, allCollections] = await Promise.all([
    repo.getRecipes(),
    repo.getClassifications(),
    repo.getCollections(),
  ])
  recipes.value = allRecipes

  // 一次性加载所有版本（避免 N+1 查询）
  const versionMap = new Map<string, RecipeVersion>()
  const allVersions = await repo.getAllVersions()
  for (const v of allVersions) {
    versionMap.set(v.id, v)
  }
  versions.value = versionMap

  classifications.value = allClassifications
  collections.value = allCollections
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
  createInitialData.value = undefined
  selectedRecipeId.value = null
  view.value = previousView.value
}

function showCreate(defaultClassificationId: string | null = null, defaultCollectionId: string | null = null) {
  createInitialData.value = undefined
  createDefaultClassificationId.value = defaultClassificationId
  createDefaultCollectionId.value = defaultCollectionId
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
function switchTab(mode: 'classification' | 'collection' | 'library') {
  listMode.value = mode
  currentCollectionId.value = null
}

function updateSearchQuery(value: string) {
  searchQuery.value = value
}

function updateSortConfig(value: SortConfig) {
  sortConfig.value = value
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
  try {
    const collectionIds = createDefaultCollectionId.value ? [createDefaultCollectionId.value] : []
    const { recipe } = await createRecipe(repo, data, collectionIds)
    // 刷新数据
    await loadData()
    createInitialData.value = undefined
    selectedRecipeId.value = recipe.id
    view.value = 'detail'
    await loadAttempts(recipe.id)
  } catch (e) {
    await showAlert('新建菜谱失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

// ── 编辑手动保存 ─────────────────────────────────────────

async function handleEditSubmit(data: RecipeFormData) {
  if (!selectedRecipeId.value) return
  try {
    await updateRecipe(repo, selectedRecipeId.value, data)
    clearImageCache()
    versionCreatedFromEdit.value = null
    await refreshSelectedVersion()
    view.value = 'detail'
  } catch (e) {
    await showAlert('保存失败：' + (e instanceof Error ? e.message : String(e)))
  }
}

// ── 删除菜谱（软删）─────────────────────────────────────

async function handleDelete(recipeId: string) {
  await repo.softDeleteRecipe(recipeId)
  await loadData()
  showList()
}

// ── 重命名菜谱（列表项内联重命名）─────────────────────────

async function handleRenameRecipe(recipeId: string, newTitle: string) {
  try {
    await renameRecipe(repo, recipeId, newTitle)
    await loadData()
  } catch (e) {
    await showAlert('重命名失败：' + (e instanceof Error ? e.message : String(e)))
  }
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

/** 删除非当前版本——确认 + repo.deleteVersion + 更新最近修改时间 + 刷新。 */
async function handleDeleteVersion(versionId: string) {
  const version = versions.value.get(versionId)
  await repo.deleteVersion(versionId)
  clearImageCache()
  // 删除版本是有效编辑，更新菜谱最近修改时间
  const recipeId = version?.recipeId ?? selectedRecipeId.value
  if (recipeId) {
    const recipe = await repo.getRecipe(recipeId)
    if (recipe) {
      await repo.putRecipe({ ...recipe, lastModifiedAt: new Date().toISOString() })
    }
  }
  await refreshSelectedVersion()
  await loadData()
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
  const date = new Date().toISOString().slice(0, 10)
  downloadBlob(json, `mise-backup-${date}.json`)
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

    if (!await showConfirm('导入将覆盖当前全部数据，且不可撤销。确定继续？')) {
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
    await showAlert(`导入失败：${e instanceof Error ? e.message : '未知错误'}`)
  } finally {
    input.value = ''
  }
}

// ── 单菜导出与导入 ───────────────────────────────────────

const recipeImportInput = ref<HTMLInputElement | null>(null)
const recipeImportVisible = ref(false)

/** 导出当前详情页菜谱为 .recipe.json 文件并触发浏览器下载。 */
async function handleExportRecipe(recipeId: string) {
  const exportData = await exportRecipe(repo, recipeId)
  const json = JSON.stringify(exportData, null, 2)
  const currentVersion = exportData.versions.find(
    (v) => v.id === exportData.recipe.currentVersionId,
  )
  downloadBlob(json, recipeFileName(currentVersion?.title ?? 'recipe'))
}

function triggerRecipeImport() {
  recipeImportVisible.value = false
  recipeImportInput.value?.click()
}

async function confirmRecipeImport(recipeFile: RecipeExportFile) {
  const version = recipeFile.versions.find((v) => v.id === recipeFile.recipe.currentVersionId)
  if (!version) throw new Error('菜谱缺少当前版本')
  if (!await showConfirm(`导入这道菜谱「${version.title}」？`)) return

  await repo.importRecipeFile(recipeFile)
  await loadData()
  currentClassificationId.value = null
  await showAlert(`已导入菜谱「${version.title}」`)
}

async function handleClipboardRecipeImport(imported: RecipeImport) {
  recipeImportVisible.value = false
  if (imported.kind === 'draft') {
    showCreate()
    createInitialData.value = imported.data
    return
  }

  try {
    await confirmRecipeImport(imported.data)
  } catch (e) {
    await showAlert(`导入失败：${e instanceof Error ? e.message : '未知错误'}`)
  }
}

/** 批量导出选中的分类+recipe 为 JSON 下载 */
async function handleBatchExport(classificationIds: string[], recipeIds: string[]) {
  try {
    const data = await exportBatch(repo, classificationIds, recipeIds)
    const json = JSON.stringify(data, null, 2)
    const date = new Date().toISOString().slice(0, 10)
    downloadBlob(json, `mise-export-${date}.json`)
  } catch (e) {
    await showAlert('导出失败：' + (e instanceof Error ? e.message : '未知错误'))
  }
}

/** 导入 .recipe.json 或批量导出 JSON——解析、确认、写库、刷新。 */
async function handleImportRecipeFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  try {
    const text = await file.text()
    // 先尝试解析为批量导出格式
    let isBatch = false
    try {
      const parsed = JSON.parse(text)
      if (parsed.format === 'mise-batch-export') {
        isBatch = true
      }
    } catch {
      // 不是 JSON，交给 parseRecipeFile 报错
    }

    if (isBatch) {
      const batchFile = parseBatchFile(text)
      const catCount = batchFile.tree.length
      const recipeCount =
        batchFile.rootRecipes.length +
        batchFile.tree.reduce((sum, node) => sum + node.recipes.length, 0)
      if (!await showConfirm(`导入 ${catCount} 个分类、${recipeCount} 道菜谱？同名分类会合并。`)) {
        input.value = ''
        return
      }
      await importBatch(repo, batchFile)
      await loadData()
      currentClassificationId.value = null
      await showAlert(`已导入 ${catCount} 个分类、${recipeCount} 道菜谱`)
    } else {
      await confirmRecipeImport(parseRecipeFile(text))
    }
  } catch (e) {
    await showAlert(`导入失败：${e instanceof Error ? e.message : '未知错误'}`)
  } finally {
    input.value = ''
  }
}
</script>

<template>
  <main>
    <Transition name="page" mode="out-in">
    <p v-if="!ready" key="loading" class="loading-text">加载中…</p>

    <!-- 列表视图（分类目录 / 收藏夹）-->
    <div v-else-if="view === 'list'" key="list" class="list-wrapper">
      <RecipeList
        :items="listItems"
        :classifications="classifications"
        :collections="collections"
        :current-classification-id="currentClassificationId"
        :current-collection-id="currentCollectionId"
        :list-mode="listMode"
        :repo="repo"
        :search-query="searchQuery"
        :sort-config="sortConfig"
        @select="showDetail"
        @create-recipe="showCreate"
        @enter-classification="navigateToClassification"
        @enter-collection="enterCollectionDetail"
        @navigate="navigateToClassification"
        @update-search-query="updateSearchQuery"
        @update-sort-config="updateSortConfig"
        @enter-search="enterSearch"
        @classifications-changed="loadData"
        @collections-changed="loadData"
        @rename-recipe="handleRenameRecipe"
        @delete-recipe="handleDelete"
        @back-from-collection="backToCollectionList"
        @batch-export="handleBatchExport"
      />
    </div>

    <!-- 搜索视图 -->
    <SearchView
      v-else-if="view === 'search'"
      key="search"
      :items="listItems"
      :collections="collections"
      :search-query="searchQuery"
      :sort-config="sortConfig"
      @select="showDetail"
      @update-search-query="updateSearchQuery"
      @update-sort-config="updateSortConfig"
      @back="clearSearch"
    />

    <!-- 新建视图 -->
    <RecipeForm
      v-else-if="view === 'create'"
      key="create"
      mode="create"
      :repo="repo"
      :classifications="classifications"
      :initial-data="createInitialData"
      :default-classification-id="createDefaultClassificationId"
      @submit="handleCreate"
      @back="showList"
      @preview-image="openImagePreview"
    />

    <!-- 详情视图 -->
    <RecipeDetail
      v-else-if="view === 'detail' && selectedRecipe && selectedVersion"
      key="detail"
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
      key="edit"
      mode="edit"
      :repo="repo"
      :initial-data="editInitialData"
      :classifications="classifications"
      @submit="handleEditSubmit"
      @cancel="showDetailFromEdit"
      @preview-image="openImagePreview"
    />

    <!-- 回收站视图 -->
    <TrashBin
      v-else-if="view === 'trash'"
      key="trash"
      :trash-items="trashItems"
      :trash-classifications="trashClassifications"
      @restore-recipe="handleRestoreRecipe"
      @permanently-delete-recipe="handlePermanentlyDeleteRecipe"
      @restore-classification="handleRestoreClassification"
      @permanently-delete-classification="handlePermanentlyDeleteClassification"
      @back="showList"
    />

    </Transition>

    <!-- 固定元素移出 page transition，避免 transform 破坏 fixed 定位 -->
    <button v-if="ready && view === 'list'" class="btn-trash-nav" @click="showTrash">回收站</button>
    <button v-if="ready && view === 'list'" class="btn-import-nav" @click="recipeImportVisible = true">导入菜谱</button>
    <button v-if="ready" class="btn-help-nav" @click="showHelp">?</button>
    <input
      ref="recipeImportInput"
      type="file"
      accept="application/json,.json,.recipe.json"
      class="import-input"
      @change="handleImportRecipeFile"
    />
    <nav v-if="ready && view === 'list'" class="tab-bar">
      <button class="tab" :class="{ active: listMode === 'classification' }" @click="switchTab('classification')">分类</button>
      <button class="tab" :class="{ active: listMode === 'library' }" @click="switchTab('library')">库</button>
      <button class="tab" :class="{ active: listMode === 'collection' }" @click="switchTab('collection')">收藏夹</button>
    </nav>

    <!-- 图片预览（全局，Teleport 到 body） -->
    <ImagePreview ref="imagePreview" />
    <!-- 自定义弹窗（全局，Teleport 到 body） -->
    <Modal />
    <RecipeImportDialog
      v-if="recipeImportVisible"
      @close="recipeImportVisible = false"
      @choose-file="triggerRecipeImport"
      @import-recipe="handleClipboardRecipeImport"
    />
    <!-- 帮助弹窗 -->
    <HelpModal v-if="helpVisible" @close="helpVisible = false" />
  </main>
</template>

<style>
:root {
  /* 色彩 — 与 icon 一致的深色主题 */
  --bg-base: #161622;
  --bg-elevated: #1e1e2e;
  --bg-surface: #252538;
  --bg-hover: #2d2d44;
  --accent-primary: #4CAF50;
  --accent-primary-dim: #3d8b40;
  --accent-warm: #e8b563;
  --accent-warm-dim: #c49a52;
  --text-primary: #f5f0e8;
  --text-secondary: #a0a0b8;
  --text-muted: #6a6a82;
  --border-subtle: rgba(245, 240, 232, 0.06);
  --border-default: rgba(245, 240, 232, 0.12);
  --border-focus: rgba(76, 175, 80, 0.5);
  --danger: #e57373;
  --accent-primary-12: rgba(76, 175, 80, 0.12);
  --accent-primary-14: rgba(76, 175, 80, 0.14);
  --accent-primary-15: rgba(76, 175, 80, 0.15);
  --accent-primary-18: rgba(76, 175, 80, 0.18);
  --accent-primary-25: rgba(76, 175, 80, 0.25);
  --danger-12: rgba(229, 115, 115, 0.12);
  --danger-14: rgba(229, 115, 115, 0.14);
  --shadow-sm: 0 2px 8px rgba(0,0,0,0.3);
  --shadow-md: 0 4px 16px rgba(0,0,0,0.4);
  --shadow-lg: 0 8px 32px rgba(0,0,0,0.5);

  /* 字体 */
  --font-display: Georgia, 'Songti SC', 'Songti TC', 'STSong', 'Source Han Serif SC', 'Noto Serif SC', '宋体', 'SimSun', serif;
  --font-body: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;

  /* 圆角 */
  --radius-sm: 8px;
  --radius-md: 12px;
  --radius-lg: 16px;
  --radius-full: 999px;

  /* 动画 */
  --ease-out: cubic-bezier(0.25, 0.46, 0.45, 0.94);
  --ease-in-out: cubic-bezier(0.4, 0, 0.2, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --dur-fast: 150ms;
  --dur-normal: 280ms;
  --dur-slow: 480ms;

  font-family: var(--font-body);
  color: var(--text-primary);
  background: var(--bg-base);
}

* {
  box-sizing: border-box;
  scrollbar-width: thin;
  scrollbar-color: rgba(76, 175, 80, 0.25) transparent;
  scrollbar-gutter: stable;
}

/* 滑块——平时淡绿可见，hover/focus 弹簧加深 */
*::-webkit-scrollbar {
  width: 8px;
  height: 8px;
}
*::-webkit-scrollbar-track {
  background: transparent;
}
*::-webkit-scrollbar-thumb {
  background-color: rgba(76, 175, 80, 0.25);
  border-radius: 4px;
  transition: background-color 0.3s var(--ease-spring);
}
*:hover::-webkit-scrollbar-thumb,
*:focus-within::-webkit-scrollbar-thumb {
  background-color: rgba(76, 175, 80, 0.6);
}

/* textarea resize 滑块美化 + 最小一行高度 */
textarea {
  min-height: 2.5em;
}
textarea::-webkit-resizer {
  background: transparent;
  background-image: linear-gradient(135deg, transparent 45%, rgba(76, 175, 80, 0.3) 45%, rgba(76, 175, 80, 0.3) 55%, transparent 55%);
  background-size: 12px 12px;
  background-position: bottom right;
  background-repeat: no-repeat;
}
textarea::-webkit-resizer:hover {
  background-image: linear-gradient(135deg, transparent 45%, rgba(76, 175, 80, 0.6) 45%, rgba(76, 175, 80, 0.6) 55%, transparent 55%);
}

body {
  margin: 0;
  background: var(--bg-base);
  color: var(--text-primary);
  font-family: var(--font-body);
}

/* 全局按钮按压反馈 */
button {
  transition: transform var(--dur-fast) var(--ease-out),
              background var(--dur-fast) var(--ease-out),
              box-shadow var(--dur-fast) var(--ease-out),
              border-color var(--dur-fast) var(--ease-out),
              color var(--dur-fast) var(--ease-out);
}

button:active {
  transform: scale(0.96);
}

main {
  max-width: 640px;
  margin: 0 auto;
  padding: 0 16px;
  min-height: 100vh;
}

/* 页面切换转场 */
.page-enter-active {
  transition: all var(--dur-normal) var(--ease-out);
}
.page-enter-from {
  opacity: 0;
  transform: translateY(12px);
}
.page-leave-active {
  transition: all 200ms var(--ease-in-out);
}
.page-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

.list-wrapper {
  position: relative;
}

/* 加载中文字呼吸动画 */
.loading-text {
  text-align: center;
  padding: 60px 0;
  color: var(--text-secondary);
  font-family: var(--font-display);
  font-size: 18px;
  animation: breathe 1.2s var(--ease-in-out) infinite;
}

@keyframes breathe {
  0%, 100% { opacity: 0.4; }
  50% { opacity: 1; }
}

.btn-trash-nav {
  position: fixed;
  bottom: 88px;
  right: 24px;
  background: var(--bg-elevated);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  z-index: 10;
  font-family: inherit;
}

.btn-trash-nav:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.btn-import-nav {
  position: fixed;
  bottom: 88px;
  right: 120px;
  background: var(--bg-elevated);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  z-index: 10;
  font-family: inherit;
}

.btn-import-nav:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.btn-help-nav {
  position: fixed;
  top: 16px;
  right: 16px;
  width: 32px;
  height: 32px;
  background: var(--bg-elevated);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: 50%;
  font-size: 16px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  z-index: 10;
  font-family: var(--font-display);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  line-height: 1;
}

.btn-help-nav:hover {
  background: var(--bg-hover);
  color: var(--accent-primary);
  border-color: var(--border-focus);
}

.btn-trash-nav:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  box-shadow: var(--shadow-md);
}

.backup-bar {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 24px;
  padding-bottom: 120px;
}

.btn-backup {
  background: var(--bg-elevated);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
}

.btn-backup:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.import-input {
  display: none;
}

/* 底部浮动胶囊 tab 栏 */
.tab-bar {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  max-width: calc(100vw - 24px);
  min-width: clamp(260px, 88vw, 340px);
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-md);
  padding: 4px;
  z-index: 10;
  box-sizing: border-box;
}

.tab {
  flex: 1 1 0;
  padding: clamp(6px, 2.4vw, 10px) clamp(14px, 7vw, 28px);
  min-width: 0;
  white-space: nowrap;
  background: none;
  border: none;
  font-size: clamp(12px, 3.6vw, 14px);
  color: var(--text-secondary);
  cursor: pointer;
  font-family: inherit;
  text-align: center;
  border-radius: var(--radius-full);
  transition: all var(--dur-normal) var(--ease-out);
}

.tab:hover {
  color: var(--text-primary);
}

.tab.active {
  background: var(--accent-primary);
  color: var(--bg-base);
  font-weight: 600;
  box-shadow: var(--shadow-sm);
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 100ms !important;
    transition-duration: 100ms !important;
  }
  .page-enter-from,
  .page-leave-to {
    transform: none !important;
  }
  .loading-text {
    animation: none !important;
    opacity: 0.7;
  }
}
</style>
