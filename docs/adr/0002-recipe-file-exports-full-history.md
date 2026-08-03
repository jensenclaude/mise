# .recipe 文件导出完整版本与烹饪历史

design_doc §9 的 recipe.json 示例是单版本扁平结构，按此实现 `.recipe` 导出会只承载当前版本、丢掉版本演进史与 CookingAttempt。但本应用的核心差异化是"积累烹饪经验"（需求长期记录 + Q1 定的 CookingAttempt），且"数据完全归用户所有"要求导出时给出全部数据而非由 app 替用户裁剪。选择让 `.recipe` 文件导出一道菜的全部 RecipeVersion、全部 CookingAttempt 及全部图片，recipe.json 为多版本嵌套结构。代价是文件比单版本大，但文本为 KB 级、图片经 BinaryAsset 共享去重（ADR 见语境），实际增量有限。此决定影响 `.recipe` 协议结构，一旦有外部文件流通即难反转。
