# Vue 响应式 Proxy 传给 IndexedDB 前必须剥成纯对象

Vue 3 的 `ref`/`reactive` 把对象包成 Proxy 实现响应式。IndexedDB 的写入（Dexie 的 `put`/`add`）底层用结构化克隆算法序列化对象，而 **Proxy 不可被结构化克隆**——直接把 Vue 响应式状态传给 Dexie 会抛 `DataCloneError: Failed to execute 'put' on 'IDBObjectStore': #<Object> could not be cloned.`

这个错误在本项目反复出现：
- 第一次：`RecipeForm` 的表单数据（ingredients/steps）直接传给 Dexie（fork session 修复，用 `JSON.parse(JSON.stringify())`，但会丢 Blob）。
- 第二次：`RecipeForm` 改用 `structuredClone`，但 Proxy 同样不可被 `structuredClone` 克隆（图片管线引入后暴露）。
- 第三次：`RecipeDetail` 的 `editingImages`/`attemptImages`（DraftImage 数组）直接 emit 给服务层 → Dexie 写入。

## 根因

每个从 Vue 组件 emit 数据到领域服务（最终传给 `DexieRepository` → IndexedDB）的出口，都可能携带 Proxy。Vue 的响应式是深层递归的——`ref<RecipeFormData>` 里的 `ingredients[0].name` 也是 Proxy。组件内部用 Proxy 没问题（Vue 自动处理），但跨出组件边界传给非 Vue 的 API（IndexedDB、Web Worker postMessage、structuredClone）时必须剥。

## 对策

在组件的 emit 出口加 `toPlain*` 转换函数，手动递归构造纯对象：

```ts
function toPlainDrafts(drafts: DraftImage[]): DraftImage[] {
  return drafts.map((d) => ({
    id: d.id,
    newBlob: d.newBlob,        // Blob 是原生对象，不是 Proxy，直接传
    existing: d.existing ? { assetId: d.existing.assetId, caption: d.existing.caption } : undefined,
    previewUrl: d.previewUrl,
  }))
}
```

### 为什么不用其他方案

- **`JSON.parse(JSON.stringify())`**：会丢 `Blob`（Blob 不可 JSON 序列化），图片管线下不可用。
- **`structuredClone()`**：Proxy 不可被 structuredClone 克隆，和 IndexedDB 同样的限制。
- **`toRaw()`（Vue 提供）**：只剥最外层 Proxy，嵌套的 reactive 子对象仍是 Proxy，不彻底。
- **在 Dexie 层统一处理**：Dexie 不提供"写入前剥 Proxy"的 hook，且领域层不该知道 Vue 的存在（分层违反）。

手动递归构造虽然啰嗦，但是唯一可靠且保留 Blob 的方案。每个含响应式状态 emit 到服务层的组件出口都要做。

## 适用范围

凡是组件 `emit` 的数据最终流向 `DexieRepository`（经领域服务），都要在 emit 前剥 Proxy：
- `RecipeForm` → `toPlainData`（submit 时）
- `RecipeDetail` → `toPlainDrafts`（handleRecord / saveEdit 时）

未来新增的组件若往服务层传响应式数据，同样遵守。领域服务层（`recipe-service`/`cooking-attempt-service`）接收的数据应为纯对象，不应再处理 Proxy。

## InMemoryRepository 不受影响

`InMemoryRepository` 用 `structuredClone` 深拷贝，但测试里传入的是手动构造的纯对象（非 Proxy），所以测试不会暴露此问题。这也是为什么该 bug 只在浏览器运行时出现，测试全过——**测试若用 Vue 响应式状态构造输入才能捕获此类 bug，但目前测试直接用纯对象**。
