const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = 3456;
const MATERIAL_BASE = '/Users/charleschen/project/video-project/ai-hot/material';
const AIHOT_API = 'https://aihot.virxact.com/api/public/daily';

// Load config
let config = { tts: { apiKey: '', voice: 'longanyang', model: 'cosyvoice-v3-flash', format: 'wav', sample_rate: 24000 } };
try {
  const configPath = path.join(__dirname, 'config.json');
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }
} catch (e) { console.error('Config load error:', e.message); }

function sanitizeId(id) {
  return id.replace(/[^a-zA-Z0-9一-鿿._-]/g, '_').slice(0, 64);
}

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
  '.avif': 'image/avif',
  '.mkv': 'video/x-matroska', 
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json',
};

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

function parseMultipart(req, boundary) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('error', reject);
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

        // Decode name/filename from binary (Latin-1) to proper UTF-8
        const rawName = Buffer.from(nameMatch[1], 'binary').toString('utf-8');
        const rawFilename = filenameMatch ? Buffer.from(filenameMatch[1], 'binary').toString('utf-8') : null;
        const rawBytes = Buffer.from(body, 'binary');
        parts.push({
          name: rawName,
          filename: rawFilename,
          data: rawFilename ? rawBytes : rawBytes.toString('utf-8'),
        });
      }
      resolve(parts);
    });
  });
}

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
      const chunks = [];
      apiRes.on('data', (chunk) => chunks.push(chunk));
      apiRes.on('end', () => {
        try {
          const data = Buffer.concat(chunks).toString('utf-8');
          resolve(JSON.parse(data));
        } catch (e) { reject(new Error('Invalid JSON from API')); }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('API timeout')); });
    req.on('error', reject);
  });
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

