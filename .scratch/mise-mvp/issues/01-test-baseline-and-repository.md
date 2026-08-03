# 01 — 测试基线与 Repository 接口

**What to build:**
为项目建立测试基础设施（Vitest），并定义领域逻辑与存储之间的隔离边界——`Repository` 接口及其内存实现。这是整个 MVP 的测试 seam：后续所有领域规则（版本指针、级联软删、搜索过滤、备份往返）都通过此接口的内存实现验证，不依赖真实 IndexedDB 或 Vue 渲染。本 ticket 不产出用户可见功能，但让后续每个 ticket 能以 red-green 方式构建。

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] 安装 Vitest 并配置（`vitest`、如需 DOM 测试装 `jsdom`；`package.json` 增加 `test` 脚本）。
- [ ] 定义 `Repository` 接口，覆盖后续所需操作（recipe/version/attempt/classification/collection/asset 的 CRUD、按标题/食材查询、软删/列回收站/恢复/彻底删、全库导出/导入）。接口方法签名用 CONTEXT.md 领域类型。
- [ ] 实现 `InMemoryRepository`（内存 Map 实现），满足接口契约。
- [ ] 写至少一个领域规则测试作为范式（如"创建 recipe 后能按 id 取回"），针对 `InMemoryRepository` 跑通。
- [ ] `npm test` 通过；`npm run build` 仍通过。
