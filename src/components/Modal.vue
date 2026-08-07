<script setup lang="ts">
import { dialogState, confirmDialog, cancelDialog } from '../composables/useDialog'

function onConfirm() {
  confirmDialog()
}
function onCancel() {
  cancelDialog()
}
function onOverlay() {
  // 确认弹窗不允许点遮罩关闭，必须选择；提示弹窗也必须点确定
}
function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && dialogState.value.type === 'confirm') {
    onCancel()
  } else if (e.key === 'Enter') {
    onConfirm()
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="dialogState.visible" class="modal-overlay" @click="onOverlay">
        <div class="modal-card" @click.stop>
          <h2 class="modal-title">{{ dialogState.title }}</h2>
          <p class="modal-message">{{ dialogState.message }}</p>
          <div class="modal-actions">
            <button
              v-if="dialogState.type === 'confirm'"
              class="modal-btn modal-cancel"
              @click="onCancel"
            >
              {{ dialogState.cancelText }}
            </button>
            <button
              class="modal-btn modal-confirm"
              @click="onConfirm"
            >
              {{ dialogState.confirmText }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  backdrop-filter: blur(4px);
}

.modal-card {
  background: var(--bg-elevated);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
  max-width: 360px;
  width: calc(100% - 48px);
  padding: 24px;
  animation: modalIn 280ms var(--ease-spring);
}

@keyframes modalIn {
  from {
    opacity: 0;
    transform: scale(0.92);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

.modal-title {
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  color: var(--text-primary);
  margin: 0 0 12px;
}

.modal-message {
  font-size: 14px;
  line-height: 1.5;
  color: var(--text-secondary);
  margin: 0 0 24px;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.modal-btn {
  border: none;
  border-radius: var(--radius-full);
  padding: 8px 24px;
  font-size: 14px;
  font-family: var(--font-body);
  cursor: pointer;
  transition: all var(--dur-fast) var(--ease-out);
}

.modal-btn:active {
  transform: scale(0.96);
}

.modal-cancel {
  background: var(--bg-surface);
  color: var(--text-secondary);
}

.modal-cancel:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.modal-confirm {
  background: var(--accent-primary);
  color: #161622;
  font-weight: 600;
}

.modal-confirm:hover {
  background: #5cbf60;
}

/* overlay 淡入 */
.modal-enter-active {
  transition: opacity 200ms var(--ease-out);
}
.modal-leave-active {
  transition: opacity 150ms var(--ease-in-out);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .modal-card {
    animation: none;
  }
  .modal-enter-active,
  .modal-leave-active {
    transition-duration: 100ms !important;
  }
}
</style>
