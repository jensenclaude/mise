<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import type { Ingredient, Step, Classification } from '../db'
import type { RecipeFormData, Difficulty, DraftImage } from '../domain/recipe-service'
import { DIFFICULTY_LABELS } from '../domain/recipe-service'
import type { Repository } from '../domain/repository'
import { getImageUrl } from '../image-cache'
import ImageInput from './ImageInput.vue'
import ClassificationTreeSelect from './ClassificationTreeSelect.vue'

const props = defineProps<{
  mode: 'create' | 'edit'
  initialData?: RecipeFormData
  classifications: Classification[]
  existingTags: string[]
  repo: Repository
  defaultClassificationId?: string | null
}>()

const emit = defineEmits<{
  submit: [data: RecipeFormData]
  back: []
  cancel: []
  previewImage: [url: string]
}>()

// ── 难度枚举 ─────────────────────────────────────────────

const DIFFICULTY_OPTIONS: { value: Difficulty; label: string }[] = (
  Object.entries(DIFFICULTY_LABELS) as [Difficulty, string][]
).map(([value, label]) => ({ value, label }))

// ── 表单状态 ─────────────────────────────────────────────

function emptyForm(): RecipeFormData {
  return {
    title: '',
    description: null,
    ingredients: [],
    steps: [],
    classificationId: null,
    tags: [],
    cookingTime: null,
    difficulty: null,
    note: null,
    coverImages: [],
    stepImages: [],
  }
}

const form = ref<RecipeFormData>(
  props.initialData
    ? { ...props.initialData }
    : { ...emptyForm(), classificationId: props.defaultClassificationId ?? null },
)

// ── 图片草稿状态 ─────────────────────────────────────────

const coverImages = ref<DraftImage[]>(props.initialData?.coverImages ?? [])
const stepImages = ref<DraftImage[][]>(
  props.initialData
    ? props.initialData.stepImages
    : [],
)

// 编辑模式：从 initialData 初始化已有图片的 previewUrl
// （此时 existing 图片需要通过 getImageUrl 拿到预览 URL）
onMounted(async () => {
  if (props.mode === 'edit' && props.initialData) {
    // 封面图预览
    for (const img of coverImages.value) {
      if (img.existing && !img.newBlob) {
        const url = await getImageUrl(props.repo, img.existing.assetId)
        if (url) img.previewUrl = url
      }
    }
    // 步骤图预览
    for (const stepImgs of stepImages.value) {
      for (const img of stepImgs) {
        if (img.existing && !img.newBlob) {
          const url = await getImageUrl(props.repo, img.existing.assetId)
          if (url) img.previewUrl = url
        }
      }
    }
  }
})

// ── 食材行操作 ───────────────────────────────────────────

function addIngredient() {
  form.value.ingredients.push({ name: '', amount: null, unit: null, optional: false })
}

function removeIngredient(index: number) {
  form.value.ingredients.splice(index, 1)
}

// ── 步骤行操作 ───────────────────────────────────────────

function addStep() {
  form.value.steps.push({ order: form.value.steps.length + 1, description: '', duration: null, imageRefs: [] })
  stepImages.value.push([])
}

function removeStep(index: number) {
  form.value.steps.splice(index, 1)
  stepImages.value.splice(index, 1)
  // 重新编号
  form.value.steps.forEach((s, i) => (s.order = i + 1))
}

// ── 标签输入 ─────────────────────────────────────────────

const tagInput = ref('')
const showTagSuggestions = ref(false)

const tagSuggestions = computed(() => {
  const q = tagInput.value.trim().toLowerCase()
  if (!q) return []
  return props.existingTags
    .filter((t) => t.toLowerCase().includes(q) && !form.value.tags.includes(t))
    .slice(0, 5)
})

function addTag(tag: string) {
  const trimmed = tag.trim()
  if (trimmed && !form.value.tags.includes(trimmed)) {
    form.value.tags.push(trimmed)
  }
  tagInput.value = ''
  showTagSuggestions.value = false
}

function removeTag(index: number) {
  form.value.tags.splice(index, 1)
}

function onTagInputKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    if (tagInput.value.trim()) {
      addTag(tagInput.value)
    }
  } else if (e.key === 'Backspace' && !tagInput.value && form.value.tags.length > 0) {
    form.value.tags.pop()
  }
}

function onTagInputBlur() {
  setTimeout(() => {
    showTagSuggestions.value = false
  }, 200)
}

