// GET /api/content/feed — published in-app content (banners, articles, tips).
// Public and cached at the CDN for a minute; the app checks the audience itself.
import { handle, json } from "@/lib/server/http";
import { getHomeRules, publicFeed } from "@/lib/server/content/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return handle(async () =>
    json({ version: 2, items: await publicFeed(), rules: await getHomeRules() }, 200, {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    }),
  );
}
