import type { Config } from "@netlify/functions";
import {
  basename,
  fileKey,
  fileStore,
  json,
  loadMaterials,
  sanitizeId,
  saveMaterials,
  validateDate,
} from "../shared/index.mjs";

export default async (req: Request) => {
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const formData = await req.formData();
    const metadataRaw = formData.get("metadata");
    if (typeof metadataRaw !== "string") {
      return json({ error: "Missing metadata" }, 400);
    }

    const metadata = JSON.parse(metadataRaw);
    const dateStr = metadata.date;
    if (!validateDate(dateStr)) {
      return json({ error: "Invalid date format" }, 400);
    }

    const existing = await loadMaterials(dateStr);
    const existingFiles = new Set<string>();
    for (const item of existing?.items || []) {
      for (const file of item.files || []) {
        existingFiles.add(file);
        existingFiles.add(basename(file));
      }
    }

    const writtenFiles: Record<string, string[]> = {};
    const files = fileStore();

    for (const [fieldName, value] of formData.entries()) {
      if (!fieldName.startsWith("file_") || typeof value === "string") continue;

      const nameParts = fieldName.split("_");
      const itemIndex = nameParts[1];
      const itemId = nameParts.slice(3).join("_") || itemIndex;
      const filename = `${sanitizeId(itemId)}-${basename(value.name)}`;
      const key = fileKey(dateStr, filename);
      await files.set(key, await value.arrayBuffer(), {
        metadata: {
          contentType: value.type || "application/octet-stream",
          filename,
          uploadedAt: new Date().toISOString(),
        },
      });

      writtenFiles[itemIndex] ||= [];
      writtenFiles[itemIndex].push(filename);
    }

    const items = (metadata.materials || []).map((material: any, idx: number) => {
      const itemIdx = String(idx);
      const allFiles = [
        ...(material._existingFiles || [])
          .map((file: string) => basename(file))
          .filter((file: string) => existingFiles.has(file) || existingFiles.has(basename(file))),
        ...(writtenFiles[itemIdx] || []),
      ];

      return {
        id: material.id,
        sourceName: material.sourceName,
        title: material.title,
        summary: material.summary,
        sourceUrl: material.sourceUrl,
        selected: material.selected,
        materialText: material.materialText,
        files: allFiles,
      };
    });

    const materialsData = {
      date: dateStr,
      updatedAt: new Date().toISOString(),
      items,
    };

    await saveMaterials(dateStr, materialsData);

    const allNewFiles = new Set<string>();
    for (const item of items) {
      for (const file of item.files) allNewFiles.add(basename(file));
    }

    const { blobs } = await files.list({ prefix: `dates/${dateStr}/` });
    await Promise.all(
      blobs
        .filter((blob) => !allNewFiles.has(basename(blob.key)))
        .map((blob) => files.delete(blob.key)),
    );

    return json({ success: true, materialsData });
  } catch (error: any) {
    return json({ error: error.message }, 500);
  }
};

export const config: Config = {
  path: "/api/save",
};