// ── beforeunload 拦截 ───────────────────────────────────
// 编辑模式无返回按钮，必须保存或取消才能离开。刷新/关闭页面也拦截。

function beforeUnloadHandler(e: BeforeUnloadEvent) {
  if (props.mode === 'edit') {
    e.preventDefault()
    e.returnValue = ''
  }
}

onMounted(() => {
  window.addEventListener('beforeunload', beforeUnloadHandler)
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', beforeUnloadHandler)
})

// ── 提交 ─────────────────────────────────────────────────

/** 深拷贝表单数据为纯对象，剥掉 Vue 响应式 Proxy，使其可被 IndexedDB 克隆。
 *  不能用 JSON.parse(JSON.stringify())——会丢 Blob。不能用 structuredClone——Proxy 不可克隆。
 *  手动递归构造纯对象，Blob 直接传递（Blob 本身不是 Proxy）。 */
function toPlainData(data: RecipeFormData): RecipeFormData {
  return {
    title: data.title,
    description: data.description === '' ? null : data.description,
    ingredients: data.ingredients.map((ing) => ({
      name: ing.name,
      amount: ing.amount,
      unit: ing.unit,
      optional: ing.optional,
    })),
    steps: data.steps.map((s) => ({
      order: s.order,
      description: s.description,
      duration: s.duration,
      imageRefs: s.imageRefs.map((r) => ({ assetId: r.assetId, caption: r.caption })),
    })),
    classificationId: data.classificationId,
    tags: [...data.tags],
    cookingTime: typeof data.cookingTime === 'number' ? data.cookingTime : null,
    difficulty: data.difficulty,
    note: data.note === '' ? null : data.note,
    coverImages: data.coverImages.map((d) => ({
      id: d.id,
      newBlob: d.newBlob,
      existing: d.existing ? { assetId: d.existing.assetId, caption: d.existing.caption } : undefined,
      previewUrl: d.previewUrl,
    })),
    stepImages: data.stepImages.map((arr) => arr.map((d) => ({
      id: d.id,
      newBlob: d.newBlob,
      existing: d.existing ? { assetId: d.existing.assetId, caption: d.existing.caption } : undefined,
      previewUrl: d.previewUrl,
    }))),
  }
}

function handleSubmit() {
  if (!form.value.title.trim()) return
  const data = toPlainData({
    ...form.value,
    coverImages: coverImages.value,
    stepImages: stepImages.value,
  })
  emit('submit', data)
}
</script>

