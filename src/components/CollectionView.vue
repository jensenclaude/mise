<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import type { Collection } from '../db'
import type { Repository } from '../domain/repository'
import { compareTitles, type SortOrder } from '../domain/search-service'
import { showConfirm } from '../composables/useDialog'
import {
  renameCollection,
  deleteCollection,
} from '../domain/collection-service'
import type { RecipeListItem } from './RecipeList.vue'

const props = defineProps<{
  collection: Collection
  items: RecipeListItem[]
  repo: Repository
  sortOrder: SortOrder
}>()

const emit = defineEmits<{
  select: [recipeId: string]
  back: []
  collectionsChanged: []
  collectionDeleted: [collectionId: string]
}>()

// ── 当前收藏夹里的菜谱 ───────────────────────────────────

const collectionRecipes = computed<RecipeListItem[]>(() => {
  return props.items
    .filter((item) => item.recipe.collectionIds.includes(props.collection.id))
    .sort((a, b) => compareTitles(a.version.title, b.version.title, props.sortOrder))
})

// ── ⋯ 菜单（重命名/删除收藏夹）────────────────────────────

const showMenu = ref(false)

function toggleMenu() {
  showMenu.value = !showMenu.value
}

function closeMenu() {
  showMenu.value = false
}

// ── 内联重命名 ───────────────────────────────────────────

const isRenaming = ref(false)
const renameValue = ref('')
const renameInputEl = ref<HTMLInputElement | null>(null)

function startRename() {
  closeMenu()
  isRenaming.value = true
  renameValue.value = props.collection.name
  nextTick(() => {
    renameInputEl.value?.focus()
    renameInputEl.value?.select()
  })
}

async function confirmRename() {
  if (!isRenaming.value) return
  const newName = renameValue.value.trim()
  isRenaming.value = false
  renameValue.value = ''
  if (!newName || newName === props.collection.name) return
  await renameCollection(props.repo, props.collection.id, newName)
  emit('collectionsChanged')
}

function cancelRename() {
  isRenaming.value = false
  renameValue.value = ''
}

function onRenameKeydown(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Enter') confirmRename()
  else if (e.key === 'Escape') cancelRename()
}

// ── 删除收藏夹 ───────────────────────────────────────────

async function handleDelete() {
  closeMenu()
  const msg = `确定删除收藏夹「${props.collection.name}」？收藏夹内的菜谱不会被删除，只是取消关联。`
  if (await showConfirm(msg)) {
    await deleteCollection(props.repo, props.collection.id)
    emit('collectionDeleted', props.collection.id)
  }
}
</script>

<template>
  <div class="collection-view">
    <!-- header -->
    <div class="collection-header">
      <button class="btn-back" @click="emit('back')">← 返回</button>
      <div class="header-title-area">
        <input
          v-if="isRenaming"
          ref="renameInputEl"
          v-model="renameValue"
          type="text"
          class="rename-input"
          @keydown="onRenameKeydown"
          @blur="confirmRename"
        />
        <h2 v-else>⭐ {{ collection.name }}</h2>
      </div>
      <div class="header-menu-wrapper" @click.stop>
        <button class="btn-menu" @click="toggleMenu">⋯</button>
        <div v-if="showMenu" class="menu-dropdown">
          <button class="menu-item" @click="startRename">重命名</button>
          <button class="menu-item menu-danger" @click="handleDelete">删除收藏夹</button>
        </div>
      </div>
    </div>

    <!-- 菜谱列表 -->
    <p v-if="collectionRecipes.length === 0" class="empty-state">
      这个收藏夹还没有菜谱。
    </p>
    <ul v-else class="recipe-list">
      <li
        v-for="item in collectionRecipes"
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
.collection-view {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
}

.collection-header {
  display: flex;
  align-items: center;
  gap: 8px;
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

.header-title-area {
  flex: 1;
}

.header-title-area h2 {
  margin: 0;
  font-size: 20px;
}

.rename-input {
  width: 100%;
  border: 1px solid #1976d2;
  border-radius: 4px;
  padding: 4px 8px;
  font-size: 18px;
  font-family: inherit;
  outline: none;
  box-sizing: border-box;
}

.header-menu-wrapper {
  position: relative;
}

.btn-menu {
  background: none;
  border: none;
  font-size: 18px;
  color: #999;
  cursor: pointer;
  padding: 0 4px;
  line-height: 1;
}

.btn-menu:hover {
  color: #666;
}

.menu-dropdown {
  position: absolute;
  right: 0;
  top: 100%;
  background: #fff;
  border: 1px solid #e0e0e0;
  border-radius: 6px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  z-index: 10;
  min-width: 120px;
  overflow: hidden;
}

.menu-item {
  display: block;
  width: 100%;
  padding: 8px 16px;
  background: none;
  border: none;
  font-size: 14px;
  text-align: left;
  cursor: pointer;
  font-family: inherit;
}

.menu-item:hover {
  background: #f5f5f5;
}

.menu-danger {
  color: #d32f2f;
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
