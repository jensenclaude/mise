<script setup lang="ts">
import { ref } from 'vue'
import { processImage } from '../image-pipeline'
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
      id: crypto.randomUUID(),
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
  color: #666;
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
  border-radius: 6px;
  overflow: hidden;
  background: #f5f5f5;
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
  background: rgba(0,0,0,0.6);
  color: #fff;
  font-size: 11px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.add {
  width: 80px;
  height: 80px;
  border: 1px dashed #ccc;
  border-radius: 6px;
  background: #fafafa;
  font-size: 24px;
  color: #999;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}
.add:disabled {
  cursor: wait;
}
.spinner {
  font-size: 18px;
}
.file-input {
  display: none;
}
</style>
