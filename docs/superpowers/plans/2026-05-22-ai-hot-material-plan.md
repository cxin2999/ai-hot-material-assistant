# AI热点素材收集工具 - Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a web app to fetch daily AI hot news, select/edit items, drag files as materials, and save organized materials to local filesystem.

**Architecture:** Single-file HTML frontend + Node.js backend (zero npm deps). Backend proxies the aihot API (bypassing 403), handles file uploads, and manages material directories. Frontend uses vanilla JS with FileReader for previews and FormData for file uploads.

**Tech Stack:** HTML5 + CSS3 + vanilla JS (frontend), Node.js http module only (backend)

**Note on file handling:** Browsers cannot access absolute file paths from drag-and-drop for security reasons. Instead, files are read in the browser for preview, then content is uploaded to the server on save. The server writes files to the material directory and records relative paths in JSON. This achieves the same practical result — files end up in the right directory with correct naming.

---

## File Structure

```
ai-hot-material-assistant/
├── index.html    # Frontend (all HTML, CSS, JS)
├── server.js     # Backend (Node.js, zero deps)
└── package.json  # Script definitions only
```

### Boundaries

- **index.html**: All UI rendering, event handling, file drag/drop, file preview, state management. Communicates with backend via fetch().
- **server.js**: HTTP request routing, API proxying, file system operations (mkdir, writeFile, readFile), multipart form parsing. Serves static files and material previews.
- No shared code between them — the API contract is the interface.

---

### Task 1: Project scaffolding and server.js

**Files:**
- Create: `server.js`
- Create: `package.json`

- [ ] **Step 1: Create package.json**

```json
{
  "name": "ai-hot-material-assistant",
  "version": "1.0.0",
  "description": "AI热点素材收集工具",
  "scripts": {
    "start": "node server.js"
  }
}
```

- [ ] **Step 2: Write server.js — imports, config, MIME types**

```javascript
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const PORT = 3456;
const MATERIAL_BASE = '/Users/charleschen/project/video-project/ai-hot/material';
const AIHOT_API = 'https://aihot.virxact.com/api/public/daily';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};
```

- [ ] **Step 3: Write server.js — helper functions (CORS, JSON response, parse body, parse multipart)**

```javascript
function setCORS(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

function sendJSON(res, code, data) {
  setCORS(res);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { resolve(null); }
    });
  });
}

function parseMultipart(req, boundary) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const buffer = Buffer.concat(chunks);
      const parts = [];
      const str = buffer.toString('binary');
      const boundaryMarker = '--' + boundary;
      const sections = str.split(boundaryMarker).slice(1, -1);

      for (const section of sections) {
        const headerEnd = section.indexOf('\r\n\r\n');
        if (headerEnd === -1) continue;
        const headerStr = section.slice(0, headerEnd);
        const bodyStart = headerEnd + 4;
        let body = section.slice(bodyStart);
        if (body.endsWith('\r\n')) body = body.slice(0, -2);

        const nameMatch = headerStr.match(/name="([^"]+)"/);
        const filenameMatch = headerStr.match(/filename="([^"]+)"/);
        if (!nameMatch) continue;

        parts.push({
          name: nameMatch[1],
          filename: filenameMatch ? filenameMatch[1] : null,
          data: filenameMatch ? Buffer.from(body, 'binary') : body,
        });
      }
      resolve(parts);
    });
  });
}
```

- [ ] **Step 4: Write server.js — proxy aihot API function**

```javascript
function fetchHotData(dateStr) {
  return new Promise((resolve, reject) => {
    const url = `${AIHOT_API}/${dateStr}`;
    https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
    }, (apiRes) => {
      let data = '';
      apiRes.on('data', (chunk) => { data += chunk; });
      apiRes.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}
```

- [ ] **Step 5: Write server.js — materials file helpers**

```javascript
function getMaterialDir(dateStr) {
  return path.join(MATERIAL_BASE, `AI-HOT-${dateStr}`);
}

function loadMaterials(dateStr) {
  const dir = getMaterialDir(dateStr);
  const filePath = path.join(dir, 'materials.json');
  if (fs.existsSync(filePath)) {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  }
  return null;
}

function saveMaterials(dateStr, data) {
  const dir = getMaterialDir(dateStr);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const filePath = path.join(dir, 'materials.json');
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}
```

- [ ] **Step 6: Write server.js — request router and server startup**

