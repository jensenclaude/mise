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
  padding: 24px 16px;
}

.search-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.search-header h2 {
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

.search-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
}

.search-input {
  flex: 1;
  padding: 10px 14px;
  border: 1px solid #ddd;
  border-radius: 8px;
  font-size: 15px;
  font-family: inherit;
  box-sizing: border-box;
}

.search-input:focus {
  outline: none;
  border-color: #1976d2;
}

.sort-toggle {
  padding: 10px 14px;
  border: 1px solid #ddd;
  border-radius: 8px;
  background: #fff;
  font-size: 14px;
  color: #555;
  cursor: pointer;
  white-space: nowrap;
}

.sort-toggle:hover {
  border-color: #1976d2;
  color: #1976d2;
}

.empty-state {
  color: #aaa;
  font-size: 15px;
  text-align: center;
  padding: 40px 0;
}

.search-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.search-item {
  padding: 14px 0;
  border-bottom: 1px solid #eee;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.search-item:hover {
  background: #fafafa;
}

.search-item:hover .item-title {
  color: #1976d2;
}

.item-title {
  font-size: 16px;
  font-weight: 500;
}

.item-tags {
  font-size: 12px;
  color: #999;
}
</style>
