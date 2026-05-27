import type { Config } from "@netlify/functions";
import { fetchHotData, json, loadMaterials, validateDate } from "../shared/index.mjs";

export default async (req: Request) => {
  if (req.method !== "GET") {
    return json({ error: "Method not allowed" }, 405);
  }

  const url = new URL(req.url);
  const dateStr = url.searchParams.get("date") || "";
  if (!validateDate(dateStr)) {
    return json({ error: "Missing or invalid date param" }, 400);
  }

  try {
    const hotData = await fetchHotData(dateStr);
    const saved = await loadMaterials(dateStr);

    if (saved?.items && hotData.sections) {
      for (const section of hotData.sections) {
        for (const item of section.items || []) {
          const existing = saved.items.find(
            (savedItem: any) => savedItem.sourceUrl === item.sourceUrl && savedItem.title === item.title,
          );

          if (existing) {
            item._selected = existing.selected;
            item._materialText = existing.materialText;
            item._files = existing.files || [];
          }
        }
      }
    }

    return json(hotData);
  } catch (error: any) {
    return json({ error: error.message }, 500);
  }
};

export const config: Config = {
  path: "/api/hot",
};
