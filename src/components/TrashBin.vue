<script setup lang="ts">
import type { Classification } from '../db'
import type { TrashItem } from '../domain/repository'

defineProps<{
  trashItems: TrashItem[]
  trashClassifications: Classification[]
}>()

const emit = defineEmits<{
  restoreRecipe: [recipeId: string]
  permanentlyDeleteRecipe: [recipeId: string]
  restoreClassification: [classificationId: string]
  permanentlyDeleteClassification: [classificationId: string]
  back: []
}>()

function formatTime(ts: string | null): string {
  if (!ts) return ''
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <div class="trash-view">
    <div class="list-header">
      <h1>回收站</h1>
      <button class="btn-back" @click="emit('back')">返回</button>
    </div>

    <!-- 分类 -->
    <section v-if="trashClassifications.length > 0" class="trash-section">
      <h2 class="section-title">分类</h2>
      <ul class="trash-list">
        <li
          v-for="cat in trashClassifications"
          :key="cat.id"
          class="trash-item"
        >
          <div class="item-info">
            <span class="item-title">{{ cat.name }}</span>
            <span class="item-time">{{ formatTime(cat.deletedAt) }}</span>
          </div>
          <div class="item-actions">
            <button class="btn-restore" @click="emit('restoreClassification', cat.id)">恢复</button>
            <button class="btn-delete" @click="emit('permanentlyDeleteClassification', cat.id)">彻底删除</button>
          </div>
        </li>
      </ul>
    </section>

    <!-- 菜谱 -->
    <section v-if="trashItems.length > 0" class="trash-section">
      <h2 class="section-title">菜谱</h2>
      <ul class="trash-list">
        <li
          v-for="item in trashItems"
          :key="item.recipe.id"
          class="trash-item"
        >
          <div class="item-info">
            <span class="item-title">{{ item.versions[0]?.title ?? '(无标题)' }}</span>
            <span class="item-time">{{ formatTime(item.recipe.deletedAt) }}</span>
          </div>
          <div class="item-actions">
            <button class="btn-restore" @click="emit('restoreRecipe', item.recipe.id)">恢复</button>
            <button class="btn-delete" @click="emit('permanentlyDeleteRecipe', item.recipe.id)">彻底删除</button>
          </div>
        </li>
      </ul>
    </section>

    <p
      v-if="trashItems.length === 0 && trashClassifications.length === 0"
      class="empty-state"
    >
      回收站为空。
    </p>
  </div>
</template>

<style scoped>
.trash-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
}

.list-header {
  margin-bottom: 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.list-header h1 {
  font-size: 28px;
  margin: 0;
}

.btn-back {
  background: #f5f5f5;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  padding: 6px 16px;
  font-size: 14px;
  cursor: pointer;
}

.trash-section {
  margin-bottom: 24px;
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: #666;
  margin: 0 0 8px;
}

.trash-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.trash-item {
  padding: 12px 0;
  border-bottom: 1px solid #eee;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.item-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item-title {
  font-size: 15px;
}

.item-time {
  font-size: 12px;
  color: #aaa;
}

.item-actions {
  display: flex;
  gap: 8px;
}

.btn-restore {
  background: #1976d2;
  color: #fff;
  border: none;
  border-radius: 6px;
  padding: 4px 12px;
  font-size: 13px;
  cursor: pointer;
}

.btn-delete {
  background: #fff;
  color: #d32f2f;
  border: 1px solid #d32f2f;
  border-radius: 6px;
  padding: 3px 12px;
  font-size: 13px;
  cursor: pointer;
}

.empty-state {
  color: #aaa;
  font-size: 15px;
  text-align: center;
  padding: 40px 0;
}
</style>
