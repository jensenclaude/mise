<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Recipe, RecipeVersion, Classification, Collection, CookingAttempt, ImageReference } from '../db'
import { DIFFICULTY_LABELS, type DraftImage } from '../domain/recipe-service'
import type { Repository } from '../domain/repository'
import { getImageUrl } from '../image-cache'
import { addToCollection, removeFromCollection } from '../domain/collection-service'
import LazyImage from './LazyImage.vue'
import { showConfirm } from '../composables/useDialog'
import ImageInput from './ImageInput.vue'

const props = defineProps<{
  repo: Repository
  recipe: Recipe
  version: RecipeVersion
  versions: RecipeVersion[]
  classification: Classification | null
  collections: Collection[]
  attempts: CookingAttempt[]
}>()

const emit = defineEmits<{
  edit: [recipeId: string]
  delete: [recipeId: string]
  exportRecipe: [recipeId: string]
  back: []
  recordAttempt: [date: string, narrative: string | null, images: DraftImage[]]
  updateAttemptNarrative: [attemptId: string, narrative: string | null, images?: DraftImage[]]
  deleteAttempt: [attemptId: string]
  previewImage: [url: string]
  collectionsChanged: []
  switchVersion: [recipeId: string, versionId: string]
  createVersion: [recipeId: string]
  deleteVersion: [versionId: string]
}>()

// ── 版本弹层 ─────────────────────────────────────────────

const showVersionPanel = ref(false)

/** 版本列表按 versionNumber 倒序（新版本在上）。 */
const sortedVersions = computed(() =>
  [...props.versions].sort((a, b) => b.versionNumber - a.versionNumber),
)

/** 版本按钮文案：显示当前版本号 V1/V2/V3。 */
const versionLabel = computed(() => `V${props.version.versionNumber}`)

/** 版本按钮是否显眼（多于一个版本时加提示色）。 */
const versionButtonActive = computed(() => props.versions.length > 1)

/** 取版本号前缀 V1/V2… */
function versionTag(v: RecipeVersion): string {
  return `V${v.versionNumber}`
}

/** 取版本的创建日期（YYYY-MM-DD）。 */
function versionDate(v: RecipeVersion): string {
  return v.createdAt.slice(0, 10)
}

function toggleVersionPanel() {
  showVersionPanel.value = !showVersionPanel.value
}

function closeVersionPanel() {
  showVersionPanel.value = false
}

function handleSwitchVersion(v: RecipeVersion) {
  emit('switchVersion', props.recipe.id, v.id)
  closeVersionPanel()
}

function handleCreateVersion() {
  emit('createVersion', props.recipe.id)
  closeVersionPanel()
}

async function handleDeleteVersion(v: RecipeVersion) {
  if (v.id === props.recipe.currentVersionId) return // 当前版本不可删
  const msg = `确定删除 ${versionTag(v)}？此操作不可恢复。`
  if (await showConfirm(msg)) {
    emit('deleteVersion', v.id)
  }
  closeVersionPanel()
}

// ── 记一次制作 ───────────────────────────────────────────

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

const attemptDate = ref(today())
const attemptNarrative = ref('')
const attemptImages = ref<DraftImage[]>([])

function handleRecord() {
  const narrative = attemptNarrative.value.trim()
  emit('recordAttempt', attemptDate.value, narrative || null, toPlainDrafts(attemptImages.value))
  // 重置表单
  attemptDate.value = today()
  attemptNarrative.value = ''
  attemptImages.value = []
}

// ── 后补编辑叙述 ─────────────────────────────────────────

const editingId = ref<string | null>(null)
const editingNarrative = ref('')
const editingImages = ref<DraftImage[]>([])

