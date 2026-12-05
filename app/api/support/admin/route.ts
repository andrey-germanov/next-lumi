// /api/support/admin — the operator side of the support chat (/admin/support).
// Auth: `Authorization: Bearer <MESSAGING_ADMIN_KEY>`.
//   GET            → thread list
//   GET ?uid=…     → one thread with messages (marks it read)
//   POST {uid,text}   → reply (sends a push)
//   POST {uid,status} → open / close
import { handle, json, readJson, HttpError } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/messaging/admin";
import { getThread, listThreads, postAgentReply, setThreadStatus } from "@/lib/server/support";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const uid = new URL(req.url).searchParams.get("uid");
    return json(uid ? await getThread(uid) : await listThreads());
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const body = await readJson(req);
    const uid = typeof body.uid === "string" ? body.uid : "";
    if (!uid) throw new HttpError(400, "uid_required");
    if (body.status !== undefined) return json(await setThreadStatus(uid, body.status));
    return json(await postAgentReply(uid, body.text));
  });
}
