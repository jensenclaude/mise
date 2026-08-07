<script setup lang="ts">
import { ref } from 'vue'
import { processImage } from '../image-pipeline'
import { generateId } from '../domain/utils'
import type { ImageKind } from '../domain/image-utils'
import type { DraftImage } from '../domain/recipe-service'

const props = defineProps<{
  modelValue: DraftImage[]
  kind: ImageKind
  label?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [DraftImage[]]
  remove: [DraftImage]
  preview: [url: string]
}>()

const processing = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)

async function onFileChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  processing.value = true
  try {
    const webpBlob = await processImage(file, props.kind)
    const draft: DraftImage = {
      id: generateId(),
      newBlob: webpBlob,
      previewUrl: URL.createObjectURL(webpBlob),
    }
    emit('update:modelValue', [...props.modelValue, draft])
  } catch (err) {
    console.error('图片处理失败:', err)
  } finally {
    processing.value = false
    input.value = ''
  }
}

function removeImage(img: DraftImage) {
  emit('remove', img)
  emit('update:modelValue', props.modelValue.filter((d) => d.id !== img.id))
}
</script>

<template>
  <div class="image-input">
    <div class="label" v-if="label">{{ label }}</div>
    <div class="images">
      <div v-for="img in modelValue" :key="img.id" class="thumb">
        <img :src="img.previewUrl" @click="img.previewUrl && emit('preview', img.previewUrl)" />
        <button type="button" class="remove" @click="removeImage(img)">✕</button>
      </div>
      <button type="button" class="add" :disabled="processing" @click="fileInput?.click()">
        <span v-if="processing" class="spinner">⏳</span>
        <span v-else>＋</span>
      </button>
    </div>
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      class="file-input"
      @change="onFileChange"
    />
  </div>
</template>

<style scoped>
.image-input {
  margin: 8px 0;
}
.label {
  font-size: 13px;
  color: var(--text-secondary);
  margin-bottom: 4px;
}
.images {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.thumb {
  position: relative;
  width: 80px;
  height: 80px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--bg-surface);
  transition: transform var(--dur-fast) var(--ease-out);
}
.thumb:hover {
  transform: scale(1.05);
}
.thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  cursor: pointer;
}
.remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: rgba(0,0,0,0.65);
  color: #fff;
  font-size: 11px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.remove:hover {
  background: var(--danger);
}
.add {
  width: 80px;
  height: 80px;
  border: 1px dashed var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  font-size: 24px;
  color: var(--text-muted);
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: inherit;
  transition: border-color var(--dur-fast) var(--ease-out),
              color var(--dur-fast) var(--ease-out),
              background var(--dur-fast) var(--ease-out);
}
.add:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
  background: var(--bg-hover);
}
.add:disabled {
  cursor: wait;
  opacity: 0.7;
}
.spinner {
  font-size: 18px;
  display: inline-block;
  animation: spin 1s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}
.file-input {
  display: none;
}

@media (prefers-reduced-motion: reduce) {
  .thumb,
  .spinner {
    transition: none !important;
    animation: none !important;
  }
}
</style>
