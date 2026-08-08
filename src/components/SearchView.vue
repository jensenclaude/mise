<script setup lang="ts">
import { computed, ref, onMounted, nextTick } from 'vue'
import { matchesQuery, compareItems, toSortable, SORT_KEY_LABELS, SORT_KEYS, type SortConfig, type SortableItem } from '../domain/search-service'
import type { RecipeListItem } from './RecipeList.vue'
import type { Collection } from '../db'
import SortBar from './SortBar.vue'

const props = defineProps<{
  items: RecipeListItem[]
  collections: Collection[]
  searchQuery: string
  sortConfig: SortConfig
}>()

const emit = defineEmits<{
  select: [recipeId: string]
  updateSearchQuery: [value: string]
  updateSortConfig: [value: SortConfig]
  back: []
}>()

interface MatchSection {
  section: string
  /** 匹配的文本片段（已截断） */
  snippet: string
}

/** 找到第一个匹配的 section 和片段 */
function findMatchSection(item: RecipeListItem, query: string): MatchSection | null {
  const q = query.trim().toLowerCase()
  if (!q) return null

  // 菜名
  if (item.version.title.toLowerCase().includes(q)) {
    return { section: '菜名', snippet: highlightSnippet(item.version.title, q) }
  }
  // 食材
  for (const ing of item.version.ingredients) {
    if (ing.name.toLowerCase().includes(q)) {
      return { section: '食材', snippet: highlightSnippet(ing.name, q) }
    }
  }
  // 收藏夹
  const collectionNames = props.collections
    .filter((c) => item.recipe.collectionIds.includes(c.id))
    .map((c) => c.name)
  for (const name of collectionNames) {
    if (name.toLowerCase().includes(q)) {
      return { section: '收藏夹', snippet: highlightSnippet(name, q) }
    }
  }
  return null
}

/** 截取匹配处附近文本，用 <mark> 标记匹配部分 */
function highlightSnippet(text: string, query: string): string {
  const idx = text.toLowerCase().indexOf(query)
  if (idx === -1) return text
  const start = Math.max(0, idx - 10)
  const end = Math.min(text.length, idx + query.length + 10)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < text.length ? '…' : ''
  return `${prefix}${text.slice(start, end)}${suffix}`
}

/** 搜索结果——全库匹配菜名+食材+收藏夹名，按当前排序配置排列。 */
interface SearchResult {
  item: RecipeListItem
  match: MatchSection | null
}

const results = computed<SearchResult[]>(() => {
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
          collectionNames,
          attemptNarratives: [],
        },
        q,
      )
    })
    .map((item) => ({
      item,
      match: findMatchSection(item, q),
    }))
    .sort((a, b) => compareItems(toSortable(a.item), toSortable(b.item), props.sortConfig))
})

function onInput(e: Event) {
  emit('updateSearchQuery', (e.target as HTMLInputElement).value)
}

/** 把 snippet 中的匹配部分用 <mark> 标记 */
function highlightHtml(snippet: string): string {
  const q = props.searchQuery.trim()
  if (!q) return snippet
  const idx = snippet.toLowerCase().indexOf(q.toLowerCase())
  if (idx === -1) return snippet
  return (
    snippet.slice(0, idx) +
    '<mark>' + snippet.slice(idx, idx + q.length) + '</mark>' +
    snippet.slice(idx + q.length)
  )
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
      <div class="search-input-wrap">
        <input
          ref="searchInput"
          :value="searchQuery"
          type="text"
          placeholder="按菜名或食材搜索…"
          class="search-input"
          @input="onInput"
        />
        <button v-if="searchQuery" class="search-clear" @click="emit('updateSearchQuery', '')">✕</button>
      </div>
      <SortBar :sort-config="sortConfig" @update:sort-config="emit('updateSortConfig', $event)" />
    </div>

    <!-- 结果列表 -->
    <p v-if="searchQuery.trim() && results.length === 0" class="empty-state">
      没有匹配的菜谱。
    </p>

    <ul v-else-if="results.length > 0" class="search-list">
      <li
        v-for="result in results"
        :key="result.item.recipe.id"
        class="search-item"
        @click="emit('select', result.item.recipe.id)"
      >
        <span class="item-title">{{ result.item.version.title }}</span>
        <div v-if="result.match" class="match-info">
          <span class="match-section">{{ result.match.section }}</span>
          <span class="match-snippet" v-html="highlightHtml(result.match.snippet)"></span>
        </div>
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

.search-input-wrap {
  flex: 1;
  position: relative;
}

.search-input {
  width: 100%;
  padding: 12px 40px 12px 16px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: 16px;
  font-family: inherit;
  box-sizing: border-box;
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.search-clear {
  position: absolute;
  right: 8px;
  top: 50%;
  transform: translateY(-50%);
  width: 20px;
  height: 20px;
  border: 1px solid var(--border-default);
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--text-muted);
  cursor: pointer;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding: 0;
}

.search-clear:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.search-input::placeholder {
  color: var(--text-muted);
}

.search-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--accent-primary-15);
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

.match-info {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 4px;
}

.match-section {
  font-size: 11px;
  color: var(--accent-primary);
  background: var(--accent-primary-12);
  padding: 1px 6px;
  border-radius: var(--radius-full);
  flex-shrink: 0;
}

.match-snippet {
  font-size: 12px;
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.match-snippet mark {
  background: var(--accent-primary-25);
  color: var(--accent-primary);
  border-radius: 2px;
  padding: 0 1px;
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
