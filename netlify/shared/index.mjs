import { getStore } from "@netlify/blobs";

export const AIHOT_API = "https://aihot.virxact.com/api/public/daily";

export const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".avif": "image/avif",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".json": "application/json",
  ".pdf": "application/pdf",
};

export function json(data, status = 200) {
  return Response.json(data, { status });
}

export function sanitizeId(id) {
  return String(id || "").replace(/[^a-zA-Z0-9一-鿿._-]/g, "_").slice(0, 64);
}

export function basename(value) {
  return String(value || "").split(/[\\/]/).pop();
}

export function extname(filename) {
  const clean = basename(filename).toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot === -1 ? "" : clean.slice(dot);
}

export function validateDate(dateStr) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateStr || "");
}

export function materialsStore() {
  return getStore({ name: "materials", consistency: "strong" });
}

export function fileStore() {
  return getStore({ name: "material-files", consistency: "strong" });
}

export async function loadMaterials(dateStr) {
  return materialsStore().get(`dates/${dateStr}.json`, { type: "json" });
}

export async function saveMaterials(dateStr, data) {
  await materialsStore().setJSON(`dates/${dateStr}.json`, data);
}

export function fileKey(dateStr, filename) {
  return `dates/${dateStr}/${basename(filename)}`;
}

export async function fetchHotData(dateStr) {
  const res = await fetch(`${AIHOT_API}/${dateStr}`, {
    headers: {
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      Accept: "application/json",
    },
  });

  if (!res.ok) {
    throw new Error(`AI hot API failed (${res.status})`);
  }

  return res.json();
}