```javascript
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // CORS preflight
  if (req.method === 'OPTIONS') {
    setCORS(res);
    res.writeHead(204);
    return res.end();
  }

  // GET /api/hot?date=YYYY-MM-DD
  if (req.method === 'GET' && pathname === '/api/hot') {
    const dateStr = url.searchParams.get('date');
    if (!dateStr) return sendJSON(res, 400, { error: 'Missing date param' });

    try {
      const hotData = await fetchHotData(dateStr);
      const saved = loadMaterials(dateStr);

      // Merge saved state into hot data
      if (saved && saved.items) {
        for (const section of hotData.sections) {
          for (let i = 0; i < section.items.length; i++) {
            const item = section.items[i];
            const existing = saved.items.find(
              (s) => s.sourceUrl === item.sourceUrl && s.title === item.title
            );
            if (existing) {
              item._selected = existing.selected;
              item._materialText = existing.materialText;
              item._files = existing.files || [];
            }
          }
        }
      }
      return sendJSON(res, 200, hotData);
    } catch (e) {
      return sendJSON(res, 500, { error: e.message });
    }
  }

  // POST /api/save — multipart: metadata JSON + files
  if (req.method === 'POST' && pathname === '/api/save') {
    const contentType = req.headers['content-type'] || '';
    if (!contentType.includes('multipart/form-data')) {
      return sendJSON(res, 400, { error: 'Expected multipart/form-data' });
    }

    const boundary = contentType.split('boundary=')[1];
    if (!boundary) return sendJSON(res, 400, { error: 'Missing boundary' });

    try {
      const parts = await parseMultipart(req, boundary);
      const metaPart = parts.find((p) => p.name === 'metadata');
      if (!metaPart) return sendJSON(res, 400, { error: 'Missing metadata' });

      const metadata = JSON.parse(metaPart.data);
      const dateStr = metadata.date;
      const dir = getMaterialDir(dateStr);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      // Collect existing files to preserve them
      const existing = loadMaterials(dateStr);
      const existingFiles = new Set();
      let maxExistingNum = 0;
      if (existing) {
        for (const item of existing.items) {
          for (const f of (item.files || [])) {
            existingFiles.add(f);
            const numMatch = f.match(/^(\d+)-/);
            if (numMatch) maxExistingNum = Math.max(maxExistingNum, parseInt(numMatch[1]));
          }
        }
      }

      // Process uploaded files: save with numbered prefix
      const uploadedFiles = parts.filter((p) => p.name.startsWith('file_') && p.filename);

      // Write uploaded files, starting after max existing number
      let fileCounter = maxExistingNum + 1;
      const writtenFiles = {}; // itemIndex -> [renamed filenames]

      for (const part of uploadedFiles) {
        const nameParts = part.name.split('_');
        const itemIndex = nameParts[1];
        const ext = path.extname(part.filename);
        const newName = `${fileCounter}-${part.filename}`;
        const destPath = path.join(dir, newName);
        fs.writeFileSync(destPath, part.data);
        if (!writtenFiles[itemIndex]) writtenFiles[itemIndex] = [];
        writtenFiles[itemIndex].push(newName);
        fileCounter++;
      }

      // Build materials.json content (merge existing + new files per item)
      const items = metadata.materials.map((m, idx) => {
        const itemIdx = String(idx);
        const allFiles = [
          ...(m._existingFiles || []).filter((f) => existingFiles.has(f)),
          ...(writtenFiles[itemIdx] || []),
        ];
        return {
          id: m.id,
          sourceName: m.sourceName,
          title: m.title,
          summary: m.summary,
          sourceUrl: m.sourceUrl,
          selected: m.selected,
          materialText: m.materialText,
          files: allFiles,
        };
      });

      const materialsData = {
        date: dateStr,
        updatedAt: new Date().toISOString(),
        items,
      };

      saveMaterials(dateStr, materialsData);

      // Clean up old files that are no longer referenced
      const allNewFiles = new Set();
      for (const item of items) {
        for (const f of item.files) allNewFiles.add(f);
      }
      const dirFiles = fs.readdirSync(dir).filter((f) => f !== 'materials.json');
      for (const f of dirFiles) {
        if (!allNewFiles.has(f)) {
          fs.unlinkSync(path.join(dir, f));
        }
      }

      return sendJSON(res, 200, { success: true, materialsData });
    } catch (e) {
      return sendJSON(res, 500, { error: e.message });
    }
  }

  // GET /api/materials-file?date=YYYY-MM-DD&file=filename — serve material files for preview
  if (req.method === 'GET' && pathname === '/api/materials-file') {
    const dateStr = url.searchParams.get('date');
    const filename = url.searchParams.get('file');
    if (!dateStr || !filename) return sendJSON(res, 400, { error: 'Missing params' });

    const filePath = path.join(getMaterialDir(dateStr), filename);
    if (!fs.existsSync(filePath)) {
      return sendJSON(res, 404, { error: 'File not found' });
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeType = MIME[ext] || 'application/octet-stream';
    setCORS(res);
    res.writeHead(200, { 'Content-Type': mimeType });
    return res.end(fs.readFileSync(filePath));
  }

  // Serve static files (index.html)
  if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    const filePath = path.join(__dirname, 'index.html');
    if (fs.existsSync(filePath)) {
      setCORS(res);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(filePath, 'utf-8'));
    }
    return sendJSON(res, 404, { error: 'index.html not found' });
  }

  // 404
  sendJSON(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`AI热点素材助手已启动: http://localhost:${PORT}`);
});
```

- [ ] **Step 7: Test server startup**

```bash
node server.js &
sleep 1
curl -s http://localhost:3456/api/hot?date=2026-05-21 | head -c 200
kill %1
```

Expected: Server starts without errors, curl returns JSON data.

---

### Task 2: Frontend — HTML structure and CSS

**Files:**
- Create: `index.html`

- [ ] **Step 1: Write index.html — head, meta, CSS variables, base styles**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AI热点素材收集</title>
<style>
:root {
  --bg: #0d0d0d;
  --surface: #1a1a1a;
  --surface2: #222;
  --border: #333;
  --text: #ddd;
  --text2: #999;
  --text3: #666;
  --accent: #4a9eff;
  --accent-dim: #2a6ecc;
  --green: #2d8a4e;
  --green-dim: #1f6b38;
  --red: #c44;
  --radius: 6px;
}
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  background: var(--bg);
  color: var(--text);
  line-height: 1.5;
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}
</style>
```

