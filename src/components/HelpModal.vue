<script setup lang="ts">
import helpText from '../../docs/user-guide.txt?raw'

const emit = defineEmits<{
  close: []
}>()
</script>

<template>
  <Teleport to="body">
    <Transition name="help-modal">
      <div class="help-overlay" @click="emit('close')">
        <div class="help-card" @click.stop>
          <div class="help-header">
            <h2>使用指南</h2>
            <button class="btn-close" @click="emit('close')">✕</button>
          </div>
          <pre class="help-content">{{ helpText }}</pre>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.help-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10001;
  backdrop-filter: blur(4px);
}

.help-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  max-width: 600px;
  width: calc(100% - 32px);
  max-height: 80vh;
  display: flex;
  flex-direction: column;
  animation: helpIn 280ms var(--ease-spring);
}

@keyframes helpIn {
  from { opacity: 0; transform: scale(0.92); }
  to { opacity: 1; transform: scale(1); }
}

.help-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-subtle);
}

.help-header h2 {
  font-family: var(--font-display);
  font-size: 18px;
  margin: 0;
  color: var(--text-primary);
}

.btn-close {
  width: 28px;
  height: 28px;
  border: 1px solid var(--border-default);
  border-radius: 50%;
  background: var(--bg-surface);
  color: var(--text-muted);
  cursor: pointer;
  font-size: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  line-height: 1;
}

.btn-close:hover {
  border-color: var(--accent-primary);
  color: var(--accent-primary);
}

.help-content {
  overflow-y: auto;
  padding: 16px 20px;
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-secondary);
  white-space: pre-wrap;
  word-break: break-word;
  margin: 0;
}

/* overlay 淡入 */
.help-modal-enter-active {
  transition: opacity 200ms var(--ease-out);
}
.help-modal-leave-active {
  transition: opacity 150ms var(--ease-in-out);
}
.help-modal-enter-from,
.help-modal-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .help-card { animation: none; }
  .help-modal-enter-active,
  .help-modal-leave-active {
    transition-duration: 100ms !important;
  }
}
</style>
