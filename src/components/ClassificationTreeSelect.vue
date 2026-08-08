<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import type { Classification } from '../db'

const props = defineProps<{
  modelValue: string | null
  classifications: Classification[]
  defaultOpen?: boolean
  hideTrigger?: boolean
  disabledId?: string | null
  disabledIds?: string[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const open = ref(props.defaultOpen ?? false)

/** 树节点——带深度、是否末尾、祖先链信息，用于渲染树形分支符号。 */
interface TreeNode {
  classification: Classification
  depth: number
  isLast: boolean
  ancestors: boolean[]
  children: TreeNode[]
}

/** 从 classifications 数组构建树，根级 parentId=null。 */
const tree = computed<TreeNode[]>(() => {
  const build = (parentId: string | null, depth: number, ancestors: boolean[]): TreeNode[] => {
    const nodes = props.classifications
      .filter((c) => c.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, 'zh', { numeric: true, sensitivity: 'base' }))
    return nodes.map((c, i) => {
      const isLast = i === nodes.length - 1
      return {
        classification: c,
        depth,
        isLast,
        ancestors,
        children: build(c.id, depth + 1, [...ancestors, isLast]),
      }
    })
  }
  return build(null, 0, [])
})

/** 扁平化树为线性列表，保留深度，用于递归渲染下拉项。 */
const flatNodes = computed<TreeNode[]>(() => {
  const result: TreeNode[] = []
  const walk = (nodes: TreeNode[]) => {
    for (const node of nodes) {
      result.push(node)
      walk(node.children)
    }
  }
  walk(tree.value)
  return result
})

/** 生成树形前缀：祖先层 last→空格，非last→│；自身 last→└─，非last→├─ */
/** 判断某分类 id 是否应被禁用 */
function isDisabled(id: string): boolean {
  if (id === props.disabledId) return true
  if (props.disabledIds?.includes(id)) return true
  return false
}

function treePrefix(node: TreeNode): string {
  let s = ''
  for (const ancestorIsLast of node.ancestors) {
    s += ancestorIsLast ? '   ' : '│  '
  }
  if (node.depth > 0) {
    s += node.isLast ? '└─ ' : '├─ '
  }
  return s
}

/** 当前选中分类的完整路径文本，如 "肉类 / 牛肉"。null 显示"未分类"。 */
const displayText = computed(() => {
  if (!props.modelValue) return '未分类'
  const path: string[] = []
  let current = props.classifications.find((c) => c.id === props.modelValue)
  while (current) {
    path.unshift(current.name)
    current = current.parentId
      ? props.classifications.find((c) => c.id === current!.parentId)
      : undefined
  }
  return path.length > 0 ? path.join(' / ') : '未分类'
})

function select(id: string | null) {
  emit('update:modelValue', id)
  open.value = false
}

function toggle() {
  open.value = !open.value
}

/** 点击外部关闭下拉。 */
function onOutsideClick(e: MouseEvent) {
  const el = e.target as HTMLElement
  if (!el.closest('.tree-select')) {
    open.value = false
  }
}

onMounted(() => document.addEventListener('click', onOutsideClick))
onBeforeUnmount(() => document.removeEventListener('click', onOutsideClick))
</script>

<template>
  <div class="tree-select">
    <button v-if="!hideTrigger" type="button" class="tree-select-trigger" @click="toggle">
      <span class="tree-select-text">{{ displayText }}</span>
      <span class="tree-select-arrow" :class="{ open: open }">▾</span>
    </button>

    <ul v-if="open || hideTrigger" class="tree-select-dropdown">
      <li
        class="tree-option"
        :class="{ active: modelValue === null, disabled: props.disabledId === null }"
        @click="props.disabledId !== null && select(null)"
      >
        <span class="tree-option-name">未分类</span>
      </li>
      <li
        v-for="node in flatNodes"
        :key="node.classification.id"
        class="tree-option"
        :class="{ active: modelValue === node.classification.id, disabled: isDisabled(node.classification.id) }"
        @click="!isDisabled(node.classification.id) && select(node.classification.id)"
      >
        <span class="tree-prefix">{{ treePrefix(node) }}</span>
        <span class="tree-option-name">{{ node.classification.name }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.tree-select {
  position: relative;
  width: 100%;
}

.tree-select-trigger {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-elevated);
  font-size: 15px;
  font-family: inherit;
  cursor: pointer;
  box-sizing: border-box;
  text-align: left;
  color: var(--text-primary);
  transition: border-color 200ms var(--ease-out),
              box-shadow 200ms var(--ease-out);
}

.tree-select-trigger:hover {
  border-color: var(--border-focus);
}

.tree-select-text {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-select-arrow {
  color: var(--text-muted);
  font-size: 12px;
  transition: transform 0.15s var(--ease-out);
}

.tree-select-arrow.open {
  transform: rotate(180deg);
}

.tree-select-dropdown {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  max-height: 280px;
  overflow-x: auto;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  list-style: none;
  margin: 4px 0 0;
  padding: 4px 0;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--bg-surface);
  z-index: 20;
  box-shadow: var(--shadow-md);
  transform-origin: top center;
  animation: dropdownIn 200ms var(--ease-out);
}

@keyframes dropdownIn {
  from { opacity: 0; transform: scale(0.95); }
  to { opacity: 1; transform: scale(1); }
}

.tree-option {
  padding: 6px 12px;
  cursor: pointer;
  font-size: 14px;
  font-family: 'Menlo', 'Monaco', 'Consolas', monospace;
  display: flex;
  align-items: center;
  white-space: nowrap;
  color: var(--text-primary);
  transition: background var(--dur-fast) var(--ease-out);
}

.tree-option:hover {
  background: var(--bg-hover);
}

.tree-option.active {
  background: var(--accent-primary-15);
  color: var(--accent-primary);
  font-weight: 600;
}

.tree-option.disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
.tree-option.disabled:hover {
  background: transparent;
}

.tree-prefix {
  color: var(--text-muted);
  font-size: 13px;
  white-space: pre;
  flex-shrink: 0;
}

.tree-option-name {
  white-space: nowrap;
}
</style>
