# 04 — 搜索（菜名 + 食材）

**What to build:**
用户能按菜名或食材找到菜谱——"那道叫什么鸡的菜"和"我有鸡肉能做什么"。搜索覆盖当前版本（currentVersion）的菜名与 Ingredient.name，字符串匹配（大小写/首尾空白容错）。仅搜活跃菜谱（不含回收站）。标签/收藏/attempt 叙述筛选不在本 ticket。

**Blocked by:** 02 — 菜谱 CRUD

**Status:** ready-for-agent

- [ ] 搜索入口：输入框，输入关键词即时过滤菜谱列表。
- [ ] 匹配范围：当前版本菜名 + 该版本所有 Ingredient.name。
- [ ] 匹配规则：子串、忽略大小写、忽略首尾空白。
- [ ] 只返回活跃菜谱（inTrash=false）。
- [ ] 空关键词时恢复完整列表。
- [ ] 领域测试：按菜名命中、按食材命中、大小写容错、回收站菜谱不命中。
- [ ] `npm test` 与 `npm run build` 通过。
