<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { SORT_KEY_LABELS, SORT_KEYS, type SortConfig, type SortKey } from '../domain/search-service'

const props = defineProps<{
  sortConfig: SortConfig
}>()

const emit = defineEmits<{
  'update:sortConfig': [value: SortConfig]
}>()

const showSortKeyMenu = ref(false)

function toggleSortKeyMenu() {
  showSortKeyMenu.value = !showSortKeyMenu.value
}

function selectSortKey(key: SortKey) {
  showSortKeyMenu.value = false
  emit('update:sortConfig', { ...props.sortConfig, key })
}

function toggleSortDirection() {
  emit('update:sortConfig', {
    ...props.sortConfig,
    direction: props.sortConfig.direction === 'asc' ? 'desc' : 'asc',
  })
}

/** 点击空白关闭排序键菜单 */
function onOutsideClick(e: MouseEvent) {
  const el = e.target as HTMLElement
  if (!el.closest('.sort-key-wrapper')) {
    showSortKeyMenu.value = false
  }
}

onMounted(() => document.addEventListener('click', onOutsideClick))
onUnmounted(() => document.removeEventListener('click', onOutsideClick))
</script>

<template>
  <div class="sort-bar">
    <div class="sort-key-wrapper" @click.stop>
      <button class="sort-key-btn" @click="toggleSortKeyMenu">
        {{ SORT_KEY_LABELS[sortConfig.key] }} <span class="caret">▼</span>
      </button>
      <div v-if="showSortKeyMenu" class="sort-key-dropdown">
        <button
          v-for="key in SORT_KEYS"
          :key="key"
          class="sort-key-option"
          :class="{ active: sortConfig.key === key }"
          @click="selectSortKey(key)"
        >
          {{ SORT_KEY_LABELS[key] }}
        </button>
      </div>
    </div>
    <button
      class="sort-dir-btn"
      :title="sortConfig.direction === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
      @click="toggleSortDirection"
    >
      {{ sortConfig.direction === 'asc' ? '↑' : '↓' }}
    </button>
  </div>
</template>

<style scoped>
.sort-bar {
  display: flex;
  gap: 6px;
  align-items: center;
}

.sort-key-wrapper {
  position: relative;
}

.sort-key-btn {
  padding: 10px 12px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
}

.sort-key-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.caret {
  font-size: 10px;
  opacity: 0.7;
  margin-left: 2px;
}

.sort-key-dropdown {
  position: absolute;
  right: 0;
  top: 100%;
  margin-top: 4px;
  background: var(--bg-surface);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md);
  z-index: 60;
  min-width: 120px;
  overflow: hidden;
  transform-origin: top right;
  animation: dropdownIn 200ms var(--ease-out);
}

@keyframes dropdownIn {
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
}

.sort-key-option {
  display: block;
  width: 100%;
  padding: 8px 16px;
  background: none;
  border: none;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
  color: var(--text-primary);
}

.sort-key-option:hover {
  background: var(--bg-hover);
}

.sort-key-option.active {
  color: var(--accent-primary);
  font-weight: 600;
}

.sort-dir-btn {
  padding: 10px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 16px;
  color: var(--text-secondary);
  cursor: pointer;
  font-family: inherit;
}

.sort-dir-btn:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}
</style>