<template>
  <div class="recipe-form">
    <div class="form-header">
      <!-- 创建模式：返回按钮；编辑模式：无返回，必须保存或取消 -->
      <button v-if="mode === 'create'" class="btn-back" @click="emit('back')">← 返回</button>
      <h2>{{ mode === 'create' ? '新建菜谱' : '编辑菜谱' }}</h2>
      <!-- 编辑模式：保存 + 取消，在 header 右上角 -->
      <div v-if="mode === 'edit'" class="header-actions">
        <button class="btn-action btn-cancel" @click="emit('cancel')">取消</button>
        <button
          class="btn-action btn-primary"
          :disabled="!form.title.trim()"
          @click="handleSubmit"
        >
          保存
        </button>
      </div>
    </div>

    <!-- 菜名 -->
    <div class="field">
      <label class="field-label">菜名 <span class="required">*</span></label>
      <input
        v-model="form.title"
        type="text"
        placeholder="如：番茄炒蛋"
        class="text-input"
      />
    </div>

    <!-- 描述 -->
    <div class="field">
      <label class="field-label">简短描述</label>
      <input
        v-model="form.description"
        type="text"
        placeholder="可选"
        class="text-input"
      />
    </div>

    <!-- 分类 -->
    <div class="field">
      <label class="field-label">分类</label>
      <ClassificationTreeSelect
        v-model="form.classificationId"
        :classifications="classifications"
      />
    </div>

    <!-- 封面图 -->
    <div class="field">
      <ImageInput v-model="coverImages" kind="cover" label="封面图" @preview="emit('previewImage', $event)" />
    </div>

    <!-- 食材 -->
    <div class="field">
      <label class="field-label">食材</label>
      <div v-if="form.ingredients.length === 0" class="empty-hint">还没有食材</div>
      <div v-for="(ing, i) in form.ingredients" :key="i" class="ingredient-row">
        <input v-model="ing.name" type="text" placeholder="食材名" class="ing-name" />
        <input v-model="ing.amount" type="text" placeholder="用量" class="ing-amount" />
        <input v-model="ing.unit" type="text" placeholder="单位" class="ing-unit" />
        <label class="ing-optional">
          <input v-model="ing.optional" type="checkbox" /> 可选
        </label>
        <button class="btn-remove" @click="removeIngredient(i)">✕</button>
      </div>
      <button class="btn-add" @click="addIngredient">+ 添加食材</button>
    </div>

    <!-- 步骤 -->
    <div class="field">
      <label class="field-label">步骤</label>
      <div v-if="form.steps.length === 0" class="empty-hint">还没有步骤</div>
      <div v-for="(step, i) in form.steps" :key="i" class="step-block">
        <div class="step-row">
          <span class="step-order">{{ i + 1 }}.</span>
          <textarea
            v-model="step.description"
            placeholder="步骤描述"
            class="step-description"
            rows="2"
          ></textarea>
          <button class="btn-remove" @click="removeStep(i)">✕</button>
        </div>
        <ImageInput v-model="stepImages[i]" kind="step" label="步骤图" @preview="emit('previewImage', $event)" />
      </div>
      <button class="btn-add" @click="addStep">+ 添加步骤</button>
    </div>

    <!-- 标签 -->
    <div class="field">
      <label class="field-label">标签</label>
      <div class="tag-list">
        <span v-for="(tag, i) in form.tags" :key="i" class="tag-chip">
          {{ tag }}
          <button class="tag-remove" @click="removeTag(i)">✕</button>
        </span>
      </div>
      <input
        v-model="tagInput"
        type="text"
        placeholder="输入标签后回车"
        class="text-input"
        @keydown="onTagInputKeydown"
        @focus="showTagSuggestions = true"
        @blur="onTagInputBlur"
      />
      <ul v-if="showTagSuggestions && tagSuggestions.length > 0" class="tag-suggestions">
        <li v-for="s in tagSuggestions" :key="s" @mousedown.prevent="addTag(s)">{{ s }}</li>
      </ul>
    </div>

    <!-- 烹饪时间 -->
    <div class="field">
      <label class="field-label">烹饪时间（分钟）</label>
      <input
        v-model.number="form.cookingTime"
        type="number"
        min="0"
        placeholder="可选"
        class="text-input"
      />
    </div>

    <!-- 难度 -->
    <div class="field">
      <label class="field-label">难度</label>
      <select v-model="form.difficulty" class="select-input">
        <option :value="null">未设置</option>
        <option v-for="opt in DIFFICULTY_OPTIONS" :key="opt.value" :value="opt.value">
          {{ opt.label }}
        </option>
      </select>
    </div>

    <!-- 备注 -->
    <div class="field">
      <label class="field-label">备注</label>
      <textarea
        v-model="form.note"
        placeholder="菜品特点、注意事项等"
        class="textarea-input"
        rows="3"
      ></textarea>
    </div>

    <!-- 操作按钮（仅创建模式在底部；编辑模式的保存按钮在 header 右上角） -->
    <div v-if="mode === 'create'" class="form-actions">
      <button class="btn-primary" :disabled="!form.title.trim()" @click="handleSubmit">
        创建
      </button>
    </div>
  </div>
</template>

<style scoped>
.recipe-form {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px 0;
}

.form-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}

.form-header h2 {
  margin: 0;
  font-size: 22px;
  flex: 1;
  font-family: var(--font-display);
  color: var(--text-primary);
}

.header-actions {
  margin-left: auto;
  display: flex;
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

.field {
  margin-bottom: 20px;
}

.field-label {
  display: block;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 6px;
  color: var(--text-secondary);
}

.required {
  color: var(--danger);
}

.text-input,
.select-input,
.textarea-input {
  width: 100%;
  padding: 8px 12px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font-size: 15px;
  box-sizing: border-box;
  font-family: inherit;
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.text-input::placeholder,
.textarea-input::placeholder {
  color: var(--text-muted);
}

.text-input:focus,
.select-input:focus,
.textarea-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px rgba(76, 175, 80, 0.15);
}

.select-input {
  appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--text-muted) 50%),
                    linear-gradient(135deg, var(--text-muted) 50%, transparent 50%);
  background-position: calc(100% - 16px) center, calc(100% - 11px) center;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
  padding-right: 32px;
}

