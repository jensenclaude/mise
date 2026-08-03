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

## 数据备份

多设备间通过备份文件手动搬运，非自动同步：

- **导出**：列表页点「导出备份」，下载完整菜谱库 JSON 文件
- **导入**：列表页点「导入恢复」，选择备份文件覆盖当前数据

导入会覆盖当前全部数据，请谨慎操作。
