# 07 — PWA 部署配置

**What to build:**
让 app 能部署到 HTTPS 静态托管并安装到设备。配置 GitHub Pages 自动部署（推到分支即发布），验证 PWA manifest 与 Service Worker 在生产构建下正常，确认 iPhone（Safari 添加到主屏幕）与电脑（Chrome/Edge 安装）可安装。多设备数据通过 ticket 06 的 Backup 手动搬运。

**Blocked by:** 02 — 菜谱 CRUD

**Status:** ready-for-agent

- [ ] GitHub Actions 工作流：推到主分支时构建 `dist/` 并发布到 GitHub Pages。
- [ ] 配置 `vite.config.ts` 的 `base` 路径以匹配 Pages 子路径（如需）。
- [ ] 验证生产构建的 manifest.webmanifest 与 sw.js 正常注册。
- [ ] 文档：在 README 记录部署地址与 iPhone/电脑安装步骤。
- [ ] `npm run build` 产出可安装的 PWA。
