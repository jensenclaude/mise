<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, watch } from 'vue'
import type { Repository } from '../domain/repository'
import { getImageUrl } from '../image-cache'

const props = defineProps<{
  assetId: string
  repo: Repository
  alt?: string
  width?: string
  height?: string
  previewable?: boolean
}>()

const emit = defineEmits<{
  preview: [url: string]
}>()

const url = ref<string | null>(null)
const loaded = ref(false)
const error = ref(false)
let loading = false
let observer: IntersectionObserver | null = null
let el: HTMLElement | null = null

async function load() {
  if (loading || loaded.value || error.value) return // 幂等：防 observer + fallback 重复触发
  loading = true
  const u = await getImageUrl(props.repo, props.assetId)
  if (u) {
    url.value = u
    loaded.value = true
  } else {
    error.value = true
  }
  loading = false
}

function onClick() {
  if (props.previewable && url.value) {
    emit('preview', url.value)
  }
}

function setEl(node: HTMLElement | null) {
  el = node
  if (node && observer) {
    observer.observe(node)
  }
}

onMounted(() => {
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          load()
          observer?.disconnect()
          observer = null
        }
      }
    },
    { rootMargin: '50px' },
  )
  if (el) {
    observer.observe(el)
  }
  // Fallback：某些环境（headless、移动端）IntersectionObserver 可能不及时触发，
  // 短延迟后若仍未加载则直接加载。
  setTimeout(() => {
    if (!loaded.value && !error.value) {
      load()
      observer?.disconnect()
      observer = null
    }
  }, 300)
})

watch(() => props.assetId, () => {
  loaded.value = false
  error.value = false
  url.value = null
  // 重新观察
  if (el && observer) {
    observer.observe(el)
  } else if (!observer) {
    load()
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <div
    ref="setEl"
    class="lazy-image"
    :class="{ 'is-error': error, 'is-previewable': previewable }"
    :style="{ width: width ?? '120px', height: height ?? '120px' }"
    @click="onClick"
  >
    <img v-if="loaded && url" :src="url" :alt="alt ?? ''" />
    <span v-else-if="error" class="placeholder">⚠️</span>
    <span v-else class="placeholder">···</span>
  </div>
</template>

<style scoped>
.lazy-image {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg-surface);
  overflow: hidden;
  border-radius: var(--radius-sm);
}
.lazy-image.is-previewable {
  cursor: pointer;
}
.lazy-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  animation: imageFadeIn 300ms var(--ease-out);
}
@keyframes imageFadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
.placeholder {
  color: var(--text-muted);
  font-size: 14px;
  animation: placeholderBreathe 1.5s var(--ease-in-out) infinite;
}
@keyframes placeholderBreathe {
  0%, 100% { opacity: 0.3; }
  50% { opacity: 0.6; }
}
.is-error .placeholder {
  color: var(--danger);
  animation: none;
}

@media (prefers-reduced-motion: reduce) {
  .lazy-image img,
  .placeholder {
    animation: none !important;
  }
  .placeholder {
    opacity: 0.5;
  }
}
</style>
