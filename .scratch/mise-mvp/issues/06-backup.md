# 06 — Backup（全库导出/导入）

**What to build:**
用户能把整个菜谱库导出成一个备份文件，在新设备上导入还原。定位为"备份/恢复"而非"同步"——多设备各自编辑会分叉，由用户决定以谁为准。导出序列化 Repository 全部表（recipes/versions/attempts/classifications/collections/assets），导入还原后数据往返无损。`.recipe` 单菜文件不在本 ticket。

**Blocked by:** 02 — 菜谱 CRUD

**Status:** ready-for-agent

- [ ] 导出：把 Repository 全部表序列化为一个文件（JSON 或 ZIP），通过浏览器下载保存。
- [ ] 导入：读取备份文件，校验结构，还原全部表到 Repository（覆盖或合并，明确定义策略——MVP 采用覆盖，导入前提示）。
- [ ] 往返无损：导出再导入后，所有表数据一致（含 inTrash 状态、attempt、分类树）。
- [ ] 图片二进制（BinaryAsset）若已存在则一并打包（MVP 无图片，但格式预留）。
- [ ] 领域测试：导出→清空→导入→数据与导出前完全一致。
- [ ] `npm test` 与 `npm run build` 通过。
