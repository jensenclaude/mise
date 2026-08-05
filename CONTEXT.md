# Recipe PWA

一个本地优先的个人菜谱管理应用，核心目的是长期记录菜谱与积累烹饪经验，数据完全归用户所有。

## Language

### 核心三角

**Recipe**:
一道菜的稳定身份与归属，持有该菜的多个版本。Recipe 上有一个 currentVersion 指针，指向用户当前主线在用的 RecipeVersion——新建版本时 current 切到新版本，用户手动切换版本时 current 跟随，打开一道菜即展示其 currentVersion。删除 current 版本时 current 回退到上一个版本；导入 .recipe 时 current 指向最新版本号。
_Avoid_: 菜单（菜单是整个 app，不是单道菜）

**RecipeVersion**:
菜谱内容的一个阶段，由用户显式创建（从上一版本复制而来）。每个版本是一份独立可编辑的完整副本，内容可改；事后改动某一版本不波及其他版本。版本之间通过版本号标记先后，差异由相邻版本 diff 计算（UI 派生，不存入域模型）。
_Avoid_: 菜谱副本、快照、diff 链

**CookingAttempt**:
一次制作的发生记录，核心是"做过一次"这个事实，通过 `(recipeId, 版本号)` 引用所用的 RecipeVersion，不存储菜谱内容本身。含 date（制作日期，YYYY-MM-DD）、createdAt（创建时刻，ISO 时间戳，用于同日多次制作的排序）、narrative（主观叙述，可选——发生什么、哪里失败、家人评价、自己评分、下次怎么改）、ImageReference（成品照等，多个，复用与 RecipeVersion 相同的图片管线）。narrative 可空：用户做了菜但不想写心得时，仍可记一次制作，计数 = 该菜 attempt 条数；"有心得的几次"= narrative 非空的 attempt 条数。attempt 可变——narrative 与 ImageReference 可后补后改（支持"先记发生、后补内容"）；但其对 RecipeVersion 的引用 `(recipeId, 版本号)` 不动，做的是哪个版本就是哪个版本。列表排序：date 倒序，同日按 createdAt 倒序。菜谱版本的事后改动是否影响历史准确性，由用户自行负责，不是 app 的职责。
_Avoid_: 心得、制作记录（作为通用词使用时统一为 CookingAttempt）

### 归类与描述

**Classification**:
一道菜的结构性归属，类似文件夹——一道菜住在且仅住一个分类节点里。分类是一棵可嵌套的树（支持分类之下继续分类），每个节点持有一个父节点引用。默认根分类为家常菜 / 肉类 / 汤类 / 主食 / 饮品 / 西点，用户可新增、编辑、嵌套。
_Avoid_: 目录（指代存储结构时用 Classification）、类别

**Tag**:
一道菜的描述性元信息，可贴多个，用于检索时 filter。与 Classification 的区别：Classification 是单选的"住在哪"（结构性），Tag 是多选的"是什么样"（描述性）。需求中"早餐 / 减脂餐"等横跨多分类的特征归为 Tag 而非 Classification。
_Avoid_: 标记、label（统一用 Tag）

### 删除与回收

**TrashBin**:
被删除的 Classification 子树（连带其下的子分类与菜谱）进入回收站——软删除而非立即销毁。回收站中的内容可整体恢复（回到原位）或彻底删除（永久销毁），用以消除误删风险。进入回收站的内容从正常视图、搜索、统计中完全隐藏，仅在回收站界面可见；需求 §7 的统计只计入活跃数据集，不含回收站内容。删除一道 Recipe 时，其所有版本与 CookingAttempt 一同跟随进回收站；恢复时一并还原。attempt 的意义依附于菜谱，菜谱永久删除时其烹饪历史一并永久销毁。
_Avoid_: 废纸篓、已删除项（统一用 TrashBin）

### 收藏

**Collection**:
用户自建的命名的菜谱分组，一道菜可同时属于多个 Collection（多对多）。系统预置一个默认 Collection「我的最爱」（对应需求 §2 的"是否最爱"），它就是一个普通 Collection，不是布尔字段；用户可删可改。与 Classification 的区别：Classification 是单选的结构性归属（一道菜一个家），Collection 是多选的私人清单（一道菜可进多个夹子）。移除语义也不同：从 Collection 移除一道菜只是断开 recipe↔collection 关系，菜本身不动、不进回收站；而删除 Classification 节点会连带菜进回收站（见 TrashBin）。
_Avoid_: 收藏夹（口语可用，建模统一用 Collection）、清单、分组

### 菜谱内容

**Ingredient**:
菜谱中的一味食材，含 name（食材名）、amount（用量）、unit（单位）、optional（是否可选）。name 为自由字符串，不引用独立的种类实体；语义层级（如"鸡胸肉 ⊂ 鸡肉"）不在此建模，留待 AI 功能处理。
_Avoid_: 配料、材料（统一用 Ingredient）

