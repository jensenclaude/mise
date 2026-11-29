<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { parseRecipeImport, type RecipeImport } from '../domain/recipe-import'

const emit = defineEmits<{
  close: []
  chooseFile: []
  importRecipe: [recipe: RecipeImport]
}>()

const dialog = ref<HTMLDialogElement | null>(null)
const text = ref('')
const error = ref('')
const reading = ref(false)

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())

function chooseFile() {
  dialog.value?.close()
  emit('chooseFile')
}

function readRecipe() {
  try {
    emit('importRecipe', parseRecipeImport(text.value))
  } catch (e) {
    error.value = e instanceof Error ? e.message : '无法识别菜谱 JSON'
  }
}

async function readClipboard() {
  if (reading.value) return
  reading.value = true
  error.value = ''
  try {
    const clipboardText = await navigator.clipboard.readText()
    if (!dialog.value?.open) return
    if (!clipboardText.trim()) {
      error.value = '剪贴板没有可读的文本，请先复制菜谱 JSON。'
      return
    }
    text.value = clipboardText
    readRecipe()
  } catch {
    if (dialog.value?.open) error.value = '无法读取剪贴板，请手动粘贴菜谱 JSON。'
  } finally {
    reading.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" class="recipe-import-dialog" aria-labelledby="recipe-import-title" @cancel.prevent="emit('close')">
    <form @submit.prevent="readRecipe">
      <h2 id="recipe-import-title">导入菜谱</h2>
      <div class="sources">
        <button type="button" :disabled="reading" @click="chooseFile">从文件导入</button>
        <button type="button" autofocus :disabled="reading" @click="readClipboard">
          {{ reading ? '正在读取…' : '读取剪贴板' }}
        </button>
      </div>
      <label for="recipe-import-json">或手动粘贴菜谱 JSON</label>
      <textarea id="recipe-import-json" v-model="text" rows="4" :readonly="reading" @input="error = ''"></textarea>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" @click="emit('close')">取消</button>
        <button type="submit" class="primary" :disabled="reading || !text.trim()">导入粘贴内容</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.recipe-import-dialog {
  box-sizing: border-box;
  width: min(420px, calc(100% - 32px));
  max-height: calc(100% - 32px);
  padding: 20px;
  color: var(--text-primary);
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.recipe-import-dialog::backdrop {
  background: rgba(0, 0, 0, 0.7);
}

form {
  display: grid;
  gap: 12px;
}

h2 {
  margin: 0;
  font: 600 18px var(--font-display);
}

label {
  color: var(--text-secondary);
  font-size: 14px;
}

textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 5em;
  padding: 8px;
  resize: vertical;
  color: var(--text-primary);
  background: var(--bg-base);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font: 16px monospace;
}

.sources,
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.actions {
  justify-content: flex-end;
}

button {
  padding: 8px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-surface);
  color: var(--text-primary);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.primary {
  background: var(--accent-primary);
  color: var(--bg-base);
  font-weight: 600;
}

button:disabled {
  opacity: 0.5;
  cursor: default;
}

.error {
  margin: 0;
  color: var(--danger);
  font-size: 14px;
}
</style>
