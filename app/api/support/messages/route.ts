// POST /api/support/messages — a user writes to support from the app.
// Auth: `Authorization: Bearer <Firebase ID token>`; anonymous sessions are
// allowed, so guests can write too. See lib/server/support.ts.
import { handle, json, readJson, requireUser } from "@/lib/server/http";
import { postUserMessage } from "@/lib/server/support";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser(req);
    const body = await readJson(req);
    return json(await postUserMessage(user.uid, user.email, body));
  });
}
