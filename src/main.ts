import { createApp } from 'vue'
import App from './App.vue'
import { seedDefaults } from './db'

// 初始化默认数据（分类、收藏夹），幂等
seedDefaults().catch((e) => console.error('seed failed:', e))

createApp(App).mount('#app')
