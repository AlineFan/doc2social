# doc2social

## Skills

### gzh-layout-cloner

提取公众号文章的 CSS 排版结构，保存为可复用模板；也可以将 Markdown 套入已有模板，生成可直接复制到公众号编辑器的 inline-style HTML。

内置公众号模板默认使用“绿色科技”，也支持苹方周刊、极简墨白、极简代码和莫兰迪。

### note-to-xhs

将一篇 Obsidian Markdown 笔记渲染成可发布的小红书 3:4 图文卡片，并生成小红书标题、正文文案和标签。

支持极简风、X长文、莫兰迪、彩色卡、茶色笺、原木笺、点阵纸。短文可单卡导出，长文自动分页。

## 网页版图文卡片

打开 `index.html` 后进入「小红书」。浏览器直接读取所选文件，不写入 Obsidian。切换笔记前请保存正文和导出结果，视频参数仅在当前页面生效。

- **Live 实况图**。可直接选视频，也可把包含笔记与附件的文件夹一起载入。建议将 `![[附件/演示.mov]]` 或 `![](附件/演示%20A.mp4)` 独立成段。请使用浏览器可解码的文件，优先选 H.264 MP4。iPhone 实况照片请先导出视频。PNG 与公众号保留起始帧。
- **实况导出**。使用支持 WebCodecs 的桌面 Chrome 打开「Live 实况图」，设起点、画幅、3/5/8 秒和倍速。原速每页可选一条原声。同一附件共用设置。解压 ZIP，保留每个 .pvt 包的完整结构，从 Mac 隔空投送至 iPhone 检查实况效果。普通页保留 PNG。

离线回归使用 `node test/web-render.cjs` 和 `node test/live-card.cjs`，需本机 Chrome，视频测试另需 ffmpeg。网页依赖许可见 `web/doc2/`。

## 安装

```bash
git clone https://github.com/AlineFan/doc-to-social-render.git
cd doc-to-social-render
```

在 Codex 中打开该目录即可使用项目内的 `.agents/skills/`：

- `gzh-layout-cloner`
- `note-to-xhs`