- [ ] **Step 2: Write CSS — toolbar, sections, item rows, drop zones**

Continue in the same `<style>` block:

```css
/* Toolbar */
.toolbar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 20px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  position: sticky;
  top: 0;
  z-index: 10;
}
.toolbar input[type="date"] {
  background: var(--surface2);
  color: var(--text);
  border: 1px solid var(--border);
  padding: 8px 12px;
  border-radius: var(--radius);
  font-size: 14px;
}
.toolbar button {
  background: var(--accent);
  color: #fff;
  border: none;
  padding: 8px 20px;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
}
.toolbar button:hover { background: var(--accent-dim); }
.toolbar .status {
  margin-left: auto;
  font-size: 13px;
  color: var(--text2);
}

/* Section */
.section {
  margin-bottom: 24px;
}
.section-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--accent);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--border);
}

/* Item row */
.item-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  margin-bottom: 8px;
}
.item-row.selected { border-color: var(--accent-dim); }
.item-row input[type="checkbox"] {
  flex-shrink: 0;
  margin-top: 4px;
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
}
.item-info {
  flex: 1;
  min-width: 0;
}
.item-source {
  font-size: 12px;
  color: var(--accent);
  margin-bottom: 2px;
}
.item-source a {
  color: var(--accent);
  text-decoration: none;
  margin-left: 4px;
  font-size: 11px;
}
.item-source a:hover { text-decoration: underline; }
.item-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--text);
  margin-bottom: 2px;
}
.item-summary {
  font-size: 12px;
  color: var(--text2);
  line-height: 1.5;
}
.item-editor {
  width: 300px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.item-editor textarea {
  width: 100%;
  background: var(--surface2);
  color: var(--text);
  border: 1px solid var(--border);
  padding: 8px;
  border-radius: var(--radius);
  font-size: 12px;
  resize: vertical;
  min-height: 56px;
  font-family: inherit;
}
.item-editor textarea:focus {
  outline: none;
  border-color: var(--accent);
}
.drop-zone {
  border: 1px dashed var(--border);
  border-radius: var(--radius);
  padding: 8px;
  text-align: center;
  font-size: 11px;
  color: var(--text3);
  min-height: 44px;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: border-color 0.2s;
}
.drop-zone.drag-over {
  border-color: var(--accent);
  background: rgba(74, 158, 255, 0.05);
}
.drop-zone .file-tag {
  background: var(--surface2);
  border: 1px solid var(--border);
  border-radius: 3px;
  padding: 2px 8px;
  font-size: 11px;
  color: var(--text2);
  display: flex;
  align-items: center;
  gap: 4px;
}
.drop-zone .file-tag .remove-file {
  cursor: pointer;
  color: var(--red);
  font-size: 14px;
}
.drop-zone .file-preview-thumb {
  width: 36px;
  height: 36px;
  object-fit: cover;
  border-radius: 3px;
}

/* Save button */
.save-bar {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding: 16px 0;
}
.save-bar button {
  background: var(--green);
  color: #fff;
  border: none;
  padding: 10px 32px;
  border-radius: var(--radius);
  cursor: pointer;
  font-size: 15px;
  font-weight: 600;
}
.save-bar button:hover { background: var(--green-dim); }
.save-bar button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Messages */
.toast {
  position: fixed;
  top: 20px;
  right: 20px;
  background: var(--green);
  color: #fff;
  padding: 12px 24px;
  border-radius: var(--radius);
  font-size: 14px;
  z-index: 100;
  animation: fadeIn 0.3s;
}
.toast.error { background: var(--red); }
@keyframes fadeIn { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }

/* Empty / loading state */
.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: var(--text3);
}
.empty-state p { margin-top: 8px; font-size: 14px; }
.loading { text-align: center; padding: 40px; color: var(--text2); }
</style>
```