async function startEdit(attempt: CookingAttempt) {
  editingId.value = attempt.id
  editingNarrative.value = attempt.narrative ?? ''
  // 已有图片需异步取 objectURL 作预览
  const drafts: DraftImage[] = []
  for (const ref of attempt.imageRefs) {
    const url = await getImageUrl(props.repo, ref.assetId)
    drafts.push({
      id: ref.assetId,
      existing: { assetId: ref.assetId, caption: ref.caption },
      previewUrl: url ?? '',
    })
  }
  editingImages.value = drafts
}

function cancelEdit() {
  editingId.value = null
  editingNarrative.value = ''
  editingImages.value = []
}

/** 剥掉 Vue Proxy，构造纯对象——IndexedDB 不能克隆 Proxy。保留 Blob。 */
function toPlainDrafts(drafts: DraftImage[]): DraftImage[] {
  return drafts.map((d) => ({
    id: d.id,
    newBlob: d.newBlob,
    existing: d.existing ? { assetId: d.existing.assetId, caption: d.existing.caption } : undefined,
    previewUrl: d.previewUrl,
  }))
}

function saveEdit() {
  if (!editingId.value) return
  const narrative = editingNarrative.value.trim()
  emit('updateAttemptNarrative', editingId.value, narrative || null, toPlainDrafts(editingImages.value))
  editingId.value = null
  editingNarrative.value = ''
  editingImages.value = []
}

async function confirmDelete(attempt: CookingAttempt) {
  const imgCount = attempt.imageRefs.length
  const msg = imgCount > 0
    ? `确定删除这条制作记录？含 ${imgCount} 张图片，删除后不可恢复。`
    : '确定删除这条制作记录？删除后不可恢复。'
  if (await showConfirm(msg)) {
    emit('deleteAttempt', attempt.id)
  }
}

// ── 收藏夹切换 ───────────────────────────────────────────

function isInCollection(colId: string): boolean {
  return props.recipe.collectionIds.includes(colId)
}

async function toggleCollection(colId: string) {
  if (isInCollection(colId)) {
    await removeFromCollection(props.repo, props.recipe.id, colId)
  } else {
    await addToCollection(props.repo, props.recipe.id, colId)
  }
  emit('collectionsChanged')
}
</script>

