<script setup lang="ts">
import type { Recipe, RecipeVersion, Classification } from '../db'

const props = defineProps<{
  recipe: Recipe
  version: RecipeVersion
  classification: Classification | null
}>()

const emit = defineEmits<{
  edit: [recipeId: string]
  delete: [recipeId: string]
  back: []
}>()

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '复杂',
}
</script>

<template>
  <div class="recipe-detail">
    <div class="detail-header">
      <button class="btn-back" @click="emit('back')">← 返回列表</button>
      <div class="header-actions">
        <button class="btn-action" @click="emit('edit', recipe.id)">编辑</button>
        <button class="btn-action btn-delete" @click="emit('delete', recipe.id)">删除</button>
      </div>
    </div>

    <h1 class="detail-title">{{ version.title }}</h1>
    <p v-if="version.description" class="detail-description">{{ version.description }}</p>

    <div class="meta-row">
      <span v-if="classification" class="meta-item">分类：{{ classification.name }}</span>
      <span v-if="version.cookingTime !== null" class="meta-item">
        烹饪时间：{{ version.cookingTime }} 分钟
      </span>
      <span v-if="version.difficulty" class="meta-item">
        难度：{{ DIFFICULTY_LABELS[version.difficulty] }}
      </span>
    </div>

    <div v-if="version.tags.length > 0" class="tag-list">
      <span v-for="tag in version.tags" :key="tag" class="tag-chip">{{ tag }}</span>
    </div>

    <!-- 食材 -->
    <section v-if="version.ingredients.length > 0" class="section">
      <h2 class="section-title">食材</h2>
      <ul class="ingredient-list">
        <li v-for="(ing, i) in version.ingredients" :key="i" class="ingredient-item">
          <span class="ing-name">{{ ing.name }}</span>
          <span v-if="ing.amount !== null && ing.amount !== ''" class="ing-amount">
            {{ ing.amount }}{{ ing.unit ? ' ' + ing.unit : '' }}
          </span>
          <span v-if="ing.optional" class="ing-optional">可选</span>
        </li>
      </ul>
    </section>

    <!-- 步骤 -->
    <section v-if="version.steps.length > 0" class="section">
      <h2 class="section-title">步骤</h2>
      <ol class="step-list">
        <li v-for="(step, i) in version.steps" :key="i" class="step-item">
          <span class="step-order">{{ i + 1 }}</span>
          <span class="step-text">{{ step.description }}</span>
        </li>
      </ol>
    </section>

    <!-- 备注 -->
    <section v-if="version.note" class="section">
      <h2 class="section-title">备注</h2>
      <p class="note-text">{{ version.note }}</p>
    </section>
  </div>
</template>

<style scoped>
.recipe-detail {
  max-width: 640px;
  margin: 0 auto;
  padding: 16px;
}

.detail-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.btn-back {
  background: none;
  border: none;
  font-size: 16px;
  cursor: pointer;
  color: #666;
  padding: 4px 8px;
}

.header-actions {
  display: flex;
  gap: 8px;
}

.btn-action {
  background: none;
  border: 1px solid #ddd;
  border-radius: 6px;
  padding: 4px 16px;
  font-size: 14px;
  cursor: pointer;
  color: #333;
}

.btn-action:hover {
  border-color: #1976d2;
  color: #1976d2;
}

.btn-delete {
  color: #d32f2f;
  border-color: #ddd;
}

.btn-delete:hover {
  border-color: #d32f2f;
  color: #d32f2f;
}

.detail-title {
  font-size: 24px;
  margin: 0 0 4px;
}

.detail-description {
  color: #666;
  margin: 0 0 12px;
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}

.meta-item {
  font-size: 14px;
  color: #555;
  background: #f5f5f5;
  padding: 2px 10px;
  border-radius: 4px;
}

.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 20px;
}

.tag-chip {
  background: #e3f2fd;
  color: #1565c0;
  padding: 2px 10px;
  border-radius: 12px;
  font-size: 13px;
}

.section {
  margin-bottom: 24px;
}

.section-title {
  font-size: 17px;
  font-weight: 600;
  margin: 0 0 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid #eee;
}

.ingredient-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.ingredient-item {
  display: flex;
  gap: 8px;
  align-items: baseline;
  padding: 6px 0;
  font-size: 15px;
}

.ing-name {
  font-weight: 500;
}

.ing-amount {
  color: #666;
}

.ing-optional {
  font-size: 12px;
  color: #999;
  background: #f0f0f0;
  padding: 1px 6px;
  border-radius: 3px;
}

.step-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.step-item {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 8px 0;
  font-size: 15px;
}

.step-order {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  background: #1976d2;
  color: #fff;
  border-radius: 50%;
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}

.step-text {
  padding-top: 2px;
  line-height: 1.5;
}

.note-text {
  font-size: 14px;
  color: #555;
  line-height: 1.6;
  white-space: pre-wrap;
  margin: 0;
}
</style>
