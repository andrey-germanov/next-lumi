// POST /api/content/events { events: [{ id, type, value? }] } — impressions,
// taps, likes, votes… from the app. Auth: Firebase ID token (guests too), so
// likes and votes count once per user.
import { handle, json, readJson, requireUser } from "@/lib/server/http";
import { recordEvents } from "@/lib/server/content/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson(req);
    return json(await recordEvents(user.uid, body.events));
  });
}