**IngredientLibrary**:
系统维护的全局食材库，由用户用过的所有 Ingredient name 去重汇总而成。输入食材时从库中联想选词，但不强制选择——新食材随时可加入。目的在于让命名趋向一致，为需求 §4「按食材搜索」与 §9「根据冰箱食材推荐」提供字符串匹配的基础，不解决真正的语义层级匹配。
_Avoid_: 食材字典、食材列表（统一用 IngredientLibrary）

**Step**:
菜谱的一道制作步骤，含 order（顺序）、description（描述）、duration（该步时长，可选）、image（该步配图，可选）。duration 为可选字段，用户可只填整道菜的总时间而不拆到每步。
_Avoid_: 步骤、做法（统一用 Step）

**cookingTime**:
RecipeVersion 上的整道菜总烹饪时间，与 Step.duration 各自独立、不强求一致（烹饪含未体现在步骤中的准备/等待时间）。各 Step.duration 之和由 UI 派生为提示展示（如"各步合计 35 分钟"），不存入域模型、不约束数据。
_Avoid_: 时长、制作时间（统一用 cookingTime）

**Note**:
RecipeVersion 上的自由文本块，归并需求 §2 中的菜品特点、注意事项、营养说明三类信息。一个 RecipeVersion 一个 Note，随版本走——新建版本时从上一版本复制，可改。不建结构化子字段；未来若引入 AI 营养分析，再单独建模。
_Avoid_: 备注、说明、tips（统一用 Note）

**difficulty**:
RecipeVersion 上的难度属性，枚举值（如简单 / 中等 / 复杂），用于按难度筛选。独立于 Note。
_Avoid_: 难度等级（统一用 difficulty）

### 图片

**BinaryAsset**:
图片的二进制资源本体（经 resize + webp 压缩后存储，封面 1024px、步骤图 720px）。持有一个 refCount——新增 ImageReference 指向它时 +1，删除 ImageReference 时 -1，归零则立刻物理删除 asset（不进 TrashBin，asset 是底层资源非用户可见）。核心约束：所有 ImageReference 的增删必须和 refCount 更新在同一个 Dexie 事务内。菜谱软删不断开引用、不动 refCount；只有彻底删除菜谱时才删其 ImageReference 并递减 refCount。
_Avoid_: 图片文件、blob（统一用 BinaryAsset）

**ImageReference**:
对一张图片的引用，指向一个 BinaryAsset（多对一），本身不存二进制。不做内容哈希去重——去重只发生在显式引用复用场景（版本复制时抄 assetId）。RecipeVersion 的封面、每个 Step 的配图、CookingAttempt 的成品照各自是 ImageReference 集合（数组，可多张），不限于单张。
_Avoid_: 图片、image（指代引用时统一用 ImageReference）

### 导出与分享

**.recipe 文件**:
一道菜的完整可移植数字资产，为 ZIP 格式（含 manifest.json + recipe.json + assets/）。导出时承载该菜的全部 RecipeVersion、全部 CookingAttempt 及全部图片——版本演进史与烹饪经验一并带走，不裁剪。导入方获得完整数据，可自行删减。导出对象是 RecipeDTO（从 Domain Model 转换），非数据库对象，避免存储结构污染协议（design_doc §13）。文件内 recipe.json 为多版本嵌套结构，而非 design_doc §9 示例的单版本扁平结构。
_Avoid_: 菜谱文件、recipe 包（统一用 .recipe 文件）

### 备份与恢复

**Backup**:
整个菜谱库（IndexedDB 全部数据）的一次性快照导出，打成一个备份文件。用于设备间搬运或灾备恢复，定位为"备份/恢复"而非"同步"——多设备各自编辑会产生分叉，由用户自行决定以谁为准。不引入同步状态等域概念，域模型保持单设备本地视角。自动云同步为未来方向，不在 MVP 范围（design_doc §18）。
_Avoid_: 同步、镜像（统一用 Backup，且明确非同步语义）

### 检索与视图

**Search**:
跨菜谱本体的检索，覆盖菜名、Ingredient.name、Classification、Tag、Collection。同时覆盖 CookingAttempt 的 narrative——"太咸"等失败经验可被搜出，呼应"积累经验、方便回顾"的核心目的。TrashBin 中的内容不参与搜索。

**recentlyEditedSlot**:
一个单值槽，存当前最近在编辑的 RecipeId（不是 RecipeVersionId）。谁在编辑就替换这个槽——用户编辑某道菜时，槽指向该菜。打开 app 的"最近修改"入口即跳到槽指向的菜。需求 §7 的"最近新增"已去除，只保留这个最近修改槽。

### 编辑与保存

**ManualSave**:
编辑菜谱/制作记录时，所有字段（文本与图片引用）均为草稿状态，点保存才统一提交到 Repository。不走自动保存——图片引用增删是不可逆操作（删引用 → refCount 递减 → 归零物理删 asset），手动保存让全部引用变更在一个事务内提交，refCount 一致性风险最低。保护：`beforeunload` 拦截带草稿离开 + 表单"未保存"指示器。覆盖原 MVP 的自动保存决定（见 ADR-0006）。提交前必须将 Vue 响应式 Proxy 剥成纯对象（见 ADR-0007）。
_Avoid_: 自动保存、autosave（本项目已弃用此语义）