<template>
  <div class="recipe-detail">
    <div class="detail-header">
      <button class="btn-back" @click="emit('back')">← 返回</button>
      <div class="header-actions">
        <div class="version-wrapper">
          <button
            class="btn-action btn-version"
            :class="{ 'btn-version-active': versionButtonActive }"
            @click="toggleVersionPanel"
          >
            {{ versionLabel }}
          </button>
          <div v-if="showVersionPanel" class="version-panel">
            <div class="version-panel-list">
              <div
                v-for="v in sortedVersions"
                :key="v.id"
                class="version-item"
                :class="{ 'version-item-current': v.id === recipe.currentVersionId }"
                @click="handleSwitchVersion(v)"
              >
                <span v-if="v.id === recipe.currentVersionId" class="version-current-mark">当前</span>
                <button
                  v-else
                  class="btn-delete-version"
                  @click.stop="handleDeleteVersion(v)"
                >
                  删除
                </button>
                <span class="version-tag">{{ versionTag(v) }}</span>
                <span class="version-date">{{ versionDate(v) }}</span>
              </div>
            </div>
            <button class="btn-new-version" @click="handleCreateVersion">
              + 从当前版本创建新版本
            </button>
          </div>
        </div>
        <button class="btn-action" @click="emit('exportRecipe', recipe.id)">导出</button>
        <button class="btn-action" @click="emit('edit', recipe.id)">编辑</button>
        <button class="btn-action btn-delete" @click="emit('delete', recipe.id)">删除</button>
      </div>
    </div>

    <h1 class="detail-title">{{ version.title }}</h1>
    <p v-if="version.description" class="detail-description">{{ version.description }}</p>

    <!-- 封面图 -->
    <div v-if="version.coverImageRefs.length > 0" class="cover-images">
      <LazyImage
        v-for="ref in version.coverImageRefs"
        :key="ref.assetId"
        :repo="repo"
        :asset-id="ref.assetId"
        :alt="version.title"
        previewable
        class="cover-image"
        @preview="emit('previewImage', $event)"
      />
    </div>

    <div class="meta-row">
      <span v-if="classification" class="meta-item">分类：{{ classification.name }}</span>
      <span v-if="version.difficulty" class="meta-item" :class="`difficulty-${version.difficulty}`">
        难度：{{ DIFFICULTY_LABELS[version.difficulty] }}
      </span>
      <span v-if="version.cookingTime !== null" class="meta-item">
        烹饪时间：{{ version.cookingTime }} 分钟
      </span>
      <span class="meta-item meta-count">做过 {{ attempts.length }} 次</span>
    </div>

    <!-- 收藏夹 -->
    <div v-if="collections.length > 0" class="collection-section">
      <span class="collection-label">收藏</span>
      <div class="collection-chips">
        <button
          v-for="col in collections"
          :key="col.id"
          class="collection-chip"
          :class="{ active: isInCollection(col.id) }"
          @click="toggleCollection(col.id)"
        >
          {{ col.name }}
        </button>
      </div>
    </div>

    <!-- 食材 -->
    <section v-if="version.ingredients.length > 0" class="section">
      <h2 class="section-title">食材</h2>
      <ul class="ingredient-list">
        <li v-for="(ing, i) in version.ingredients" :key="i" class="ingredient-item">
          <span class="ing-name">{{ ing.name }}</span>
          <span v-if="ing.amount !== null && ing.amount !== ''" class="ing-amount">
            {{ ing.amount }}{{ ing.unit ? ' ' + ing.unit : '' }}
          </span>
          <span v-if="ing.optional" class="ing-optional">可选</span>
        </li>
      </ul>
    </section>

    <!-- 步骤 -->
    <section v-if="version.steps.length > 0" class="section">
      <h2 class="section-title">步骤</h2>
      <ol class="step-list">
        <li v-for="(step, i) in version.steps" :key="i" class="step-item">
          <div class="step-content">
            <span class="step-order">{{ i + 1 }}</span>
            <div class="step-text">
              {{ step.description }}
              <small v-if="step.duration != null" class="step-duration">{{ step.duration }} 秒</small>
            </div>
          </div>
          <div v-if="step.imageRefs.length > 0" class="step-images">
            <LazyImage
              v-for="ref in step.imageRefs"
              :key="ref.assetId"
              :repo="repo"
              :asset-id="ref.assetId"
              :alt="`步骤${i + 1}图`"
              previewable
              class="step-image"
              @preview="emit('previewImage', $event)"
            />
          </div>
        </li>
      </ol>
    </section>

    <!-- 备注 -->
    <section v-if="version.note" class="section">
      <h2 class="section-title">备注</h2>
      <p class="note-text">{{ version.note }}</p>
    </section>

    <!-- 烹饪记录 -->
    <section class="section">
      <h2 class="section-title">烹饪记录</h2>

      <!-- 记一次制作 -->
      <div class="attempt-form">
        <div class="attempt-form-row">
          <label class="attempt-date-label">日期</label>
          <input v-model="attemptDate" type="date" class="attempt-date-input" />
        </div>
        <textarea
          v-model="attemptNarrative"
          placeholder="叙述（可选）：发生什么、哪里失败、怎么改进…"
          class="attempt-narrative-input"
          rows="1"
        ></textarea>
        <ImageInput v-model="attemptImages" kind="attempt" label="成品照" @preview="emit('previewImage', $event)" />
        <button class="btn-record" @click="handleRecord">记一次制作</button>
      </div>

      <!-- 制作记录列表（时间倒序） -->
      <p v-if="attempts.length === 0" class="empty-attempts">还没有烹饪记录</p>
      <ul v-else class="attempt-list">
        <li v-for="attempt in attempts" :key="attempt.id" class="attempt-item">
          <div class="attempt-item-header">
            <span class="attempt-date">{{ attempt.date }}</span>
            <div class="attempt-item-actions">
              <template v-if="editingId !== attempt.id">
                <button class="btn-edit-narrative" @click="startEdit(attempt)">编辑</button>
                <button class="btn-edit-narrative btn-delete-attempt" @click="confirmDelete(attempt)">删除</button>
              </template>
              <template v-else>
                <button class="btn-edit-narrative btn-save-attempt" @click="saveEdit">保存</button>
                <button class="btn-edit-narrative" @click="cancelEdit">取消</button>
              </template>
            </div>
          </div>

          <!-- 非编辑态：展示叙述 + 成品照 -->
          <p
            v-if="editingId !== attempt.id"
            class="attempt-narrative"
            :class="{ 'narrative-empty': !attempt.narrative }"
          >
            {{ attempt.narrative || '未填写' }}
          </p>
          <div
            v-if="editingId !== attempt.id && attempt.imageRefs.length > 0"
            class="attempt-images"
          >
            <LazyImage
              v-for="ref in attempt.imageRefs"
              :key="ref.assetId"
              :repo="repo"
              :asset-id="ref.assetId"
              alt="成品照"
              previewable
              class="attempt-image"
              @preview="emit('previewImage', $event)"
            />
          </div>

          <!-- 编辑态：textarea + 图片编辑 + 保存 -->
          <div v-if="editingId === attempt.id" class="attempt-edit-area">
            <textarea
              v-model="editingNarrative"
              placeholder="叙述（可选）"
              class="attempt-narrative-input"
              rows="1"
            ></textarea>
            <ImageInput v-model="editingImages" kind="attempt" label="成品照" @preview="emit('previewImage', $event)" />
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.recipe-detail {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px 0;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
  gap: 8px;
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

.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-action {
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 0 16px;
  font-size: 14px;
  height: 32px;
  line-height: 30px;
  box-sizing: border-box;
  cursor: pointer;
  color: var(--text-primary);
  font-family: inherit;
}

.btn-action:hover {
  background: var(--bg-hover);
  border-color: var(--border-focus);
  color: var(--accent-primary);
}

.btn-delete {
  color: var(--danger);
  border-color: var(--border-default);
}

.btn-delete:hover {
  border-color: var(--danger);
  color: var(--danger);
  background: rgba(229, 115, 115, 0.08);
}

/* ── 版本弹层 ── */
.version-wrapper {
  position: relative;
}

.btn-version {
  color: var(--text-muted);
  border: 1px solid var(--border-default);
  background: var(--bg-elevated);
  border-radius: var(--radius-full);
  padding: 0 16px;
  font-size: 14px;
  height: 32px;
  line-height: 30px;
  box-sizing: border-box;
  font-family: var(--font-display);
}

.btn-version-active {
  color: var(--bg-base);
  background: var(--accent-primary);
  border-color: var(--accent-primary);
  font-weight: 600;
}

.version-panel {
  position: absolute;
  top: 100%;
  left: 0;
  margin-top: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  min-width: 240px;
  max-width: calc(100vw - 32px);
  z-index: 50;
  transform-origin: top left;
  animation: dropdownIn 200ms var(--ease-out);
}

@keyframes dropdownIn {
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
}

.version-panel-list {
  padding: 4px 0;
}

.version-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  cursor: pointer;
  transition: background var(--dur-fast) var(--ease-out);
}

