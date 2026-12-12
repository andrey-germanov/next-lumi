// POST /api/content/admin/upload { itemId?, fileName, contentType, size }
//   → { uploadUrl, publicUrl }. The browser PUTs the file to uploadUrl itself.
import { handle, json, readJson, HttpError } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/messaging/admin";
import { startUpload } from "@/lib/server/content/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const origin = req.headers.get("origin");
    if (!origin) throw new HttpError(400, "origin_required");
    return json(await startUpload(await readJson(req), origin));
  });
}