- [ ] **Step 3: Write HTML body — toolbar and main container**

```html
</head>
<body>

<div class="toolbar">
  <span style="font-size:18px;margin-right:8px;">🔥</span>
  <h1 style="font-size:16px;font-weight:600;margin-right:16px;">AI热点素材</h1>
  <input type="date" id="datePicker">
  <button id="fetchBtn">获取热点</button>
  <span class="status" id="statusText"></span>
</div>

<div id="mainContent">
  <div class="empty-state">
    <p style="font-size:48px;">📡</p>
    <p>选择日期，点击"获取热点"开始收集素材</p>
  </div>
</div>

<div class="save-bar" id="saveBar" style="display:none;">
  <span id="saveHint" style="color:var(--text2);font-size:13px;line-height:2.4;"></span>
  <button id="saveBtn">确认保存素材</button>
</div>
```

- [ ] **Step 4: Write HTML — item row template (hidden)**

```html
<template id="itemTemplate">
  <div class="item-row">
    <input type="checkbox" class="item-checkbox">
    <div class="item-info">
      <div class="item-source">
        <span class="source-name"></span>
        <a class="source-link" href="#" target="_blank" rel="noopener">原文 ↗</a>
      </div>
      <div class="item-title"></div>
      <div class="item-summary"></div>
    </div>
    <div class="item-editor">
      <textarea class="material-text" placeholder="素材文字..."></textarea>
      <div class="drop-zone">
        <span class="drop-hint">拖放文件到此处</span>
      </div>
    </div>
  </div>
</template>
```

- [ ] **Step 5: Write HTML — toast container**

```html
<div id="toastContainer"></div>
```

---

### Task 3: Frontend — JavaScript application logic

**Files:**
- Modify: `index.html` (add `<script>` section)

- [ ] **Step 1: Write JS — state and DOM refs**

```html
<script>
const state = {
  date: '',
  sections: [],
  itemMap: new Map(), // id -> item data
  savedFiles: {}, // id -> [filenames]
  pendingFiles: {}, // id -> [File objects]
};
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);
```

- [ ] **Step 2: Write JS — date picker init (default yesterday)**

```javascript
function initDatePicker() {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yyyy = yesterday.getFullYear();
  const mm = String(yesterday.getMonth() + 1).padStart(2, '0');
  const dd = String(yesterday.getDate()).padStart(2, '0');
  const dateStr = `${yyyy}-${mm}-${dd}`;
  $('#datePicker').value = dateStr;
  state.date = dateStr;
}
```

- [ ] **Step 3: Write JS — toast helper**

```javascript
function showToast(msg, isError) {
  const toast = document.createElement('div');
  toast.className = 'toast' + (isError ? ' error' : '');
  toast.textContent = msg;
  $('#toastContainer').appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}
```

- [ ] **Step 4: Write JS — fetch hot data and render**

