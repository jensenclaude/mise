# Search 分阶段实现——MVP 仅覆盖菜名与食材

CONTEXT.md 的 Search 词条定义覆盖范围为"菜名、Ingredient.name、Classification、Tag、Collection。同时覆盖 CookingAttempt 的 narrative"。ticket 04（搜索）仅实现菜名 + Ingredient.name 的子串匹配，其余维度（Classification、Tag、Collection、CookingAttempt.narrative）推迟到后续 ticket。

理由：MVP 搜索入口为菜谱列表页的即时过滤输入框，用户核心诉求是"按菜名找"与"按食材找"（spec 用户故事 18-19）。Classification 已有独立的分类筛选 chip 覆盖；Tag / Collection / narrative 搜索需要额外的查询路径与 UI 设计，不属于本 ticket 范围（spec.md 搜索切片明确标注"标签/收藏/attempt 叙述筛选 Later"）。

活跃菜谱过滤（不含回收站）由 Repository.getRecipes() 保证——该方法只返回 deletedAt == null 的菜谱。搜索层（matchesQuery 纯函数 + UI 即时过滤）在此数据集上操作，不重复实现软删过滤逻辑。Repository 接口同时声明 queryRecipesByTitle / queryRecipesByIngredient 供存储层搜索使用，与 UI 的 matchesQuery 共享匹配语义但各自独立编排。
