<script setup lang="ts">
import { computed, ref, onMounted, nextTick } from 'vue'
import { matchesQuery, compareTitles, type SortOrder } from '../domain/search-service'
import type { RecipeListItem } from './RecipeList.vue'
import type { Collection } from '../db'

const props = defineProps<{
  items: RecipeListItem[]
  collections: Collection[]
  searchQuery: string
  sortOrder: SortOrder
}>()

const emit = defineEmits<{
  select: [recipeId: string]
  updateSearchQuery: [value: string]
  updateSortOrder: [value: SortOrder]
  back: []
}>()

/** 搜索结果——全库匹配菜名+食材+标签+收藏夹名，按当前排序方向排列。 */
const results = computed(() => {
  const q = props.searchQuery
  if (!q.trim()) return []
  return [...props.items]
    .filter((item) => {
      const collectionNames = props.collections
        .filter((c) => item.recipe.collectionIds.includes(c.id))
        .map((c) => c.name)
      return matchesQuery(
        {
          title: item.version.title,
          ingredientNames: item.version.ingredients.map((ing) => ing.name),
          tags: item.version.tags,
          collectionNames,
          attemptNarratives: [],
        },
        q,
      )
    })
    .sort((a, b) => compareTitles(a.version.title, b.version.title, props.sortOrder))
})

function onInput(e: Event) {
  emit('updateSearchQuery', (e.target as HTMLInputElement).value)
}

const searchInput = ref<HTMLInputElement | null>(null)

onMounted(() => {
  nextTick(() => {
    searchInput.value?.focus()
  })
})
</script>

<template>
  <div class="search-view">
    <div class="search-header">
      <button class="btn-back" @click="emit('back')">← 返回</button>
      <h2>搜索</h2>
    </div>

    <!-- 搜索框 + 排序 -->
    <div class="search-bar">
      <input
        ref="searchInput"
        :value="searchQuery"
        type="search"
        placeholder="按菜名或食材搜索…"
        class="search-input"
        @input="onInput"
      />
      <button
        class="sort-toggle"
        :title="sortOrder === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
        @click="emit('updateSortOrder', sortOrder === 'asc' ? 'desc' : 'asc')"
      >
        {{ sortOrder === 'asc' ? 'A→Z' : 'Z→A' }}
      </button>
    </div>

    <!-- 结果列表 -->
    <p v-if="searchQuery.trim() && results.length === 0" class="empty-state">
      没有匹配的菜谱。
    </p>

    <ul v-else-if="results.length > 0" class="search-list">
      <li
        v-for="item in results"
        :key="item.recipe.id"
        class="search-item"
        @click="emit('select', item.recipe.id)"
      >
        <span class="item-title">{{ item.version.title }}</span>
        <span v-if="item.version.tags.length > 0" class="item-tags">
          {{ item.version.tags.join(' · ') }}
        </span>
      </li>
    </ul>

    <p v-else class="empty-state">输入菜名或食材开始搜索。</p>
  </div>
</template>

<style scoped>
.search-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 0 120px;
}

.search-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.search-header h2 {
  margin: 0;
  font-size: 22px;
  font-family: var(--font-display);
  color: var(--text-primary);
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

.search-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.search-input {
  flex: 1;
  padding: 12px 16px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: 17px;
  font-family: inherit;
  box-sizing: border-box;
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px rgba(76, 175, 80, 0.15);
}

.sort-toggle {
  padding: 12px 14px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--bg-elevated);
  font-size: 14px;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  font-family: inherit;
}

.sort-toggle:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.empty-state {
  color: var(--text-muted);
  font-size: 16px;
  text-align: center;
  padding: 60px 0;
  font-family: var(--font-display);
  font-style: italic;
  line-height: 1.6;
}

.search-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.search-item {
  padding: 14px 16px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
  animation: itemEnter var(--dur-normal) var(--ease-out) both;
  transition: background var(--dur-fast) var(--ease-out),
              transform var(--dur-fast) var(--ease-out),
              box-shadow var(--dur-fast) var(--ease-out);
}

.search-item:hover {
  background: var(--bg-hover);
  transform: translateY(-2px);
  box-shadow: var(--shadow-md);
}

.search-item:hover .item-title {
  color: var(--accent-primary);
}

.search-list li:nth-child(1) { animation-delay: 0ms; }
.search-list li:nth-child(2) { animation-delay: 40ms; }
.search-list li:nth-child(3) { animation-delay: 80ms; }
.search-list li:nth-child(4) { animation-delay: 120ms; }
.search-list li:nth-child(5) { animation-delay: 160ms; }
.search-list li:nth-child(6) { animation-delay: 200ms; }
.search-list li:nth-child(7) { animation-delay: 240ms; }
.search-list li:nth-child(8) { animation-delay: 280ms; }
.search-list li:nth-child(9) { animation-delay: 320ms; }
.search-list li:nth-child(10) { animation-delay: 360ms; }

@keyframes itemEnter {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.item-title {
  font-size: 16px;
  font-weight: 500;
  color: var(--text-primary);
  transition: color var(--dur-fast) var(--ease-out);
}

.item-tags {
  font-size: 12px;
  color: var(--text-muted);
}

@media (prefers-reduced-motion: reduce) {
  .search-item,
  .search-list li {
    animation: none !important;
  }
  .search-item:hover {
    transform: none !important;
  }
}
</style>
