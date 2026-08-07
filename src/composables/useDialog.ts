import { ref } from 'vue'

export interface DialogState {
  visible: boolean
  title: string
  message: string
  type: 'confirm' | 'alert'
  onConfirm?: () => void
  onCancel?: () => void
  confirmText: string
  cancelText: string
}

export const dialogState = ref<DialogState>({
  visible: false,
  title: '',
  message: '',
  type: 'confirm',
  onConfirm: undefined,
  onCancel: undefined,
  confirmText: '确定',
  cancelText: '取消',
})

export function showConfirm(message: string, title = '请确认'): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    dialogState.value = {
      visible: true,
      title,
      message,
      type: 'confirm',
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
      confirmText: '确定',
      cancelText: '取消',
    }
  })
}

export function showAlert(message: string, title = '提示'): Promise<void> {
  return new Promise<void>((resolve) => {
    dialogState.value = {
      visible: true,
      title,
      message,
      type: 'alert',
      onConfirm: () => resolve(),
      onCancel: () => resolve(),
      confirmText: '确定',
      cancelText: '取消',
    }
  })
}

export function confirmDialog() {
  const state = dialogState.value
  state.visible = false
  state.onConfirm?.()
  state.onConfirm = undefined
  state.onCancel = undefined
}

export function cancelDialog() {
  const state = dialogState.value
  state.visible = false
  state.onCancel?.()
  state.onConfirm = undefined
  state.onCancel = undefined
}
