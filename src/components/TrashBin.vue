<script setup lang="ts">
import { ref, computed } from 'vue'
import type { Classification } from '../db'
import type { TrashItem } from '../domain/repository'
import { showConfirm } from '../composables/useDialog'

const props = defineProps<{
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

// ── 批量操作 ─────────────────────────────────────────────

const batchMode = ref(false)
const selectedIds = ref<Set<string>>(new Set())

const allItems = computed(() => [
  ...props.trashClassifications.map((c) => ({ id: c.id, type: 'classification' as const })),
  ...props.trashItems.map((i) => ({ id: i.recipe.id, type: 'recipe' as const })),
])
const allSelected = computed(() =>
  allItems.value.length > 0 && selectedIds.value.size === allItems.value.length,
)

function enterBatch() {
  batchMode.value = true
  selectedIds.value = new Set()
}
function exitBatch() {
  batchMode.value = false
  selectedIds.value = new Set()
}
function toggleSelect(id: string) {
  const s = new Set(selectedIds.value)
  if (s.has(id)) s.delete(id)
  else s.add(id)
  selectedIds.value = s
}
function isSelected(id: string) {
  return selectedIds.value.has(id)
}
function toggleSelectAll() {
  if (allSelected.value) selectedIds.value = new Set()
  else selectedIds.value = new Set(allItems.value.map((i) => i.id))
}

async function batchRestore() {
  for (const id of selectedIds.value) {
    const item = allItems.value.find((i) => i.id === id)
    if (!item) continue
    if (item.type === 'classification') emit('restoreClassification', id)
    else emit('restoreRecipe', id)
  }
  exitBatch()
}

async function batchDelete() {
  const count = selectedIds.value.size
  if (!await showConfirm(`确定彻底删除选中的 ${count} 项？此操作不可恢复。`)) return
  for (const id of selectedIds.value) {
    const item = allItems.value.find((i) => i.id === id)
    if (!item) continue
    if (item.type === 'classification') emit('permanentlyDeleteClassification', id)
    else emit('permanentlyDeleteRecipe', id)
  }
  exitBatch()
}
</script>

<template>
  <div class="trash-view">
    <div class="list-header">
      <h1>回收站</h1>
      <button class="btn-back" @click="emit('back')">返回</button>
    </div>

    <!-- 批量操作栏 -->
    <div class="batch-bar">
      <template v-if="!batchMode">
        <button class="btn-batch" @click="enterBatch">批量操作</button>
      </template>
      <template v-else>
        <button class="btn-batch-action" @click="toggleSelectAll">{{ allSelected ? '取消全选' : '全选' }}</button>
        <button class="btn-batch-restore" :disabled="selectedIds.size === 0" @click="batchRestore">恢复({{ selectedIds.size }})</button>
        <button class="btn-batch-danger" :disabled="selectedIds.size === 0" @click="batchDelete">彻底删除({{ selectedIds.size }})</button>
        <button class="btn-batch-cancel" @click="exitBatch">取消</button>
      </template>
    </div>

    <!-- 分类 -->
    <section v-if="trashClassifications.length > 0" class="trash-section">
      <h2 class="section-title">分类</h2>
      <ul class="trash-list">
        <li
          v-for="cat in trashClassifications"
          :key="cat.id"
          class="trash-item"
          :class="{ 'batch-selected': batchMode && isSelected(cat.id) }"
          @click="batchMode && toggleSelect(cat.id)"
        >
          <div class="item-info">
            <span class="item-title">{{ cat.name }}</span>
            <span class="item-time">{{ formatTime(cat.deletedAt) }}</span>
          </div>
          <div v-if="!batchMode" class="item-actions">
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
          :class="{ 'batch-selected': batchMode && isSelected(item.recipe.id) }"
          @click="batchMode && toggleSelect(item.recipe.id)"
        >
          <div class="item-info">
            <span class="item-title">{{ item.versions[0]?.title ?? '(无标题)' }}</span>
            <span class="item-time">{{ formatTime(item.recipe.deletedAt) }}</span>
          </div>
          <div v-if="!batchMode" class="item-actions">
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

/* 批量操作栏 */
.batch-bar {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.btn-batch {
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
  transition: all var(--dur-fast) var(--ease-out);
}
.btn-batch:hover {
  background: var(--bg-elevated);
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.btn-batch-action {
  background: transparent;
  color: var(--accent-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-action:hover {
  background: var(--bg-hover);
  border-color: var(--accent-primary);
}

.btn-batch-restore {
  background: var(--accent-primary);
  color: var(--bg-base);
  border: none;
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
  font-weight: 600;
}
.btn-batch-restore:hover {
  background: var(--accent-primary-dim);
}
.btn-batch-restore:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.btn-batch-danger {
  background: transparent;
  color: var(--danger);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-danger:hover {
  background: rgba(229, 115, 115, 0.12);
  border-color: var(--danger);
}
.btn-batch-danger:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.btn-batch-cancel {
  margin-left: auto;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  padding: 8px 16px;
  font-size: 14px;
  cursor: pointer;
  font-family: inherit;
}
.btn-batch-cancel:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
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
  transition: background var(--dur-fast) var(--ease-out),
              border-color var(--dur-fast) var(--ease-out);
}

.trash-item:hover {
  background: var(--bg-hover);
}

.trash-item.batch-selected {
  background: rgba(76, 175, 80, 0.1);
  border-color: var(--accent-primary);
}

.trash-item.batch-selected:hover {
  background: rgba(76, 175, 80, 0.18);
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