function callDashScope(apiKey, payload) {
  return new Promise((resolve, reject) => {
    const postData = JSON.stringify(payload);
    const options = {
      hostname: 'dashscope.aliyuncs.com',
      path: '/api/v1/services/audio/tts/SpeechSynthesizer',
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
      timeout: 30000,
    };
    const req = https.request(options, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const data = Buffer.concat(chunks).toString('utf-8');
        if (res.statusCode !== 200) {
          return reject(new Error('DashScope error ' + res.statusCode + ': ' + data.slice(0, 200)));
        }
        try {
          const json = JSON.parse(data);
          const audioUrl = json.output && json.output.audio && json.output.audio.url;
          if (!audioUrl) {
            return reject(new Error('No audio URL in DashScope response'));
          }
          // Download actual audio file from the URL (may be http or https)
          const proto = audioUrl.startsWith('https') ? https : http;
          proto.get(audioUrl, { timeout: 30000 }, (audioRes) => {
            const audioChunks = [];
            audioRes.on('data', (chunk) => audioChunks.push(chunk));
            audioRes.on('end', () => resolve(Buffer.concat(audioChunks)));
            audioRes.on('error', reject);
          }).on('timeout', () => reject(new Error('Audio download timeout')))
            .on('error', reject);
        } catch (e) {
          reject(new Error('Failed to parse DashScope response: ' + e.message));
        }
      });
    });
    req.on('timeout', () => { req.destroy(); reject(new Error('TTS request timeout')); });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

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

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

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

      if (saved && saved.items && hotData.sections) {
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

      // Validate date format
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
        return sendJSON(res, 400, { error: 'Invalid date format' });
      }

      const dir = getMaterialDir(dateStr);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      // Collect existing files to preserve them (store both full path and basename)
      const existing = loadMaterials(dateStr);
      const existingFiles = new Set();
      if (existing) {
        for (const item of existing.items) {
          for (const f of (item.files || [])) {
            existingFiles.add(f);
            existingFiles.add(path.basename(f));
          }
        }
      }

      // Process uploaded files — use item ID as filename prefix
      const uploadedFiles = parts.filter((p) => p.name.startsWith('file_') && p.filename);
      const writtenFiles = {};

      for (const part of uploadedFiles) {
        const nameParts = part.name.split('_');
        const itemIndex = nameParts[1];
        // Extract item ID from field name: file_{idx}_{fileIdx}_{itemId}
        const itemId = nameParts.slice(3).join('_') || itemIndex;
        const prefix = sanitizeId(itemId);
        const newName = `${prefix}-${part.filename}`;
        const destPath = path.join(dir, newName);
        fs.writeFileSync(destPath, part.data);
        if (!writtenFiles[itemIndex]) writtenFiles[itemIndex] = [];
        writtenFiles[itemIndex].push(destPath);
      }

      // Build materials.json content — use absolute paths
      const items = metadata.materials.map((m, idx) => {
        const itemIdx = String(idx);
        const allFiles = [
          ...(m._existingFiles || []).filter((f) => existingFiles.has(f) || existingFiles.has(path.basename(f))),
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

      // Clean up old files (handle both absolute and relative paths)
      const allNewFiles = new Set();
      for (const item of items) {
        for (const f of item.files) {
          allNewFiles.add(f);
          allNewFiles.add(path.basename(f));
        }
      }
      const dirFiles = fs.readdirSync(dir).filter((f) => f !== 'materials.json');
      for (const f of dirFiles) {
        if (!allNewFiles.has(f) && !allNewFiles.has(path.join(dir, f))) {
          fs.unlinkSync(path.join(dir, f));
        }
      }

      return sendJSON(res, 200, { success: true, materialsData });
    } catch (e) {
      return sendJSON(res, 500, { error: e.message });
    }
  }

  // POST /api/tts — generate TTS audio from materialText
  if (req.method === 'POST' && pathname === '/api/tts') {
    try {
      const body = await parseBody(req);
      if (!body || !body.text || !body.id || !body.date) {
        return sendJSON(res, 400, { error: 'Missing text, id, or date' });
      }

      const apiKey = config.tts.apiKey;
      if (!apiKey || apiKey === 'your-dashscope-api-key-here') {
        return sendJSON(res, 400, { error: 'TTS API key not configured in config.json' });
      }

      const ttsReq = {
        model: config.tts.model || 'cosyvoice-v3-flash',
        input: {
          text: body.text.slice(0, 500),
          voice: config.tts.voice || 'longanyang',
          format: config.tts.format || 'wav',
          sample_rate: config.tts.sample_rate || 24000,
          rate: config.tts.rate || 0.8,
        },
      };

      const audioData = await callDashScope(apiKey, ttsReq);
      const dir = getMaterialDir(body.date);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

      const prefix = sanitizeId(body.id);
      const filename = `${prefix}-tts.wav`;
      const destPath = path.join(dir, filename);
      fs.writeFileSync(destPath, audioData);

      // Append file to existing materials or create minimal entry
      const existing = loadMaterials(body.date);
      let items = existing ? existing.items : [];
      const found = items.find((it) => it.id === body.id);
      if (found) {
        found.materialText = body.text;
        if (!found.files.includes(destPath)) found.files.push(destPath);
      } else {
        items.push({ id: body.id, materialText: body.text, files: [destPath] });
      }

      const materialsData = {
        date: body.date,
        updatedAt: new Date().toISOString(),
        items,
      };
      saveMaterials(body.date, materialsData);

      return sendJSON(res, 200, { success: true, filePath: destPath, filename });
    } catch (e) {
      return sendJSON(res, 500, { error: e.message });
    }
  }

  // GET /api/materials-file?date=YYYY-MM-DD&file=filename
  if (req.method === 'GET' && pathname === '/api/materials-file') {
    const dateStr = url.searchParams.get('date');
    const filename = url.searchParams.get('file');
    if (!dateStr || !filename) return sendJSON(res, 400, { error: 'Missing params' });

    const baseDir = path.resolve(getMaterialDir(dateStr));
    const resolved = path.resolve(baseDir, filename);
    if (!resolved.startsWith(baseDir + path.sep)) {
      return sendJSON(res, 403, { error: 'Invalid file path' });
    }
    if (!fs.existsSync(resolved)) {
      return sendJSON(res, 404, { error: 'File not found' });
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeType = MIME[ext] || 'application/octet-stream';
    setCORS(res);
    res.writeHead(200, { 'Content-Type': mimeType });
    return res.end(fs.readFileSync(resolved));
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

  sendJSON(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`AI热点素材助手已启动: http://localhost:${PORT}`);
});
