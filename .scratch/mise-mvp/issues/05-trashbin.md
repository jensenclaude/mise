# 05 — TrashBin 界面与级联软删

**What to build:**
让删除可撤销、可永久清理，且级联安全。回收站界面列出所有软删项，支持整体恢复（回原位）与彻底删除（永久销毁）。级联规则：删分类→其下子分类与菜谱（含版本与 attempt）进回收站；删菜谱→版本与 attempt 跟随。回收站内容从正常视图、搜索、统计完全隐藏。彻底删除时连带销毁其 attempt 历史。

**Blocked by:** 02 — 菜谱 CRUD, 03 — CookingAttempt

**Status:** ready-for-agent

- [ ] 回收站界面：列出 inTrash=true 的菜谱与分类，按删除时间倒序。
- [ ] 恢复：将选中项（连同其版本与 attempt）inTrash 置 false，回到原位。
- [ ] 彻底删除：永久从 Repository 移除菜谱及其全部版本与 attempt。
- [ ] 级联软删：删除分类节点时，其子树（子分类 + 子树下的菜谱 + 各菜的版本与 attempt）一并 inTrash=true。
- [ ] 可见性：回收站内容不出现在正常列表、搜索结果、统计中。
- [ ] 领域测试：软删→进回收站→恢复→回原位；彻底删→永久销毁含 attempt；分类级联；回收站内容被正常查询排除。
- [ ] `npm test` 与 `npm run build` 通过。
