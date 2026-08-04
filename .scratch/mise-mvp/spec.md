# MiSE MVP Spec

Status: ready-for-agent

## Problem Statement

用户（个人）想要一套干净简洁、易维护的个人专属电子菜单，用于长期记录和管理自己积累的菜谱与烹饪经验——不仅能记"这道菜怎么做"，还能记"我做过几次、每次哪里失败、下次怎么改"。现有菜谱 app 多为静态展示或服务端托管，既不支持个人烹饪经验的长期积累，也不让用户真正拥有数据。用户希望数据完全归自己、离线可用、能在手机和电脑间搬运，且维护成本极低，适合零基础长期使用。

## Solution

一个本地优先（local-first）的 PWA 应用 MiSE。所有数据存在设备本地的 IndexedDB，无后端、无账号。用户可以创建和编辑菜谱、为每次制作记录烹饪心得（CookingAttempt）、按菜名或食材搜索、用分类和标签归位、误删可从回收站恢复、通过全库备份在设备间搬运数据。数据结构已为未来功能（多版本演进、嵌套分类、收藏夹、图片管线、`.recipe` 单菜分享）预留就绪，但 MVP 只暴露核心子集的 UI。

领域语言、架构决策详见 `CONTEXT.md` 与 `docs/adr/`。

## User Stories

### 菜谱 CRUD

1. 作为用户，我想新建一道菜谱（填菜名、食材、步骤、分类、标签、烹饪时间、难度、备注），这样能开始记录一道菜。
2. 作为用户，我想编辑已有菜谱的任意字段，这样能修正或完善菜谱内容。
3. 作为用户，我想编辑菜谱时有"未保存"提示且离开时会被拦截，点保存才提交（含图片引用），这样避免误操作丢图、且不会忘保存丢数据。
4. 作为用户，我想查看一道菜的完整内容（食材、步骤、备注等），这样能照着做菜。
5. 作为用户，我想删除一道菜谱，这样能清理不需要的菜。
6. 作为用户，我想看到一个菜谱列表（展示当前版本的菜名），这样能浏览我所有的菜。

### CookingAttempt（烹饪经验积累）

7. 作为用户，我想为某道菜记一次制作（选日期、可选写叙述、可选贴图片引用），这样能记录"做过一次"这个事实。
8. 作为用户，我想记制作时可以不写任何叙述（只记次数），这样即使没心得也能累计做过几次。
9. 作为用户，我想事后回来给某条制作记录补写叙述或补图片，这样能"先记发生、后补内容"。
10. 作为用户，我想在某道菜下看到它所有的制作记录（按时间倒序），这样能回顾这道菜的烹饪历史。
11. 作为用户，我想看到某道菜总共做过几次（制作记录条数），这样能知道这道菜的熟练度。

### 分类（平级）

12. 作为用户，我想给一道菜归一个分类（家常菜/肉类/汤类/主食/饮品/西点），这样能把菜归类存放。
13. 作为用户，我想新增自定义分类，这样能扩展分类（如凉菜、节日菜）。
14. 作为用户，我想编辑或删除分类，这样能管理分类列表。
15. 作为用户，我想按分类浏览菜谱列表，这样能快速定位某一类菜。

### 标签

16. 作为用户，我想给一道菜贴多个标签（快手菜/下饭菜/早餐/减脂餐等），这样能从多个维度描述这道菜。
17. 作为用户，我想录入标签时从已有标签联想选词，这样命名能保持一致。

### 搜索

18. 作为用户，我想按菜名搜索菜谱，这样能快速找到"那道叫什么鸡的菜"。
19. 作为用户，我想按食材搜索菜谱，这样能根据冰箱里的食材决定做什么。

### 回收站

20. 作为用户，我想删除的菜谱先进回收站而不是永久消失，这样误删了能找回。
21. 作为用户，我想在回收站里恢复一道菜（连同它的版本和制作记录），这样能撤销误删。
22. 作为用户，我想在回收站里彻底删除一道菜，这样能永久清理。
23. 作为用户，我想删除分类时，分类下的菜谱也进回收站（不丢失），这样整理分类不会误伤菜谱。
24. 作为用户，我想回收站里的内容不出现在正常列表、搜索和统计里，这样活跃视图干净不被干扰。

### 备份与恢复

25. 作为用户，我想把整个菜谱库导出成一个备份文件，这样能搬到另一台设备或灾备。
26. 作为用户，我想导入一个备份文件还原整个菜谱库，这样能在新设备上恢复我的数据。

### 手动保存与本地优先

27. 作为用户，我想在完全离线的情况下使用 app 的所有功能，这样不依赖网络。
28. 作为用户，我想数据只存在我的设备上，没有账号、没有服务器，这样数据完全归我所有。

### PWA 安装

29. 作为用户，我想在 iPhone 上用 Safari 把 app 加到主屏幕，这样能像原生 app 一样全屏使用。
30. 作为用户，我想在电脑上用 Chrome/Edge 安装 app 为独立窗口，这样能桌面快捷启动。

## Implementation Decisions

### 技术栈

- Vue 3 + TypeScript + Vite，vite-plugin-pwa 提供 manifest 与 Service Worker。
- Dexie.js 封装 IndexedDB。
- 领域逻辑通过 Repository 接口隔离存储，Dexie 是该接口的一个实现。

### 数据模型（对齐 CONTEXT.md 与 recipe.schema.json）

核心实体已定义于 `src/db.ts`：Recipe、RecipeVersion、CookingAttempt、Classification、Collection、BinaryAsset、Ingredient、Step、ImageReference、Note（归入 RecipeVersion.note）、difficulty、cookingTime。MVP 使用这些结构的子集，但表结构与字段完整就绪。