```javascript
async function fetchHotData() {
  const date = $('#datePicker').value;
  if (!date) return showToast('请选择日期', true);
  state.date = date;

  $('#mainContent').innerHTML = '<div class="loading">⏳ 加载中...</div>';
  $('#saveBar').style.display = 'none';

  try {
    const res = await fetch(`/api/hot?date=${date}`);
    if (!res.ok) throw new Error(`API error: ${res.status}`);
    const data = await res.json();
    state.sections = data.sections || [];
    state.itemMap.clear();
    state.pendingFiles = {};
    state.savedFiles = {};

    // Index items and restore saved state
    for (const section of state.sections) {
      for (let i = 0; i < section.items.length; i++) {
        const item = section.items[i];
        const id = `${section.label}__${i}`;
        item._id = id;
        item._selected = item._selected || false;
        item._materialText = item._materialText || `${item.sourceName} · ${item.title} · ${item.summary}`;
        item._files = item._files || [];
        state.itemMap.set(id, item);
        if (item._files.length > 0) {
          state.savedFiles[id] = [...item._files];
        }
      }
    }

    renderSections();
    $('#saveBar').style.display = 'flex';
    updateStatus();
  } catch (e) {
    $('#mainContent').innerHTML = `<div class="empty-state"><p>❌ 加载失败: ${e.message}</p></div>`;
  }
}
```

- [ ] **Step 5: Write JS — render sections and items**

```javascript
function renderSections() {
  let html = '';
  for (const section of state.sections) {
    if (!section.items || section.items.length === 0) continue;
    html += `<div class="section"><div class="section-label">${escHtml(section.label)}</div>`;

    for (const item of section.items) {
      const id = item._id;
      const selClass = item._selected ? ' selected' : '';
      const files = item._files || [];

      html += `
<div class="item-row${selClass}" data-id="${escHtml(id)}">
  <input type="checkbox" class="item-checkbox" data-id="${escHtml(id)}" ${item._selected ? 'checked' : ''}>
  <div class="item-info">
    <div class="item-source">
      <span class="source-name">${escHtml(item.sourceName)}</span>
      <a class="source-link" href="${escHtml(item.sourceUrl)}" target="_blank" rel="noopener">原文 ↗</a>
    </div>
    <div class="item-title">${escHtml(item.title)}</div>
    <div class="item-summary">${escHtml(item.summary)}</div>
  </div>
  <div class="item-editor">
    <textarea class="material-text" data-id="${escHtml(id)}">${escHtml(item._materialText)}</textarea>
    <div class="drop-zone" data-id="${escHtml(id)}">`;
      // Show existing saved files
      for (const f of files) {
        html += `<span class="file-tag">
          <a href="/api/materials-file?date=${state.date}&file=${encodeURIComponent(f)}" target="_blank" style="color:var(--accent);text-decoration:none;">${escHtml(f)}</a>
          <span class="remove-file" data-id="${escHtml(id)}" data-file="${escHtml(f)}">&times;</span>
        </span>`;
      }
      // Show pending (newly dropped, not yet saved) files
      const pending = state.pendingFiles[id];
      if (pending) {
        for (const pf of pending) {
          html += `<span class="file-tag">${escHtml(pf.name)} <span class="remove-file" data-id="${escHtml(id)}" data-pending="${escHtml(pf.name)}">&times;</span></span>`;
        }
      }
      html += `<span class="drop-hint">${(files.length || (pending && pending.length)) ? '' : '拖放文件到此处'}</span>
    </div>
  </div>
</div>`;
    }
    html += '</div>';
  }
  $('#mainContent').innerHTML = html || '<div class="empty-state"><p>暂无热点数据</p></div>';
  bindEvents();
}

function escHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
```

- [ ] **Step 6: Write JS — event binding (checkbox, textarea, drop zone, file remove)**

