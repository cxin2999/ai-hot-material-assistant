# AI热点素材收集工具 - 设计文档

## 概述

网页应用，从 aihot API 获取每日 AI 热点信息，支持勾选、编辑素材文字、拖放文件，保存后自动整理文件并生成 JSON 记录。

## 技术架构

- **前端**: 单文件 HTML (原生 JS + CSS)，零依赖
- **后端**: Node.js 原生 http 模块，零 npm 依赖
- **文件存储**: `/Users/charleschen/project/video-project/ai-hot/material/AI-HOT-YYYY-MM-DD/`

## API 端点

### GET /api/hot?date=YYYY-MM-DD
代理请求 `https://aihot.virxact.com/api/public/daily/{date}`（添加 User-Agent 头绕过 403）。
同时检查 `material/AI-HOT-{date}/materials.json` 是否存在，存在则返回已有编辑状态。

### POST /api/save
Body: `{ date: "2026-05-21", materials: [{ id, selected, text, files: ["/path/file.png"] }] }`

1. 创建 `material/AI-HOT-{date}/` 目录
2. 将 files 中的文件移动（cp + rm）到目录下，重命名为 `{序号}-原始文件名.ext`
3. 写入 `materials.json`，记录所有素材（文本+文件路径）
4. 返回成功结果

## 数据模型

### materials.json 格式
```json
{
  "date": "2026-05-21",
  "updatedAt": "2026-05-22T10:30:00Z",
  "items": [
    {
      "id": "section-0-item-0",
      "sourceName": "Qwen：Blog",
      "title": "Qwen3.7：智能体前沿",
      "summary": "Qwen Studio推出...",
      "sourceUrl": "https://qwen.ai/blog?id=qwen3.7",
      "selected": true,
      "materialText": "Qwen：Blog · Qwen3.7 · ...",
      "files": ["1-screenshot.png", "2-demo.mp4"]
    }
  ]
}
```

## 界面布局（紧凑列表）

- 顶部: 日期选择器（默认昨日）+ "获取热点"按钮 + 保存状态提示
- 列表: 每条热点一行
  - 左侧: 勾选框 + sourceName + sourceUrl(新窗口) + title + summary
  - 右侧 (280px): 可编辑 textarea（默认: sourceName · title · summary）+ 文件拖放区
- 底部: "确认保存素材" 按钮

## 交互细节

- 文件拖放: 支持多个文件，拖入后记录文件路径，图片显示缩略图
- 文件预览: 图片用 `<img>`，视频/音频用 HTML5 player，其他文件显示文件名
- 状态恢复: 选择日期时自动加载已有 materials.json
- 保存后显示确认信息，不刷新页面

## 文件结构

```
ai-hot-material-assistant/
├── index.html          # 前端页面
├── server.js           # Node.js 后端
└── docs/superpowers/specs/2026-05-22-ai-hot-material-design.md
```
