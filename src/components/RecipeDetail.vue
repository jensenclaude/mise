<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Recipe, RecipeVersion, Classification, Collection, CookingAttempt, ImageReference } from '../db'
import { DIFFICULTY_LABELS, type DraftImage } from '../domain/recipe-service'
import type { Repository } from '../domain/repository'
import { getImageUrl } from '../image-cache'
import { addToCollection, removeFromCollection } from '../domain/collection-service'
import LazyImage from './LazyImage.vue'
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

/** 版本按钮文案：单版本显 "v1"，多版本显 "v当前/总数"。 */
const versionLabel = computed(() => {
  const total = props.versions.length
  const current = props.version.versionNumber
  if (total <= 1) return 'v1'
  return `v${current}/${total}`
})

/** 版本按钮是否显眼（多于一个版本时加提示色）。 */
const versionButtonActive = computed(() => props.versions.length > 1)

/** 取版本号前缀 v1/v2… */
function versionTag(v: RecipeVersion): string {
  return `v${v.versionNumber}`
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

function handleDeleteVersion(v: RecipeVersion) {
  if (v.id === props.recipe.currentVersionId) return // 当前版本不可删
  const msg = `确定删除 ${versionTag(v)}？此操作不可恢复。`
  if (window.confirm(msg)) {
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

function confirmDelete(attempt: CookingAttempt) {
  const imgCount = attempt.imageRefs.length
  const msg = imgCount > 0
    ? `确定删除这条制作记录？含 ${imgCount} 张图片，删除后不可恢复。`
    : '确定删除这条制作记录？删除后不可恢复。'
  if (window.confirm(msg)) {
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
                <span class="version-tag">{{ versionTag(v) }}</span>
                <span class="version-date">{{ versionDate(v) }}</span>
                <span v-if="v.id === recipe.currentVersionId" class="version-current-mark">当前</span>
                <button
                  v-else
                  class="btn-delete-version"
                  @click.stop="handleDeleteVersion(v)"
                >
                  删除
                </button>
              </div>
            </div>
            <button class="btn-new-version" @click="handleCreateVersion">
              + 从当前版本创建新版本
            </button>
          </div>
        </div>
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
      <span v-if="version.cookingTime !== null" class="meta-item">
        烹饪时间：{{ version.cookingTime }} 分钟
      </span>
      <span v-if="version.difficulty" class="meta-item">
        难度：{{ DIFFICULTY_LABELS[version.difficulty] }}
      </span>
      <span class="meta-item meta-count">做过 {{ attempts.length }} 次</span>
    </div>

    <div v-if="version.tags.length > 0" class="tag-list">
      <span v-for="tag in version.tags" :key="tag" class="tag-chip">{{ tag }}</span>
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
          ⭐ {{ col.name }}{{ isInCollection(col.id) ? ' ✓' : '' }}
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
            <span class="step-text">{{ step.description }}</span>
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
          placeholder="叙述（可选）：发生什么、哪里失败、下次怎么改…"
          class="attempt-narrative-input"
          rows="2"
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
              <button
                v-if="editingId !== attempt.id"
                class="btn-edit-narrative"
                @click="startEdit(attempt)"
              >
                编辑
              </button>
              <button v-else class="btn-edit-narrative" @click="cancelEdit">取消</button>
              <button
                v-if="editingId !== attempt.id"
                class="btn-edit-narrative btn-delete-attempt"
                @click="confirmDelete(attempt)"
              >
                删除
              </button>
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
              rows="2"
            ></textarea>
            <ImageInput v-model="editingImages" kind="attempt" label="成品照" @preview="emit('previewImage', $event)" />
            <button class="btn-save-narrative" @click="saveEdit">保存</button>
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
  padding: 16px;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.btn-back {
  background: none;
  border: none;
  font-size: 16px;
  cursor: pointer;
  color: #666;
  padding: 4px 8px;
}

.header-actions {
  display: flex;
  gap: 8px;
}

.btn-action {
  background: none;
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 4px 16px;
  font-size: 14px;
  cursor: pointer;
  color: #333;
}

.btn-action:hover {
  border-color: #1976d2;
  color: #1976d2;
}

.btn-delete {
  color: #d32f2f;
  border-color: #ddd;
}

.btn-delete:hover {
  border-color: #d32f2f;
  color: #d32f2f;
}

/* ── 版本弹层 ── */
.version-wrapper {
  position: relative;
}

.btn-version {
  color: #888;
}

.btn-version-active {
  color: #1976d2;
  border-color: #90caf9;
  font-weight: 500;
}

.version-panel {
  position: absolute;
  top: 100%;
  right: 0;
  margin-top: 4px;
  background: #fff;
  border: 1px solid #e0e0e0;
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
  min-width: 240px;
  z-index: 50;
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
}

.version-item:hover {
  background: #f5f5f5;
}

.version-item-current {
  background: #e3f2fd;
}

.version-item-current:hover {
  background: #e3f2fd;
}

.version-tag {
  font-weight: 500;
  font-size: 14px;
  color: #333;
  min-width: 28px;
}

.version-date {
  font-size: 13px;
  color: #888;
  flex: 1;
}

.version-current-mark {
  font-size: 12px;
  color: #1976d2;
  font-weight: 600;
}

.btn-delete-version {
  background: none;
  border: none;
  font-size: 12px;
  color: #e53935;
  cursor: pointer;
  padding: 2px 6px;
}

.btn-delete-version:hover {
  text-decoration: underline;
}

.btn-new-version {
  display: block;
  width: 100%;
  background: none;
  border: none;
  border-top: 1px solid #eee;
  padding: 10px 12px;
  font-size: 14px;
  color: #1976d2;
  cursor: pointer;
  text-align: left;
}

.btn-new-version:hover {
  background: #f5f5f5;
}

.detail-title {
  font-size: 24px;
  margin: 0 0 4px;
}

.detail-description {
  color: #666;
  margin: 0 0 12px;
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
  border-radius: 8px;
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}

.meta-item {
  font-size: 14px;
  color: #555;
  background: #f5f5f5;
  padding: 2px 10px;
  border-radius: 4px;
}

.meta-count {
  background: #e3f2fd;
  color: #1565c0;
  font-weight: 500;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 20px;
}

.tag-chip {
  background: #e3f2fd;
  color: #1565c0;
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 13px;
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
  color: #555;
  padding-top: 4px;
}

.collection-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.collection-chip {
  background: #f5f5f5;
  color: #555;
  border: 1px solid #e0e0e0;
  border-radius: 14px;
  padding: 4px 12px;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
}

.collection-chip:hover {
  border-color: #1976d2;
  color: #1976d2;
}

.collection-chip.active {
  background: #fff3e0;
  color: #e65100;
  border-color: #ffb74d;
}

.section {
  margin-bottom: 24px;
}

.section-title {
  font-size: 17px;
  font-weight: 600;
  margin: 0 0 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid #eee;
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
  padding: 6px 0;
  font-size: 15px;
}

.ing-name {
  font-weight: 500;
}

.ing-amount {
  color: #666;
}

.ing-optional {
  font-size: 12px;
  color: #999;
  background: #f0f0f0;
  padding: 1px 6px;
  border-radius: 3px;
}

.step-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.step-item {
  padding: 8px 0;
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
  min-width: 24px;
  height: 24px;
  background: #1976d2;
  color: #fff;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}

.step-text {
  padding-top: 2px;
  line-height: 1.5;
}

.step-images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-top: 8px;
  margin-left: 36px;
}

.step-image {
  width: 120px;
  height: 90px;
  border-radius: 6px;
}

.note-text {
  font-size: 14px;
  color: #555;
  line-height: 1.6;
  white-space: pre-wrap;
  margin: 0;
}

/* ── 烹饪记录 ── */

.attempt-form {
  background: #fafafa;
  border: 1px solid #eee;
  border-radius: 8px;
  padding: 12px;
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
  color: #555;
  white-space: nowrap;
}

.attempt-date-input {
  padding: 6px 10px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 14px;
  font-family: inherit;
}

.attempt-date-input:focus {
  outline: none;
  border-color: #1976d2;
}

.attempt-narrative-input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
  box-sizing: border-box;
}

.attempt-narrative-input:focus {
  outline: none;
  border-color: #1976d2;
}

.btn-record {
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 8px 20px;
  font-size: 14px;
  cursor: pointer;
  margin-top: 8px;
}

.btn-record:hover {
  background: #1565c0;
}

.empty-attempts {
  color: #aaa;
  font-size: 14px;
  text-align: center;
  padding: 16px 0;
}

.attempt-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.attempt-item {
  padding: 12px 0;
  border-bottom: 1px solid #f0f0f0;
}

.attempt-item:last-child {
  border-bottom: none;
}

.attempt-item-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.attempt-item-actions {
  display: flex;
  gap: 4px;
}

.attempt-date {
  font-size: 14px;
  font-weight: 500;
  color: #333;
}

.btn-edit-narrative {
  background: none;
  border: none;
  font-size: 13px;
  color: #1976d2;
  cursor: pointer;
  padding: 2px 8px;
}

.btn-edit-narrative:hover {
  text-decoration: underline;
}

.btn-delete-attempt {
  color: #e53935;
}

.attempt-narrative {
  font-size: 14px;
  color: #555;
  line-height: 1.5;
  margin: 0;
  white-space: pre-wrap;
}

.narrative-empty {
  color: #bbb;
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
  border-radius: 6px;
}

.attempt-edit-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.btn-save-narrative {
  align-self: flex-start;
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 6px 16px;
  font-size: 13px;
  cursor: pointer;
}

.btn-save-narrative:hover {
  background: #1565c0;
}
</style>