### Repository 接口（测试 seam）

领域逻辑不直接依赖 Dexie，而是依赖一个 `Repository` 接口（如 `getRecipe`/`putRecipe`/`putVersion`/`queryRecipesByTitle`/`softDeleteRecipe`/`listTrash`/`restoreFromTrash` 等）。单元测试用内存实现，真实运行时用 Dexie 实现。这是唯一的测试 seam——领域规则（版本指针、级联软删、搜索过滤、备份序列化完整性）全部在此层验证。UI 层与 Dexie 层不进单元测试。

### MVP 实现切片

- **菜谱 CRUD**：每道菜只有一个隐式 RecipeVersion（versionNumber=1，currentVersionId 指向它）。versions 数组与 currentVersionId 字段已就绪，但 UI 不暴露版本切换/复制/diff。
- **CookingAttempt**：支持记一次制作（date + 可选 narrative + imageRefs 字段就绪但 MVP 不接图片上传）、看历史列表、计数。attempt 可后补后改 narrative。引用 `(recipeId, versionNumber)` 不动。
- **分类**：平级列表，默认 6 个 + 增删改。parentId 字段就绪但 UI 不暴露嵌套。
- **标签**：录入期可贴可存（多选输入 + 联想），按标签筛选不进 MVP。
- **搜索**：菜名 + 食材（Ingredient.name）字符串匹配。标签/收藏/attempt 叙述筛选 Later。
- **TrashBin**：软删除（deletedAt/inTrash 标志），回收站界面，恢复/彻底删除。删分类连菜、删菜连版本与 attempt 级联进回收站。回收站内容从正常视图/搜索/统计隐藏。
- **Backup**：全库导出为一个文件（序列化所有表），导入还原。`.recipe` 单菜文件 Later。
- **手动保存**：编辑期所有字段（文本与图片引用）为草稿状态，点保存才统一提交到一个事务（含 refCount 变更）。`beforeunload` 拦截带草稿离开 + "未保存"指示器。覆盖原自动保存决定（见 ADR-0006）。
- **图片**：字段与 assets 表就绪，UI 不暴露上传。Later。

### 架构决策（引用 ADR）

- `docs/adr/0001-nested-classification-tree.md`：分类为嵌套树（MVP 仅平级 UI）。
- `docs/adr/0002-recipe-file-exports-full-history.md`：`.recipe` 导出完整历史（Later，MVP 做 Backup）。
- `docs/adr/0003-no-reservation-for-friend-comments.md`：不为社交留言预留域模型。

## Testing Decisions

### 什么算好测试

只测外部行为（领域规则），不测实现细节。测试针对 `Repository` 接口的内存实现跑，不依赖真实 IndexedDB 或 Vue 渲染。测试应能描述业务规则（如"删除分类时，其下菜谱进入回收站"），而非"Dexie 的 put 被调用"。

### 待测模块

- 版本指针维护：新建菜谱时 currentVersionId 正确指向唯一版本；删除 current 版本时回退（MVP 仅一条所以主要测指针一致性）。
- CookingAttempt 引用：attempt 的 `(recipeId, versionNumber)` 指向存在的版本；计数正确；narrative 可空可后补。
- TrashBin 级联软删：删分类 → 其下菜谱+版本+attempt 进回收站；删菜谱 → 版本+attempt 进回收站；恢复时一并还原；彻底删除时永久销毁。
- 回收站可见性：回收站内容不出现在正常查询/搜索/统计中。
- 搜索过滤：菜名匹配、食材名匹配、大小写/空白容错。
- Backup 完整性：导出 → 导入后，所有表数据一致（往返无损）。
- 手动保存：草稿状态不写 Repository，保存后数据持久化且 refCount 一致（可通过 Repository 接口验证）。

### Prior art

新项目，无既有测试。建立 `src/domain/` 下的领域服务 + 内存 Repository 测试为首个范式。

## Out of Scope

- 版本机制 UI（复制版本、diff 展示、版本切换）——数据结构就绪，UI Later。
- 图片上传与压缩管线（BinaryAsset/webp）——字段就绪，UI Later。
- `.recipe` 单菜文件导入导出——Later，MVP 用 Backup。
- 收藏夹（Collection）——表就绪，UI Later。
- 分类嵌套 UI——parentId 就绪，嵌套操作 Later。
- 按标签/收藏/attempt 叙述搜索筛选——Later。
- AI 功能（生成菜谱/推荐/购物清单/菜单规划/拍照生成）——Later。
- 好友留言/社交——Later（需架构范式转变，见 ADR-0003）。
- 云同步/多设备自动一致——Later（MVP 用 Backup 快照）。
- 营养分析——Later。

## Further Notes

- 部署：构建产出 `dist/`，托管到 HTTPS 静态服务（如 GitHub Pages）。iPhone 用 Safari「添加到主屏幕」安装；电脑用 Chrome/Edge 安装。多设备数据通过 Backup 手动搬运，非自动同步。
- 项目骨架已搭好（`package.json`、`vite.config.ts`、`src/db.ts`、`src/App.vue`、`src/main.ts`），构建与 dev server 已验证通过。
- 领域模型完整定义见 `CONTEXT.md`；数据 schema 见 `recipe.schema.json`。
- 后续 ticket 拆分将按依赖顺序：Repository 接口与领域服务 → 菜谱 CRUD → CookingAttempt → 分类/标签 → 搜索 → TrashBin → Backup → PWA 部署配置。
