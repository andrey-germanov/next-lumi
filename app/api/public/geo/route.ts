// GET /api/public/geo — the caller's country from its IP, for the mobile app.
// Vercel sets x-vercel-ip-country on every request. We read the header only:
// the IP is not logged or stored. The app uses it to show rubles in onboarding
// demos only to people in Russia (a Russian-language phone is often outside it).

export const runtime = "edge";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const raw = req.headers.get("x-vercel-ip-country") ?? "";
  const country = /^[A-Z]{2}$/.test(raw) ? raw : null;
  // Per caller: never cache in the CDN, or one country would be served to all.
  return Response.json({ country }, { headers: { "Cache-Control": "private, no-store" } });
}
