# 02 — 菜谱 CRUD（含分类归位、标签录入、自动保存、软删原语）

**What to build:**
打通"记一道菜"的完整垂直路径：用户新建一道菜谱（菜名、食材、步骤、分类、标签、烹饪时间、难度、备注），自动保存到本地，能在列表里看到、点开查看、编辑任意字段（改动即时持久化），以及删除。每道菜隐式持有一个 RecipeVersion（versionNumber=1，currentVersionId 指向它）——versions 数组与指针字段就绪但 UI 不暴露版本概念。删除采用软删原语（写入 inTrash 标志，从正常视图移除），TrashBin 的恢复/彻底删界面在 ticket 05。

**Blocked by:** 01 — 测试基线与 Repository 接口

**Status:** ready-for-agent

- [ ] 新建菜谱表单：菜名（必填）、食材（name/amount/unit/optional，可多行）、步骤（order/description，可多行）、分类（从默认 6 个选，单选）、标签（多选 + 联想已有标签 + 可新增）、烹饪时间、难度、备注。
- [ ] 提交即创建：生成 Recipe + 隐式 RecipeVersion（v1），currentVersionId 指向它，写入 Repository。
- [ ] 菜谱列表：展示每道菜当前版本的菜名，按分类可浏览。
- [ ] 查看菜谱：点开看完整内容。
- [ ] 编辑菜谱：任意字段可改，改动自动保存（防抖或即时写入 Repository）。
- [ ] 删除菜谱：软删（inTrash=true），从列表移除；其版本与 attempt 一并标记（attempt 级联在 ticket 03/05 完善，本 ticket 先标记 recipe+version）。
- [ ] 领域测试：创建→取回一致；编辑后持久化；软删后不出现在正常列表。
- [ ] `npm test` 与 `npm run build` 通过。
