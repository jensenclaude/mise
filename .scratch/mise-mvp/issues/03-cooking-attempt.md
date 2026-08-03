# 03 — CookingAttempt（记制作、看历史、计数、后补）

**What to build:**
让 app 能积累烹饪经验：用户可以为某道菜记一次制作（选日期、可选写叙述），事后能补写叙述，能在菜谱下看到所有制作记录（按时间倒序），并看到这道菜总共做过几次。narrative 可空——只记次数不写心得也成立。attempt 引用 `(recipeId, versionNumber)`，引用本身不动；narrative 与 imageRefs（字段就绪，MVP 不接图片上传）可后补后改。

**Blocked by:** 02 — 菜谱 CRUD

**Status:** ready-for-agent

- [ ] 在菜谱详情页加"记一次制作"入口：选日期（默认今天）、可选写叙述。
- [ ] 创建 CookingAttempt：引用当前菜的 `(recipeId, currentVersion.versionNumber)`，写入 Repository。
- [ ] 制作记录列表：在菜谱详情页按时间倒序展示该菜所有 attempt（日期 + 叙述，叙述为空显示"未填写"）。
- [ ] 计数：菜谱详情页展示"做过 N 次"（attempt 条数）。
- [ ] 后补编辑：能回来给某条 attempt 补写或修改 narrative（引用 versionNumber 不变）。
- [ ] 软删级联：菜谱软删时其 attempt 一并标记 inTrash（与 ticket 02 协同）。
- [ ] 领域测试：记制作→计数正确；narrative 可空可后补；引用版本号不变；软删后 attempt 隐藏。
- [ ] `npm test` 与 `npm run build` 通过。
