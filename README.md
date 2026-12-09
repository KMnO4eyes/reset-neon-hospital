# RESET ·《再见之前》

近未来悬疑剧情向文字冒险 RPG：人类与 AI 共治的赛博都市，人类存续局调查员被卷入无限流副本的故事。本仓库包含游戏成品网页、源码、分层美术素材、角色立绘与剧情策划文档。

## 在线试玩

部署在 GitHub Pages：https://kmno4eyes.github.io/reset-neon-hospital/

也可以直接打开 `v2/dist/index.html` 离线试玩；`v2/dist/video` 为配套剧情视频，需与网页一起保留。

## 目录结构

```
├── v2/                     # 游戏工程
│   ├── src/                # 游戏源码与运行素材
│   ├── public/video/       # 视频源文件（构建时复制到 dist/video）
│   ├── dist/              # 构建成品网页（可直接试玩）
│   ├── art_src/            # 分层美术源文件与生成中间稿
│   ├── tools/              # 辅助脚本
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   └── tsconfig.json
├── 角色立绘/                # 角色原图立绘
├── design/                 # 剧情策划案（含剧透）
├── prompt/                 # 问询规则、NPC 提示词与验收用例（含剧透）
└── 先读我.txt
```

## 本地二次开发

环境要求：Node.js 22 或更高版本。

```bash
cd v2
npm ci
npm run dev      # 本地开发，打开终端显示的地址
npm run build    # 构建，成品输出到 v2/dist
```

技术栈：Vite 6 + TypeScript，`vite-plugin-singlefile` 将页面 JS/CSS 内联为单文件；大体量剧情视频作为独立资源放在 `public/video/`，不内联。

## AI 连接设置

游戏默认使用本地规则问询。如需开启 AI 问答与评审，在游戏设置中自行填写服务地址、模型名和 API Key；代码与仓库中不存储任何密钥，Key 仅保存在当前浏览器本地。

## 备注

- `design/`、`prompt/` 目录包含剧情结局与规则设定，未通关前阅读会剧透。
- 美术分层源文件与角色原图保留在 `v2/art_src/` 与 `角色立绘/`，用于后续修图与重绘。
