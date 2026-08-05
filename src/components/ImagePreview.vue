<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'

const visible = ref(false)
const src = ref<string | null>(null)
const scale = ref(1)

function open(url: string) {
  src.value = url
  scale.value = 1
  visible.value = true
}

function close() {
  visible.value = false
  src.value = null
}

function onWheel(e: WheelEvent) {
  e.preventDefault()
  const delta = e.deltaY > 0 ? -0.15 : 0.15
  scale.value = Math.min(5, Math.max(0.3, scale.value + delta))
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && visible.value) close()
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

// 暴露给全局调用
defineExpose({ open, close })
</script>

<template>
  <Teleport to="body">
    <div v-if="visible" class="image-preview-overlay" @click="close">
      <img
        v-if="src"
        :src="src"
        :style="{ transform: `scale(${scale})` }"
        class="preview-image"
        @click.stop
        @wheel="onWheel"
      />
      <div class="preview-hint">点击空白关闭 · 滚轮缩放</div>
    </div>
  </Teleport>
</template>

<style scoped>
.image-preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.9);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

.preview-image {
  max-width: 90vw;
  max-height: 90vh;
  object-fit: contain;
  transition: transform 0.1s ease-out;
  cursor: grab;
}

.preview-hint {
  position: absolute;
  bottom: 20px;
  color: rgba(255, 255, 255, 0.5);
  font-size: 13px;
}
</style>
