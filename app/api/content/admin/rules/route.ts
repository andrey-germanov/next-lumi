// /admin/content Home rules (Bearer MESSAGING_ADMIN_KEY).
//   GET  → { rules, defaults }
//   POST { rules } → saved rules; 400 { problems } when invalid
import { handle, json, readJson } from "@/lib/server/http";
import { requireAdmin } from "@/lib/server/messaging/admin";
import { getHomeRules, saveHomeRules } from "@/lib/server/content/store";
import { DEFAULT_HOME_RULES } from "@/lib/server/content/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    return json({ rules: await getHomeRules(), defaults: DEFAULT_HOME_RULES });
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    requireAdmin(req);
    const body = await readJson(req);
    return json({ rules: await saveHomeRules(body.rules) });
  });
}