```javascript
function bindEvents() {
  // Checkbox change
  $$('.item-checkbox').forEach((cb) => {
    cb.addEventListener('change', (e) => {
      const id = cb.dataset.id;
      const item = state.itemMap.get(id);
      if (item) item._selected = cb.checked;
      const row = document.querySelector(`.item-row[data-id="${CSS.escape(id)}"]`);
      if (row) row.classList.toggle('selected', cb.checked);
    });
  });

  // Textarea change
  $$('.material-text').forEach((ta) => {
    ta.addEventListener('change', () => {
      const id = ta.dataset.id;
      const item = state.itemMap.get(id);
      if (item) item._materialText = ta.value;
    });
  });

  // Drop zone: drag events + click to browse
  $$('.drop-zone').forEach((dz) => {
    const id = dz.dataset.id;

    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('drag-over');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('drag-over');
      handleFiles(id, e.dataTransfer.files);
    });
    dz.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.onchange = () => {
        if (input.files.length > 0) handleFiles(id, input.files);
      };
      input.click();
    });
  });

  // Remove file tag
  $$('.remove-file').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const file = btn.dataset.file;
      const pending = btn.dataset.pending;

      if (file) {
        // Remove saved file reference
        const item = state.itemMap.get(id);
        if (item) {
          item._files = (item._files || []).filter((f) => f !== file);
          delete state.savedFiles[id];
          if (item._files.length > 0) state.savedFiles[id] = [...item._files];
        }
      }
      if (pending) {
        const arr = state.pendingFiles[id];
        if (arr) {
          const idx = arr.findIndex((f) => f.name === pending);
          if (idx !== -1) arr.splice(idx, 1);
          if (arr.length === 0) delete state.pendingFiles[id];
        }
      }
      renderSections();
    });
  });
}
```

- [ ] **Step 7: Write JS — file handling (read for preview, store in pendingFiles)**

```javascript
function handleFiles(id, fileList) {
  if (!state.pendingFiles[id]) state.pendingFiles[id] = [];

  for (const file of fileList) {
    // Avoid duplicates
    if (state.pendingFiles[id].some((f) => f.name === file.name && f.size === file.size)) continue;
    state.pendingFiles[id].push(file);

    // Generate thumbnail preview for images
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = (e) => {
        // Store preview URL on file object
        file._previewUrl = e.target.result;
        renderSections();
      };
      reader.readAsDataURL(file);
    }

    // Generate preview for video/audio
    if (file.type.startsWith('video/') || file.type.startsWith('audio/')) {
      file._previewUrl = URL.createObjectURL(file);
    }
  }
  renderSections();
}
```

- [ ] **Step 8: Write JS — save functionality**

```javascript
async function saveMaterials() {
  const materials = [];
  const formData = new FormData();

  let itemIndex = 0;
  for (const section of state.sections) {
    for (const item of section.items) {
      if (!item._selected && (item._files || []).length === 0 &&
          !(state.pendingFiles[item._id] && state.pendingFiles[item._id].length > 0)) {
        continue;
      }

      const mat = {
        id: item._id,
        sourceName: item.sourceName,
        title: item.title,
        summary: item.summary,
        sourceUrl: item.sourceUrl,
        selected: item._selected,
        materialText: item._materialText,
        _existingFiles: item._files || [],
      };

      // Attach pending (new) files
      const pending = state.pendingFiles[item._id];
      if (pending && pending.length > 0) {
        for (let fi = 0; fi < pending.length; fi++) {
          formData.append(`file_${itemIndex}_${fi}`, pending[fi], pending[fi].name);
        }
      }

      materials.push(mat);
      itemIndex++;
    }
  }

  formData.append('metadata', JSON.stringify({ date: state.date, materials }));

  try {
    const res = await fetch('/api/save', { method: 'POST', body: formData });
    if (!res.ok) throw new Error(`Save failed: ${res.status}`);
    const result = await res.json();

    // Reload to sync state with saved files
    state.pendingFiles = {};
    await fetchHotData();
    showToast('素材保存成功');
  } catch (e) {
    showToast('保存失败: ' + e.message, true);
  }
}
```

- [ ] **Step 9: Write JS — status update and initialization**

```javascript
function updateStatus() {
  let selectedCount = 0;
  let fileCount = 0;
  for (const section of state.sections) {
    for (const item of section.items) {
      if (item._selected) selectedCount++;
      if ((item._files || []).length > 0) fileCount++;
      const pending = state.pendingFiles[item._id];
      if (pending && pending.length > 0) fileCount++;
    }
  }
  const el = $('#statusText');
  if (selectedCount > 0 || fileCount > 0) {
    el.textContent = `已选 ${selectedCount} 条热点，${fileCount} 个文件`;
  } else {
    el.textContent = '';
  }
}

// Init
initDatePicker();

$('#fetchBtn').addEventListener('click', fetchHotData);
$('#datePicker').addEventListener('change', () => {
  state.date = $('#datePicker').value;
});
$('#saveBtn').addEventListener('click', saveMaterials);

</script>
```

---

### Task 4: Integration test and verify

