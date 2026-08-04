<script setup lang="ts">
import { ref, watch, computed, onUnmounted } from 'vue'
import type { Ingredient, Step, Classification } from '../db'
import type { RecipeFormData, Difficulty } from '../domain/recipe-service'
import { DIFFICULTY_LABELS } from '../domain/recipe-service'

const props = defineProps<{
  mode: 'create' | 'edit'
  initialData?: RecipeFormData
  classifications: Classification[]
  existingTags: string[]
}>()

const emit = defineEmits<{
  submit: [data: RecipeFormData]
  change: [data: RecipeFormData]
  back: []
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
  }
}

const form = ref<RecipeFormData>(props.initialData ? { ...props.initialData } : emptyForm())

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
}

function removeStep(index: number) {
  form.value.steps.splice(index, 1)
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

// ── 提交 ─────────────────────────────────────────────────

/** 将空串归一化为 null，保持与 RecipeVersion 类型声明一致。
 *  同时深拷贝剥掉 Vue reactive Proxy——表单值里的 ingredients/steps 是
 *  响应式对象，直接传给 IndexedDB 会触发 DataCloneError（Proxy 不可克隆）。 */
function normalizeFormData(data: RecipeFormData): RecipeFormData {
  return {
    ...data,
    description: data.description === '' ? null : data.description,
    note: data.note === '' ? null : data.note,
    // v-model.number 清空后产出 ''，运行时类型与声明不符，用 typeof 守卫归一化
    cookingTime: typeof data.cookingTime === 'number' ? data.cookingTime : null,
  }
}

/** 深拷贝表单数据为纯对象，剥掉 Vue 响应式 Proxy，使其可被 IndexedDB 克隆。 */
function toPlainData(data: RecipeFormData): RecipeFormData {
  return JSON.parse(JSON.stringify(normalizeFormData(data)))
}

function handleSubmit() {
  if (!form.value.title.trim()) return
  emit('submit', toPlainData({ ...form.value }))
}

// ── 自动保存（编辑模式，防抖 500ms）─────────────────────

let debounceTimer: ReturnType<typeof setTimeout> | null = null

watch(
  form,
  () => {
    if (props.mode !== 'edit') return
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      emit('change', toPlainData({ ...form.value }))
    }, 500)
  },
  { deep: true },
)

onUnmounted(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<template>
  <div class="recipe-form">
    <div class="form-header">
      <button class="btn-back" @click="emit('back')">← 返回</button>
      <h2>{{ mode === 'create' ? '新建菜谱' : '编辑菜谱' }}</h2>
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
      <select v-model="form.classificationId" class="select-input">
        <option :value="null">未分类</option>
        <option v-for="c in classifications" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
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
      <div v-for="(step, i) in form.steps" :key="i" class="step-row">
        <span class="step-order">{{ i + 1 }}.</span>
        <textarea
          v-model="step.description"
          placeholder="步骤描述"
          class="step-description"
          rows="2"
        ></textarea>
        <button class="btn-remove" @click="removeStep(i)">✕</button>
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

    <!-- 操作按钮 -->
    <div class="form-actions">
      <button v-if="mode === 'create'" class="btn-primary" :disabled="!form.title.trim()" @click="handleSubmit">
        创建
      </button>
      <span v-else class="auto-save-hint">编辑自动保存</span>
    </div>
  </div>
</template>

<style scoped>
.recipe-form {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px;
}

.form-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
}

.form-header h2 {
  margin: 0;
  font-size: 20px;
}

.btn-back {
  background: none;
  border: none;
  font-size: 16px;
  cursor: pointer;
  color: #666;
  padding: 4px 8px;
}

.field {
  margin-bottom: 20px;
}

.field-label {
  display: block;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 6px;
  color: #333;
}

.required {
  color: #d32f2f;
}

.text-input,
.select-input,
.textarea-input {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 15px;
  box-sizing: border-box;
  font-family: inherit;
}

.text-input:focus,
.select-input:focus,
.textarea-input:focus {
  outline: none;
  border-color: #1976d2;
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
}

.ingredient-row .text-input {
  padding: 6px 10px;
  font-size: 14px;
}

.step-row {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 8px;
}

.step-order {
  font-weight: 600;
  color: #666;
  min-width: 24px;
  padding-top: 6px;
}

.step-description {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 14px;
  font-family: inherit;
  resize: vertical;
}

.step-description:focus {
  outline: none;
  border-color: #1976d2;
}

.btn-remove {
  background: none;
  border: none;
  color: #999;
  cursor: pointer;
  font-size: 16px;
  padding: 4px 8px;
}

.btn-remove:hover {
  color: #d32f2f;
}

.btn-add {
  background: none;
  border: 1px dashed #bbb;
  border-radius: 6px;
  padding: 6px 16px;
  font-size: 14px;
  color: #666;
  cursor: pointer;
}

.btn-add:hover {
  border-color: #1976d2;
  color: #1976d2;
}

.empty-hint {
  color: #aaa;
  font-size: 14px;
  margin-bottom: 8px;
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
  background: #e3f2fd;
  color: #1565c0;
  padding: 4px 10px;
  border-radius: 12px;
  font-size: 13px;
}

.tag-remove {
  background: none;
  border: none;
  color: #1565c0;
  cursor: pointer;
  font-size: 12px;
  padding: 0;
  line-height: 1;
}

.tag-suggestions {
  list-style: none;
  margin: 4px 0 0;
  padding: 4px 0;
  border: 1px solid #ddd;
  border-radius: 6px;
  background: #fff;
  position: relative;
  z-index: 10;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
}

.tag-suggestions li {
  padding: 6px 12px;
  cursor: pointer;
  font-size: 14px;
}

.tag-suggestions li:hover {
  background: #f5f5f5;
}

.form-actions {
  margin-top: 24px;
}

.btn-primary {
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 10px 32px;
  font-size: 16px;
  cursor: pointer;
}

.btn-primary:disabled {
  background: #bbb;
  cursor: not-allowed;
}

.auto-save-hint {
  color: #888;
  font-size: 14px;
}
</style>
