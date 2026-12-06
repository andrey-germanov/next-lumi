// Legacy push channel: OneSignal, for installs that have not migrated yet.
//
// The app (src/config/onesignal.ts) tags its OneSignal subscription
// `lumi_migrated=1` right after it stores an Expo token. Here we target only
// subscriptions WITHOUT that tag, so:
//   - migrated installs get the campaign once, via Expo (campaigns.ts);
//   - old app versions (no Expo token) still get it, via OneSignal;
//   - a new version whose token write failed is not tagged, so it isn't lost.
//
// Env: ONESIGNAL_REST_API_KEY (OneSignal → Settings → Keys & IDs),
//      ONESIGNAL_APP_ID (optional, defaults to Lumi's app).
// When the key is missing the legacy send is skipped, never an error.
//
// Old app versions don't read our `data`, so a legacy push just opens the app
// (no deep link). Android had no working OneSignal subscriptions — iOS only.

import { createHash } from "node:crypto";

const API_URL = "https://api.onesignal.com/notifications?c=push";
const DEFAULT_APP_ID = "5ef603f6-527b-40e2-b2fb-8e4eda8f5014";
export const MIGRATED_TAG = "lumi_migrated";

export interface LegacyPushInput {
  campaignId: string;
  name?: string;
  title?: string;
  body: string;
  /** Two-letter app locales; empty = everyone. */
  locales?: string[];
}

export type LegacyPushResult =
  | { status: "sent"; notificationId: string; recipients: number | null }
  | { status: "no_recipients" }
  | { status: "skipped"; reason: "not_configured" }
  | { status: "failed"; httpStatus: number; error: string };

/** Deterministic UUID (v5-style) from a campaign id — OneSignal wants a UUID. */
function uuidFrom(id: string): string {
  const h = createHash("sha1").update(`lumi-campaign:${id}`).digest("hex").slice(0, 32).split("");
  h[12] = "5";
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  const s = h.join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

export const legacyConfigured = () => !!process.env.ONESIGNAL_REST_API_KEY?.trim();

type Filter = { field: string; key?: string; relation: string; value?: string } | { operator: "OR" };

/** Not migrated AND (language A OR language B …). OneSignal ORs groups, so the tag repeats per group. */
function buildFilters(locales: string[]): Filter[] {
  const notMigrated: Filter = { field: "tag", key: MIGRATED_TAG, relation: "not_exists" };
  if (!locales.length) return [notMigrated];
  return locales.flatMap((locale, index) => [
    ...(index > 0 ? [{ operator: "OR" } as const] : []),
    notMigrated,
    { field: "language", relation: "=", value: locale },
  ]);
}

export async function sendLegacyPush(input: LegacyPushInput): Promise<LegacyPushResult> {
  const key = process.env.ONESIGNAL_REST_API_KEY?.trim();
  if (!key) return { status: "skipped", reason: "not_configured" };
  const appId = process.env.ONESIGNAL_APP_ID?.trim() || DEFAULT_APP_ID;

  const payload = {
    app_id: appId,
    target_channel: "push",
    ...(input.name ? { name: input.name } : {}),
    ...(input.title ? { headings: { en: input.title } } : {}),
    contents: { en: input.body },
    filters: buildFilters(input.locales ?? []),
    ios_sound: "default",
    data: { type: "campaign", campaignId: input.campaignId, channel: "onesignal" },
    // Retries of this request must not send twice.
    idempotency_key: uuidFrom(input.campaignId),
  };

  // New OneSignal keys use "Key …", legacy REST keys "Basic …".
  for (const scheme of ["Key", "Basic"]) {
    let response: Response;
    try {
      response = await fetch(API_URL, {
        method: "POST",
        headers: { Authorization: `${scheme} ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (error) {
      return { status: "failed", httpStatus: 0, error: String(error).slice(0, 200) };
    }
    if (response.status === 401 || response.status === 403) continue;
    const body = (await response.json().catch(() => ({}))) as {
      id?: string;
      recipients?: number;
      errors?: unknown;
    };
    if (!response.ok) {
      return { status: "failed", httpStatus: response.status, error: JSON.stringify(body.errors ?? body).slice(0, 300) };
    }
    // OneSignal answers 200 with an empty id when the filters match nobody.
    if (!body.id) return { status: "no_recipients" };
    return { status: "sent", notificationId: body.id, recipients: typeof body.recipients === "number" ? body.recipients : null };
  }
  return { status: "failed", httpStatus: 401, error: "OneSignal rejected the API key" };
}
