<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { db, type Recipe, type RecipeVersion } from './db'

const recipes = ref<Recipe[]>([])
const versions = ref<RecipeVersion[]>([])
const ready = ref(false)

onMounted(async () => {
  recipes.value = await db.recipes.toArray()
  // 取所有菜的当前版本用于展示
  const currentIds = recipes.value.map((r) => r.currentVersionId)
  versions.value = await db.versions.bulkGet(currentIds).then((vs) =>
    vs.filter((v): v is RecipeVersion => v !== undefined),
  )
  ready.value = true
})
</script>

<template>
  <main>
    <h1>MiSE</h1>
    <p class="tagline">个人专属菜谱</p>

    <p v-if="!ready">加载中…</p>
    <p v-else-if="recipes.length === 0">还没有菜谱，点「新建菜谱」开始记录。</p>

    <ul v-else class="recipe-list">
      <li v-for="r in recipes" :key="r.id">
        <span class="title">
          {{ versions.find((v) => v.id === r.currentVersionId)?.title ?? '（未知版本）' }}
        </span>
      </li>
    </ul>
  </main>
</template>

<style>
:root {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: #1a1a1a;
  background: #ffffff;
}

body {
  margin: 0;
}

main {
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px;
}

h1 {
  font-size: 28px;
  margin: 0 0 4px;
}

.tagline {
  color: #888;
  margin: 0 0 24px;
}

.recipe-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.recipe-list li {
  padding: 12px 0;
  border-bottom: 1px solid #eee;
}

.title {
  font-size: 16px;
}
</style>
