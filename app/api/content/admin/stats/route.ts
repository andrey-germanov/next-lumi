// GET /api/content/admin/stats?id=… → last 30 days of counters for one item.
import { handle, json, HttpError } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/messaging/admin";
import { dailyStats } from "@/lib/server/content/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[a-z0-9][a-z0-9_-]{2,79}$/.test(id)) throw new HttpError(400, "invalid_id");
    return json({ days: await dailyStats(id) });
  });
}
