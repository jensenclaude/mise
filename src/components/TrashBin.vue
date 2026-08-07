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
  padding: 24px 0 120px;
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
  font-family: var(--font-display);
  color: var(--text-primary);
}

.btn-back {
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 6px 16px;
  font-size: 14px;
  cursor: pointer;
  color: var(--text-secondary);
  font-family: inherit;
}

.btn-back:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
  border-color: var(--border-focus);
}

.trash-section {
  margin-bottom: 24px;
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--text-secondary);
  margin: 0 0 8px;
  font-family: var(--font-display);
}

.trash-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.trash-item {
  padding: 12px 14px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  animation: itemEnter var(--dur-normal) var(--ease-out) both;
}

@keyframes itemEnter {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.item-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.item-title {
  font-size: 15px;
  color: var(--text-primary);
}

.item-time {
  font-size: 12px;
  color: var(--text-muted);
}

.item-actions {
  display: flex;
  gap: 8px;
}

.btn-restore {
  background: var(--accent-primary);
  color: var(--bg-base);
  border: none;
  border-radius: var(--radius-full);
  padding: 4px 14px;
  font-size: 13px;
  cursor: pointer;
  font-weight: 600;
  font-family: inherit;
}

.btn-restore:hover {
  background: var(--accent-primary-dim);
}

.btn-delete {
  background: transparent;
  color: var(--danger);
  border: 1px solid var(--danger);
  border-radius: var(--radius-full);
  padding: 3px 14px;
  font-size: 13px;
  cursor: pointer;
  font-family: inherit;
}

.btn-delete:hover {
  background: rgba(229, 115, 115, 0.12);
}

.empty-state {
  color: var(--text-muted);
  font-size: 16px;
  text-align: center;
  padding: 60px 0;
  font-family: var(--font-display);
  font-style: italic;
}

@media (prefers-reduced-motion: reduce) {
  .trash-item {
    animation: none !important;
  }
}
</style>
