// Who a campaign goes to.
//
// Push: every Expo token under users/{uid}/pushTokens (pushTokenService — every
//   install with notifications allowed, guests included) and
//   users/{uid}/devices (Family Sharing). Deduped by token: one device can sit
//   under a guest uid and an account uid at once.
// Email: Firebase Auth accounts with an email. Anonymous backup identities have
//   no provider and no email, so they never qualify. The locale comes from the
//   user's freshest device token (Auth itself stores none).
import type { DocumentReference, Timestamp } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../firebaseAdmin";
import { isExpoToken } from "./expoPush";
import { normalizeEmail } from "./email";
import { isPremium } from "../premium";

export interface AudienceFilter {
  /** Two-letter app locales; empty = everyone. */
  locales?: string[];
  /** Push only: "ios" | "android"; empty = both. */
  platforms?: string[];
  /** Only these uids (test sends, hand-picked lists). */
  uids?: string[];
  /** Email only: only these addresses (test sends). */
  emails?: string[];
  /** Subscription state via the Adapty Server API; empty = everyone. Guests (no Adapty identity) count as free. */
  premium?: "premium" | "free";
}

export interface PremiumStats {
  /** Users left out because the Adapty check failed. */
  premiumUnknown: number;
}

/** Keeps only uids whose Premium state matches. Failed checks are left out and counted. */
async function filterByPremium<T extends { uid: string }>(
  targets: T[],
  want: "premium" | "free" | undefined,
  stats?: PremiumStats,
): Promise<T[]> {
  if (!want) return targets;
  const uids = [...new Set(targets.map((t) => t.uid).filter(Boolean))];
  const state = new Map<string, boolean | null>();
  for (let i = 0; i < uids.length; i += 10) {
    await Promise.all(
      uids.slice(i, i + 10).map(async (uid) => {
        try {
          state.set(uid, await isPremium(uid));
        } catch {
          state.set(uid, null);
        }
      }),
    );
  }
  if (stats) stats.premiumUnknown += [...state.values()].filter((v) => v === null).length;
  return targets.filter((t) => {
    const value = state.get(t.uid);
    return value !== null && value !== undefined && value === (want === "premium");
  });
}

export interface PushAudienceOptions {
  /**
   * Only tokens written by the current app's pushTokenService (`lumiPush`).
   * Those installs are tagged lumi_migrated in OneSignal; every other install
   * is reached by the legacy OneSignal send instead, so nobody gets both.
   */
  onlyMigrated?: boolean;
}

export interface PushTarget {
  uid: string;
  token: string;
  locale: string;
  platform: string | null;
  ref: DocumentReference;
}

export interface EmailTarget {
  uid: string;
  email: string;
  locale: string | null;
  platform: string | null;
}

interface RawToken {
  token?: unknown;
  locale?: unknown;
  language?: unknown;
  platform?: unknown;
  lumiPush?: unknown;
  updatedAt?: Timestamp;
}

const short = (value: unknown) => (typeof value === "string" && value ? value.slice(0, 2).toLowerCase() : null);
const list = (values?: string[]) => (values ?? []).map((v) => v.trim()).filter(Boolean);

/** All device tokens, freshest first, deduped by token. */
async function allTokens(uids?: string[], options: PushAudienceOptions = {}): Promise<PushTarget[]> {
  const db = adminDb();
  const docs = uids?.length
    ? (
        await Promise.all(
          uids.flatMap((uid) => [
            db.collection("users").doc(uid).collection("pushTokens").get(),
            db.collection("users").doc(uid).collection("devices").get(),
          ]),
        )
      ).flatMap((snap) => snap.docs)
    : (await Promise.all([db.collectionGroup("pushTokens").get(), db.collectionGroup("devices").get()])).flatMap(
        (snap) => snap.docs,
      );

  const rows = docs
    .filter((doc) => doc.ref.parent.parent?.parent.id === "users")
    .map((doc) => ({ doc, data: doc.data() as RawToken }))
    .filter(({ data }) => isExpoToken(data.token))
    // Before dedupe: the same token may also sit in an unmarked devices doc.
    .filter(({ data }) => !options.onlyMigrated || data.lumiPush === 1)
    .sort((a, b) => (b.data.updatedAt?.toMillis() ?? 0) - (a.data.updatedAt?.toMillis() ?? 0));

  const seen = new Set<string>();
  const out: PushTarget[] = [];
  for (const { doc, data } of rows) {
    const token = data.token as string;
    if (seen.has(token)) continue;
    seen.add(token);
    out.push({
      uid: doc.ref.parent.parent!.id,
      token,
      locale: short(data.locale) ?? short(data.language) ?? "en",
      platform: typeof data.platform === "string" ? data.platform : null,
      ref: doc.ref,
    });
  }
  return out;
}

