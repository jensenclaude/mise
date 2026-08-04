# 图片资源采用引用计数，归零即物理删除

BinaryAsset（图片二进制本体）可被多个 ImageReference 共享引用（版本复制时抄 assetId 复用，不做内容哈希去重——见 CONTEXT.md）。为管理 asset 生命周期，采用引用计数：每个 BinaryAsset 持有 refCount，新增 ImageReference 指向某 asset 时 +1，删除 ImageReference 时 -1，refCount 归零则立刻物理删除 asset（不进 TrashBin——asset 是底层资源非用户可见，归零即代表所有引用已真删，无需恢复语义）。

核心约束：所有 ImageReference 的增删必须和对应 asset 的 refCount 更新在同一个 Dexie 事务内，否则计数漂移会导致 asset 泄漏（虚高永不归零）或误删（虚低、引用尚存却删 asset、图片裂开）。曾考虑延迟 GC（mark-sweep，扫全库找无引用 asset 定期清理），但选引用计数是为了即时精确释放——代价是这个事务约束，实现时每处增删引用都必须遵守。

菜谱软删（deletedAt）不断开 ImageReference、不动 refCount、不删 asset；只有彻底删除菜谱（permanentlyDeleteRecipe）时才删其 ImageReference 并递减 refCount，可能归零删 asset。
