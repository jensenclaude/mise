# MiSE

本地优先的个人菜谱管理 PWA。所有数据存在设备本地的 IndexedDB，无后端、无账号。

## 技术栈

- Vue 3 + TypeScript + Vite
- vite-plugin-pwa（manifest 与 Service Worker）
- Dexie.js（IndexedDB 封装）
- 领域逻辑通过 Repository 接口隔离存储，单元测试用内存实现

## 开发

```bash
npm install
npm run dev        # 启动 dev server
npm test           # 运行测试（watch 模式）
npm run test:run   # 运行测试（单次）
npm run build      # 生产构建到 dist/
npm run preview    # 预览生产构建
```

## 部署

### GitHub Pages（自动）

推送到 `main` 分支时，GitHub Actions 自动构建 `dist/` 并发布到 GitHub Pages。

部署地址：`https://<用户名>.github.io/<仓库名>/`

首次使用前需在仓库设置中开启 GitHub Pages：
**Settings → Pages → Source → GitHub Actions**

### 本地预览生产构建

```bash
npm run build
npm run preview
```

## 安装到设备

### iPhone（Safari 添加到主屏幕）

1. 在 Safari 中打开部署地址
2. 点击底部分享按钮
3. 选择「添加到主屏幕」
4. 确认后主屏幕出现 MiSE 图标，点击即可全屏使用

### 电脑（Chrome / Edge 安装）

1. 在 Chrome 或 Edge 中打开部署地址
2. 地址栏右侧会出现安装图标（或通过菜单「安装 MiSE」）
3. 确认安装后可在桌面/开始菜单启动，以独立窗口运行

## 从 Apple 智能快捷指令导入菜谱

1. 在支持 Apple 智能的 iPhone 上，依次添加「拍照」「询问输入」（文本）和「使用模型」。
2. 在「使用模型」中选择 Cloud 或 Cloud Pro，输出设为文本。粘贴下方提示词，用快捷指令变量替换其中的照片和烹饪要求。
3. 加上「拷贝至剪贴板」，输入选择模型响应。
4. 回到 MiSE，点「导入菜谱」→「读取剪贴板」。也可以在导入窗口手动粘贴 JSON。菜谱草稿会填入新建表单，检查后点「创建」。

可复制到「使用模型」的提示词

```text
根据照片里能辨认的食材和用户要求，写一道中文菜谱。遵守用户的限制。
只输出一个 JSON 对象。保留 format 和 version 的值，并填齐示例中的所有字段。
description 写明份量和菜品特点；difficulty 从 easy、medium、hard 中选择。
每项食材填写 name、amount、unit 和 optional。用量按建议份量给出，不把照片当作称量结果。
用量可填数字或「适量」等厨房用语。optional 使用 true 或 false，只有可省略的食材才填 true。
cookingTime 填预计总分钟数，包括备料和等待。每个步骤的 duration 填预计秒数，两种时间均用整数。
note 写明影响操作的注意事项、照片以外需补充的调味料和估算依据。
辨认不清的食材不要猜测。只有确实不适用或无法给出合理建议的可选字段才填 null。

{
  "format": "mise-recipe-draft",
  "version": 1,
  "title": "番茄炒蛋",
  "description": "两人份，番茄酸甜，鸡蛋嫩滑。",
  "ingredients": [
    {"name": "番茄", "amount": 2, "unit": "个", "optional": false},
    {"name": "鸡蛋", "amount": 3, "unit": "个", "optional": false},
    {"name": "食用油", "amount": 15, "unit": "毫升", "optional": false},
    {"name": "盐", "amount": 1, "unit": "克", "optional": false}
  ],
  "steps": [
    {"description": "番茄切块，鸡蛋打散。", "duration": 180},
    {"description": "热锅倒入一半油，倒入蛋液，翻炒至刚凝固后盛出。", "duration": 120},
    {"description": "用剩余的油炒软番茄并加盐，倒回炒蛋翻匀。", "duration": 240}
  ],
  "cookingTime": 10,
  "difficulty": "easy",
  "note": "食用油和盐是建议补充的基础调味料。用量按两人份估算，番茄炒出汁后再倒回鸡蛋。"
}

照片：插入「拍照」变量
用户要求：插入「询问输入」变量
```

导入窗口也接受 MiSE 单菜谱导出文件里的完整 JSON，导入前会要求确认。

### 快捷指令的 icloud 链接

你可以用下面的链接导入我创建的快捷指令作为参考：https://www.icloud.com/shortcuts/d5de4a742f144f058d18a65165172b6a。