.select-input option {
  background: var(--bg-elevated);
  color: var(--text-primary);
}

.textarea-input {
  resize: vertical;
}

.ingredient-row {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-bottom: 8px;
  flex-wrap: wrap;
  background: var(--bg-elevated);
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
}

.ing-name {
  flex: 2;
  min-width: 100px;
}

.ing-amount {
  flex: 1;
  min-width: 60px;
}

.ing-unit {
  flex: 1;
  min-width: 60px;
}

.ing-optional {
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  color: var(--text-secondary);
}

.ingredient-row .text-input,
.ingredient-row input[type="text"] {
  padding: 6px 10px;
  font-size: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  color: var(--text-primary);
  font-family: var(--font-body);
  transition: border-color var(--dur-fast), box-shadow var(--dur-fast);
}
.ingredient-row input[type="text"]:focus {
  outline: none;
  border-color: var(--accent-primary);
  box-shadow: 0 0 0 2px rgba(76, 175, 80, 0.15);
}
.ingredient-row input[type="checkbox"] {
  appearance: none;
  -webkit-appearance: none;
  width: 16px;
  height: 16px;
  border: 1.5px solid var(--border-default);
  border-radius: 4px;
  background: var(--bg-surface);
  cursor: pointer;
  position: relative;
  transition: all var(--dur-fast);
}
.ingredient-row input[type="checkbox"]:checked {
  background: var(--accent-primary);
  border-color: var(--accent-primary);
}
.ingredient-row input[type="checkbox"]:checked::after {
  content: '';
  position: absolute;
  left: 4px;
  top: 1px;
  width: 5px;
  height: 9px;
  border: solid #161622;
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.step-block {
  margin-bottom: 12px;
  padding: 10px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
}

.step-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 4px;
}

.step-order {
  font-weight: 600;
  color: var(--accent-primary);
  min-width: 24px;
  padding-top: 6px;
  font-family: var(--font-display);
  font-size: 16px;
}

.step-description {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
  background: var(--bg-base);
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.step-description:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px rgba(76, 175, 80, 0.15);
}

.step-description::placeholder {
  color: var(--text-muted);
}

.btn-remove {
  background: none;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 16px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
}

.btn-remove:hover {
  color: var(--danger);
  background: rgba(229, 115, 115, 0.1);
}

.btn-add {
  background: none;
  border: 1px dashed var(--border-default);
  border-radius: var(--radius-full);
  padding: 6px 16px;
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  font-family: inherit;
}

.btn-add:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.empty-hint {
  color: var(--text-muted);
  font-size: 14px;
  margin-bottom: 8px;
  font-style: italic;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: var(--bg-surface);
  color: var(--accent-warm);
  padding: 3px 10px;
  border-radius: var(--radius-full);
  font-size: 13px;
  border: 1px solid var(--border-subtle);
}

.tag-remove {
  background: none;
  border: none;
  color: var(--accent-warm);
  cursor: pointer;
  font-size: 12px;
  padding: 0;
  line-height: 1;
  opacity: 0.7;
}

.tag-remove:hover {
  opacity: 1;
  color: var(--danger);
}

.tag-suggestions {
  list-style: none;
  margin: 4px 0 0;
  padding: 4px 0;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  position: relative;
  z-index: 10;
  box-shadow: var(--shadow-md);
}

.tag-suggestions li {
  padding: 6px 12px;
  cursor: pointer;
  font-size: 14px;
  color: var(--text-primary);
}

.tag-suggestions li:hover {
  background: var(--bg-hover);
  color: var(--accent-primary);
}

.form-actions {
  margin-top: 24px;
}

.btn-primary {
  background: var(--accent-primary);
  color: var(--bg-base);
  border: none;
  border-radius: var(--radius-full);
  padding: 10px 32px;
  font-size: 16px;
  cursor: pointer;
  font-weight: 600;
  font-family: inherit;
  box-shadow: var(--shadow-sm);
}

.btn-primary:hover {
  background: var(--accent-primary-dim);
  box-shadow: var(--shadow-md);
}

.btn-primary:disabled {
  background: var(--bg-surface);
  color: var(--text-muted);
  cursor: not-allowed;
  box-shadow: none;
}

.header-actions .btn-primary {
  padding: 6px 18px;
  font-size: 14px;
}

.header-actions .btn-cancel {
  background: var(--bg-elevated);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 6px 18px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
}

.header-actions .btn-cancel:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
</style>
