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
  // 上限 1：放大不超过原始显示尺寸（已 contain 在屏幕内），避免溢出全屏
  scale.value = Math.min(1, Math.max(0.3, scale.value + delta))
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
    <Transition name="preview">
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
    </Transition>
  </Teleport>
</template>

<style scoped>
.image-preview-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.92);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
}

/* overlay 淡入淡出 */
.preview-enter-active {
  transition: opacity 300ms var(--ease-out);
}
.preview-leave-active {
  transition: opacity 250ms var(--ease-in-out);
}
.preview-enter-from,
.preview-leave-to {
  opacity: 0;
}

.preview-image {
  max-width: 90vw;
  max-height: 90vh;
  object-fit: contain;
  border-radius: var(--radius-md);
  transition: transform 0.1s var(--ease-out);
  cursor: grab;
  animation: previewImageIn 350ms var(--ease-spring);
}

@keyframes previewImageIn {
  from { opacity: 0; transform: scale(0.9); }
  to { opacity: 1; transform: scale(1); }
}

.preview-hint {
  position: absolute;
  bottom: 20px;
  color: rgba(245, 240, 232, 0.5);
  font-size: 13px;
}

@media (prefers-reduced-motion: reduce) {
  .preview-image {
    animation: none !important;
  }
  .preview-enter-active,
  .preview-leave-active {
    transition-duration: 100ms !important;
  }
}
</style>