.version-item:hover {
  background: var(--bg-hover);
}

.version-item-current {
  background: var(--accent-primary-12);
}

.version-item-current:hover {
  background: var(--accent-primary-18);
}

.version-tag {
  font-family: var(--font-display);
  font-weight: 600;
  font-size: 15px;
  color: var(--accent-primary);
  min-width: 28px;
}

.version-date {
  font-family: var(--font-display);
  font-size: 13px;
  color: var(--text-secondary);
  flex: 1;
}

.version-current-mark {
  font-size: 12px;
  color: var(--accent-primary);
  font-weight: 600;
  margin-right: auto;
}

.btn-delete-version {
  background: none;
  border: none;
  font-size: 12px;
  color: var(--danger);
  cursor: pointer;
  padding: 2px 6px;
  margin-right: auto;
  font-family: inherit;
}

.btn-delete-version:hover {
  text-decoration: underline;
}

.btn-new-version {
  display: block;
  width: 100%;
  background: none;
  border: none;
  border-top: 1px solid var(--border-subtle);
  padding: 10px 12px;
  font-size: 14px;
  color: var(--accent-primary);
  cursor: pointer;
  text-align: left;
  font-family: inherit;
}

.btn-new-version:hover {
  background: var(--bg-hover);
}

.detail-title {
  font-size: 28px;
  margin: 0 0 4px;
  font-family: var(--font-display);
  color: var(--text-primary);
  line-height: 1.3;
}

