import type { Config } from "@netlify/functions";
import { basename, extname, fileKey, fileStore, json, MIME, validateDate } from "../shared/index.mjs";

export default async (req: Request) => {
  if (req.method !== "GET") {
    return json({ error: "Method not allowed" }, 405);
  }

  const url = new URL(req.url);
  const dateStr = url.searchParams.get("date") || "";
  const filename = basename(url.searchParams.get("file") || "");
  if (!validateDate(dateStr) || !filename) {
    return json({ error: "Missing or invalid params" }, 400);
  }

  const result = await fileStore().getWithMetadata(fileKey(dateStr, filename), { type: "arrayBuffer" });
  if (!result) {
    return json({ error: "File not found" }, 404);
  }

  const contentType =
    (result.metadata?.contentType as string | undefined) || MIME[extname(filename)] || "application/octet-stream";

  return new Response(result.data, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(filename)}"`,
    },
  });
};

export const config: Config = {
  path: "/api/materials-file",
};