export async function pushAudience(
  filter: AudienceFilter,
  options: PushAudienceOptions = {},
  stats?: PremiumStats,
): Promise<PushTarget[]> {
  const locales = list(filter.locales);
  const platforms = list(filter.platforms);
  const uids = list(filter.uids);
  const matched = (await allTokens(uids.length ? uids : undefined, options)).filter(
    (target) =>
      (!locales.length || locales.includes(target.locale)) &&
      (!platforms.length || (target.platform !== null && platforms.includes(target.platform))),
  );
  return filterByPremium(matched, filter.premium, stats);
}

/** uid → { locale, platform } of the user's freshest device. */
async function deviceInfoByUid(uids?: string[]): Promise<Map<string, { locale: string; platform: string | null }>> {
  const map = new Map<string, { locale: string; platform: string | null }>();
  for (const target of await allTokens(uids)) {
    if (!map.has(target.uid)) map.set(target.uid, { locale: target.locale, platform: target.platform });
  }
  return map;
}

export interface EmailAudienceStats extends PremiumStats {
  /** Accounts left out because a language was selected and theirs is unknown (no device token). */
  noLocale: number;
}

export async function emailAudience(filter: AudienceFilter, stats?: EmailAudienceStats): Promise<EmailTarget[]> {
  const auth = adminAuth();
  const uids = list(filter.uids);
  const emails = list(filter.emails).map(normalizeEmail);
  const locales = list(filter.locales);

  let users;
  if (uids.length || emails.length) {
    const identifiers = [...uids.map((uid) => ({ uid })), ...emails.map((email) => ({ email }))];
    users = [];
    for (let i = 0; i < identifiers.length; i += 100) {
      users.push(...(await auth.getUsers(identifiers.slice(i, i + 100))).users);
    }
  } else {
    users = [];
    let pageToken: string | undefined;
    do {
      const page = await auth.listUsers(1000, pageToken);
      users.push(...page.users);
      pageToken = page.pageToken;
    } while (pageToken);
  }

  const devices = await deviceInfoByUid(uids.length ? uids : undefined);
  const seen = new Set<string>();
  const out: EmailTarget[] = [];
  for (const user of users) {
    if (!user.email || user.disabled || user.providerData.length === 0) continue;
    const email = normalizeEmail(user.email);
    if (seen.has(email)) continue;
    seen.add(email);
    const device = devices.get(user.uid);
    const locale = device?.locale ?? null;
    if (locales.length && !locale) {
      if (stats) stats.noLocale += 1;
      continue;
    }
    if (locales.length && !locales.includes(locale!)) continue;
    out.push({ uid: user.uid, email, locale, platform: device?.platform ?? null });
  }
  const filtered = await filterByPremium(out, filter.premium, stats);
  // Explicit test addresses with no Lumi account still get the email.
  for (const email of emails) {
    if (!seen.has(email)) filtered.push({ uid: "", email, locale: null, platform: null });
  }
  return filtered;
}

/** Locale/platform for one user (transactional emails). */
export async function deviceInfo(uid: string): Promise<{ locale: string | null; platform: string | null }> {
  const info = (await deviceInfoByUid([uid])).get(uid);
  return { locale: info?.locale ?? null, platform: info?.platform ?? null };
}
