import type { Config } from "@netlify/functions";
import { fileKey, fileStore, json, loadMaterials, sanitizeId, saveMaterials, validateDate } from "../shared/index.mjs";

declare const Netlify: {
  env: {
    get(key: string): string | undefined;
  };
};

async function callDashScope(apiKey: string, payload: any) {
  const res = await fetch("https://dashscope.aliyuncs.com/api/v1/services/audio/tts/SpeechSynthesizer", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`DashScope error ${res.status}: ${text.slice(0, 200)}`);
  }

  const json = JSON.parse(text);
  const audioUrl = json.output?.audio?.url;
  if (!audioUrl) {
    throw new Error("No audio URL in DashScope response");
  }

  const audioRes = await fetch(audioUrl);
  if (!audioRes.ok) {
    throw new Error(`Audio download failed (${audioRes.status})`);
  }

  return audioRes.arrayBuffer();
}

export default async (req: Request) => {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const body = await req.json();
    if (!body?.text || !body?.id || !validateDate(body.date)) {
      return json({ error: "Missing text, id, or date" }, 400);
    }

    const apiKey = Netlify.env.get("DASHSCOPE_API_KEY");
    if (!apiKey) {
      return json({ error: "TTS API key is not configured" }, 400);
    }

    const payload = {
      model: Netlify.env.get("DASHSCOPE_TTS_MODEL") || "cosyvoice-v3.5-flash",
      input: {
        text: String(body.text).slice(0, 500),
        voice: Netlify.env.get("DASHSCOPE_TTS_VOICE") || "longanyang",
        format: Netlify.env.get("DASHSCOPE_TTS_FORMAT") || "wav",
        sample_rate: Number(Netlify.env.get("DASHSCOPE_TTS_SAMPLE_RATE") || 24000),
        rate: Number(Netlify.env.get("DASHSCOPE_TTS_RATE") || 1.0),
      },
    };

    const audioData = await callDashScope(apiKey, payload);
    const filename = `${sanitizeId(body.id)}-tts.wav`;
    await fileStore().set(fileKey(body.date, filename), audioData, {
      metadata: {
        contentType: "audio/wav",
        filename,
        uploadedAt: new Date().toISOString(),
      },
    });

    const existing = await loadMaterials(body.date);
    const items = existing?.items || [];
    const found = items.find((item: any) => item.id === body.id);
    if (found) {
      found.materialText = body.text;
      if (!found.files) found.files = [];
      if (!found.files.includes(filename)) found.files.push(filename);
    } else {
      items.push({ id: body.id, materialText: body.text, files: [filename] });
    }

    await saveMaterials(body.date, {
      date: body.date,
      updatedAt: new Date().toISOString(),
      items,
    });

    return json({ success: true, filePath: filename, filename });
  } catch (error: any) {
    return json({ error: error.message }, 500);
  }
};

export const config: Config = {
  path: "/api/tts",
};
