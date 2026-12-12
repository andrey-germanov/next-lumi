// /admin/content API (Bearer MESSAGING_ADMIN_KEY).
//   GET              → { items: [...with stats] }
//   POST { item, create? } → saved item; 400 { problems } when invalid
//   DELETE ?id=…     → removes the item and its counters
import { handle, json, readJson, HttpError } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/messaging/admin";
import { deleteContent, listContent, saveContent } from "@/lib/server/content/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    return json({ items: await listContent() });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const body = await readJson(req);
    return json({ item: await saveContent(body.item, { create: body.create === true }) });
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[a-z0-9][a-z0-9_-]{2,79}$/.test(id)) throw new HttpError(400, "invalid_id");
    await deleteContent(id);
    return json({ ok: true });
  });
}