.detail-description {
  color: var(--text-secondary);
  margin: 0 0 12px;
  line-height: 1.6;
  font-family: var(--font-display);
}

.cover-images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

.cover-image {
  width: 200px;
  height: 150px;
  border-radius: var(--radius-md);
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}

.meta-item {
  font-size: 13px;
  color: var(--text-secondary);
  background: var(--bg-surface);
  padding: 3px 10px;
  border-radius: var(--radius-full);
}

.difficulty-easy {
  background: var(--accent-primary-15);
  color: var(--accent-primary);
}
.difficulty-medium {
  background: rgba(232, 181, 99, 0.15);
  color: var(--accent-warm);
}
.difficulty-hard {
  background: rgba(229, 115, 115, 0.15);
  color: var(--danger);
}

.meta-count {
  background: var(--accent-primary-15);
  color: var(--accent-primary);
  font-weight: 600;
}

/* ── 收藏夹 ── */
.collection-section {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 8px;
  margin-bottom: 20px;
}

.collection-label {
  font-size: 14px;
  color: var(--text-secondary);
  padding-top: 4px;
}

.collection-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.collection-chip {
  background: var(--bg-surface);
  color: var(--text-secondary);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  padding: 4px 12px;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
  transition: all 200ms var(--ease-spring);
}

.collection-chip:hover {
  border-color: var(--accent-warm-dim);
  color: var(--accent-warm);
}

.collection-chip.active {
  background: var(--accent-warm);
  color: var(--bg-base);
  border-color: var(--accent-warm);
  font-weight: 600;
  transform: scale(1.05);
}

.section {
  margin-bottom: 24px;
}

.section-title {
  font-size: 20px;
  font-weight: 700;
  margin: 0 0 12px;
  padding-bottom: 6px;
  border-bottom: 2px solid var(--accent-primary);
  color: var(--accent-primary);
  font-family: var(--font-display);
  letter-spacing: 0.3px;
}

.ingredient-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.ingredient-item {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 8px 0;
  font-size: 15px;
  border-bottom: 1px solid var(--border-subtle);
}

.ingredient-item:last-child {
  border-bottom: none;
}

.ing-name {
  font-weight: 500;
  color: var(--text-primary);
}

.ing-amount {
  color: var(--text-secondary);
}

.ing-optional {
  font-size: 12px;
  color: var(--text-muted);
  background: var(--bg-surface);
  padding: 1px 8px;
  border-radius: var(--radius-full);
}

.step-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.step-item {
  padding: 10px 0;
  font-size: 15px;
}

.step-content {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.step-order {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  height: 28px;
  background: var(--accent-primary);
  color: var(--bg-base);
  border-radius: 50%;
  font-size: 14px;
  font-weight: 600;
  font-family: var(--font-display);
  flex-shrink: 0;
}

.step-text {
  padding-top: 4px;
  line-height: 1.6;
  color: var(--text-primary);
}

.step-duration {
  display: block;
  color: var(--text-secondary);
}

.step-images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
  margin-left: 40px;
}

