<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Recipe, RecipeVersion, Classification } from '../db'
import { matchesQuery, compareTitles, type SortOrder } from '../domain/search-service'

export interface RecipeListItem {
  recipe: Recipe
  version: RecipeVersion
}

const props = defineProps<{
  items: RecipeListItem[]
  classifications: Classification[]
}>()

const emit = defineEmits<{
  select: [recipeId: string]
  create: []
}>()

const selectedClassification = ref<string | null>(null)
const searchQuery = ref('')
const sortOrder = ref<SortOrder>('asc')

const filteredItems = computed(() => {
  let result = props.items

  // 按分类筛选
  if (selectedClassification.value) {
    result = result.filter(
      (item) => item.recipe.classificationId === selectedClassification.value,
    )
  }

  // 按搜索词过滤（菜名 + 食材名，子串、忽略大小写/首尾空白）
  const q = searchQuery.value
  if (q.trim()) {
    result = result.filter((item) =>
      matchesQuery(
        item.version.title,
        item.version.ingredients.map((ing) => ing.name),
        q,
      ),
    )
  }

  // 按标题自然排序（数字按数值，中文按拼音）
  return [...result].sort((a, b) =>
    compareTitles(a.version.title, b.version.title, sortOrder.value),
  )
})
</script>

<template>
  <div class="recipe-list-view">
    <div class="list-header">
      <h1>MiSE</h1>
      <p class="tagline">个人专属菜谱</p>
      <button class="btn-create" @click="emit('create')">+ 新建菜谱</button>
    </div>

    <!-- 搜索框 -->
    <div class="search-bar">
      <input
        v-model="searchQuery"
        type="search"
        placeholder="按菜名或食材搜索…"
        class="search-input"
      />
      <button
        class="sort-toggle"
        :title="sortOrder === 'asc' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'"
        @click="sortOrder = sortOrder === 'asc' ? 'desc' : 'asc'"
      >
        {{ sortOrder === 'asc' ? 'A→Z' : 'Z→A' }}
      </button>
    </div>

    <!-- 分类筛选 -->
    <div class="filter-bar">
      <button
        class="filter-chip"
        :class="{ active: selectedClassification === null }"
        @click="selectedClassification = null"
      >
        全部
      </button>
      <button
        v-for="c in classifications"
        :key="c.id"
        class="filter-chip"
        :class="{ active: selectedClassification === c.id }"
        @click="selectedClassification = c.id"
      >
        {{ c.name }}
      </button>
    </div>

    <!-- 菜谱列表 -->
    <p v-if="filteredItems.length === 0" class="empty-state">
      {{ items.length === 0
        ? '还没有菜谱，点「新建菜谱」开始记录。'
        : searchQuery.trim()
          ? '没有匹配的菜谱。'
          : '该分类下还没有菜谱。' }}
    </p>

    <ul v-else class="recipe-list">
      <li
        v-for="item in filteredItems"
        :key="item.recipe.id"
        class="recipe-item"
        @click="emit('select', item.recipe.id)"
      >
        <span class="recipe-title">{{ item.version.title }}</span>
        <span v-if="item.version.tags.length > 0" class="recipe-tags">
          {{ item.version.tags.join(' · ') }}
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.recipe-list-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
}

.list-header {
  margin-bottom: 20px;
}

.list-header h1 {
  font-size: 28px;
  margin: 0 0 4px;
}

.tagline {
  color: #888;
  margin: 0 0 16px;
}

.btn-create {
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 8px 20px;
  font-size: 15px;
  cursor: pointer;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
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

.search-input:focus {
  outline: none;
  border-color: #1976d2;
}

.filter-chip {
  background: #f5f5f5;
  border: 1px solid #e0e0e0;
  border-radius: 16px;
  padding: 4px 14px;
  font-size: 13px;
  color: #555;
  cursor: pointer;
}

.filter-chip.active {
  background: #1976d2;
  color: #fff;
  border-color: #1976d2;
}

.empty-state {
  color: #aaa;
  font-size: 15px;
  text-align: center;
  padding: 40px 0;
}

.recipe-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.recipe-item {
  padding: 14px 0;
  border-bottom: 1px solid #eee;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.recipe-item:hover {
  background: #fafafa;
}

.recipe-item:hover .recipe-title {
  color: #1976d2;
}

.recipe-title {
  font-size: 16px;
  font-weight: 500;
}

.recipe-tags {
  font-size: 12px;
  color: #999;
}
</style>