- [ ] **Step 1: Start server**

```bash
cd /Users/charleschen/project/video-project/ai-hot-material-assistant
node server.js &
sleep 1
```

- [ ] **Step 2: Test API proxy**

```bash
curl -s http://localhost:3456/api/hot?date=2026-05-21 | python3 -c "import sys,json; d=json.load(sys.stdin); print(f'Sections: {len(d.get(\"sections\",[]))}')"
```

Expected: `Sections: 6`

- [ ] **Step 3: Test save endpoint**

```bash
# Create test metadata
curl -s -X POST http://localhost:3456/api/save \
  -F 'metadata={"date":"2026-05-21","materials":[{"id":"test","sourceName":"Test","title":"Test","summary":"Test","sourceUrl":"https://example.com","selected":true,"materialText":"test text","_existingFiles":[]}]}' \
  | python3 -m json.tool
```

Expected: `{"success": true, ...}`

- [ ] **Step 4: Verify materials.json was created**

```bash
ls -la /Users/charleschen/project/video-project/ai-hot/material/AI-HOT-2026-05-21/
cat /Users/charleschen/project/video-project/ai-hot/material/AI-HOT-2026-05-21/materials.json | python3 -m json.tool
```

Expected: Directory and materials.json exist with correct structure.

- [ ] **Step 5: Open browser and do manual smoke test**

```bash
open http://localhost:3456
```

Manual checks:
- [ ] Date picker defaults to yesterday
- [ ] Click "获取热点" loads data
- [ ] Sections and items display correctly
- [ ] Source link opens in new tab
- [ ] Material text is pre-filled and editable
- [ ] File drop zone works (drag or click)
- [ ] Image files show thumbnail previews
- [ ] Checkbox selection works
- [ ] Save button triggers save
- [ ] Re-fetching same date restores saved state

---

### Task 5: Edge case hardening

**Files:**
- Modify: `server.js`
- Modify: `index.html`

- [ ] **Step 1: Handle API errors gracefully in server.js**

In `fetchHotData`, add timeout handling:

```javascript
function fetchHotData(dateStr) {
  return new Promise((resolve, reject) => {
    const url = `${AIHOT_API}/${dateStr}`;
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
        'Accept': 'application/json',
      },
      timeout: 15000,
    }, (apiRes) => {
      let data = '';
      apiRes.on('data', (chunk) => { data += chunk; });
      apiRes.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('Invalid JSON from API')); }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('API timeout')); });
    req.on('error', reject);
  });
}
```

- [ ] **Step 2: Add date validation on save endpoint**

At the top of POST /api/save handler, after parsing metadata:

```javascript
const dateStr = metadata.date;
if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
  return sendJSON(res, 400, { error: 'Invalid date format' });
}
```

- [ ] **Step 3: Add file size limit and type whitelist in frontend**

In `handleFiles`:

```javascript
const MAX_SIZE = 500 * 1024 * 1024; // 500MB
const ALLOWED_TYPES = ['image/', 'video/', 'audio/', 'application/pdf', 'text/'];

function handleFiles(id, fileList) {
  if (!state.pendingFiles[id]) state.pendingFiles[id] = [];

  for (const file of fileList) {
    if (file.size > MAX_SIZE) {
      showToast(`文件 ${file.name} 超过500MB限制`, true);
      continue;
    }
    if (!ALLOWED_TYPES.some((t) => file.type.startsWith(t))) {
      showToast(`不支持的文件类型: ${file.name}`, true);
      continue;
    }
    // ... rest of handling
  }
  renderSections();
}
```

- [ ] **Step 4: Handle empty API response (no hot data for date)**

In `renderSections`:

```javascript
if (!state.sections || state.sections.length === 0) {
  $('#mainContent').innerHTML = '<div class="empty-state"><p>📭</p><p>该日期没有热点数据</p></div>';
  return;
}
```

- [ ] **Step 5: Verify all edge cases**

```bash
# Test with future date (should return empty/error gracefully)
curl -s http://localhost:3456/api/hot?date=2099-01-01 | python3 -c "import sys,json; d=json.load(sys.stdin); print(d)"
# Test with invalid date
curl -s http://localhost:3456/api/hot?date=invalid | python3 -c "import sys,json; d=json.load(sys.stdin); print(d)"
# Test save with invalid date
curl -s -X POST http://localhost:3456/api/save -F 'metadata={"date":"bad","materials":[]}'
```