.step-image {
  width: 120px;
  height: 90px;
  border-radius: var(--radius-sm);
}

.note-text {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.7;
  white-space: pre-wrap;
  margin: 0;
  background: var(--bg-elevated);
  padding: 12px 16px;
  border-radius: var(--radius-md);
  border-left: 3px solid var(--accent-warm-dim);
}

/* ── 烹饪记录 ── */

.attempt-form {
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 14px;
  margin-bottom: 16px;
}

.attempt-form-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.attempt-date-label {
  font-size: 14px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.attempt-date-input {
  padding: 6px 10px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-family: var(--font-display);
  background: var(--bg-base);
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.attempt-date-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--accent-primary-15);
}

.attempt-narrative-input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
  box-sizing: border-box;
  background: var(--bg-base);
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.attempt-narrative-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--accent-primary-15);
}

.attempt-narrative-input::placeholder {
  color: var(--text-muted);
}

.btn-record {
  background: var(--accent-primary);
  color: var(--bg-base);
  border: none;
  border-radius: var(--radius-full);
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  margin-top: 8px;
  font-weight: 600;
  font-family: inherit;
  box-shadow: var(--shadow-sm);
}

.btn-record:hover {
  background: var(--accent-primary-dim);
  box-shadow: var(--shadow-md);
}

.empty-attempts {
  color: var(--text-muted);
  font-size: 14px;
  text-align: center;
  padding: 24px 0;
  font-family: var(--font-display);
  font-style: italic;
}

.attempt-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.attempt-item {
  padding: 12px 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.attempt-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.attempt-item-actions {
  display: flex;
  gap: 4px;
}

.attempt-date {
  font-size: 16px;
  font-weight: 700;
  color: var(--accent-warm);
  font-family: var(--font-display);
}

.btn-edit-narrative {
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  font-size: 14px;
  color: var(--text-primary);
  cursor: pointer;
  padding: 4px 14px;
  font-family: inherit;
  border-radius: var(--radius-full);
  transition: all var(--dur-fast) var(--ease-out);
}

.btn-edit-narrative:hover {
  background: var(--bg-hover);
  border-color: var(--border-focus);
  color: var(--accent-primary);
}

.btn-delete-attempt {
  color: var(--danger);
}

.btn-save-attempt {
  background: var(--accent-primary);
  color: var(--bg-base);
  border-color: var(--accent-primary);
  font-weight: 600;
}
.btn-save-attempt:hover {
  background: var(--accent-primary-dim);
  border-color: var(--accent-primary-dim);
  color: var(--bg-base);
}

.attempt-narrative {
  font-size: 14px;
  color: var(--text-secondary);
  line-height: 1.6;
  margin: 0;
  white-space: pre-wrap;
}

.narrative-empty {
  color: var(--text-muted);
  font-style: italic;
}

.attempt-images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
}

.attempt-image {
  width: 120px;
  height: 90px;
  border-radius: var(--radius-sm);
}

.attempt-edit-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
  animation: inlineInputIn 200ms var(--ease-out);
}

@keyframes inlineInputIn {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: translateY(0); }
}

.btn-save-narrative {
  align-self: flex-start;
  background: var(--accent-primary);
  color: var(--bg-base);
  border: none;
  border-radius: var(--radius-full);
  padding: 6px 16px;
  font-size: 13px;
  cursor: pointer;
  font-weight: 600;
  font-family: inherit;
}

.btn-save-narrative:hover {
  background: var(--accent-primary-dim);
}

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  .version-panel,
  .attempt-edit-area,
  .collection-chip {
    animation: none !important;
    transition: none !important;
  }
  .collection-chip.active {
    transform: none !important;
  }
}
</style>
