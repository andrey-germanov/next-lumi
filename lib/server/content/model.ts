// In-app content managed from /admin/content: Home banners (6 kinds) and
// short reading items (articles and tips).
//
// Firestore (server-only — no client rule matches these paths, so the default
// deny applies):
//   content/{id}                          — the item (ContentItem)
//   contentStats/{id}                     — counters (ContentStats)
//   contentStats/{id}/days/{YYYY-MM-DD}   — daily counters for the admin chart
//   contentStats/{id}/users/{uid}         — per-user state: seen, liked, vote
//
// The app checks the audience itself (it knows the plan, versions and setup
// flags); the feed only drops drafts, archived items and closed schedules.
import { z } from "zod";

export const CONTENT_LOCALES = ["en", "ru", "uk", "de", "es", "it", "ja", "ka", "pl", "ro", "vi"] as const;
export const BANNER_KINDS = ["compact", "hero", "offer", "steps", "poll", "alert"] as const;
export const READING_KINDS = ["article", "tip"] as const;
export const CONTENT_KINDS = [...BANNER_KINDS, ...READING_KINDS] as const;
export const CONTENT_STATUSES = ["draft", "published", "archived"] as const;
export const PLACEMENTS = ["home_top", "home_carousel", "home_reading"] as const;
export const PLANS = ["free", "premium", "family"] as const;
export const SETUP_FLAGS = ["notifications", "applePay", "bankNotifications", "bankImport", "firstExpense"] as const;
/** Icons the app knows (Hugeicons-style strokes drawn in the app). */
export const CONTENT_ICONS = [
  "sparkles", "bell", "card", "wallet", "chart", "family", "gift", "megaphone", "lightbulb", "shield", "warning", "android", "telegram", "globe",
] as const;
export const TONES = ["neutral", "green", "gold", "red", "blue"] as const;

export type ContentKind = (typeof CONTENT_KINDS)[number];

/** Default placement per kind; the editor may not change it for banners. */
export const PLACEMENT_BY_KIND: Record<ContentKind, (typeof PLACEMENTS)[number]> = {
  compact: "home_carousel",
  poll: "home_carousel",
  hero: "home_top",
  offer: "home_top",
  steps: "home_top",
  alert: "home_top",
  article: "home_reading",
  tip: "home_reading",
};

const httpsUrl = z.string().trim().max(2000).regex(/^https:\/\//, "must be https");
const appLink = z.string().trim().max(200).regex(/^lumi:\/\/[a-z0-9/_-]*$/i, "must be lumi://…");
const isoDate = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z?)?$/, "YYYY-MM-DD");
const version = z.string().trim().regex(/^\d+(\.\d+){0,3}$/, "like 3.02.11");
const short = (max: number) => z.string().trim().max(max);
const range = z
  .object({ min: z.number().int().min(0).max(3650).optional(), max: z.number().int().min(0).max(3650).optional() })
  .optional();

export const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("app"), value: appLink }),
  z.object({ type: z.literal("url"), value: httpsUrl }),
  // Opens the item's own reading screen (article/tip) or the details sheet.
  z.object({ type: z.literal("open") }),
]);

export const mediaSchema = z.object({
  type: z.enum(["image", "video"]),
  url: httpsUrl,
  posterUrl: httpsUrl.optional(),
  width: z.number().int().positive().max(10000).optional(),
  height: z.number().int().positive().max(10000).optional(),
  durationSec: z.number().positive().max(3600).optional(),
  /** Crop window in cards: 0 = keep the top, 1 = keep the bottom. Unset = auto. */
  focusY: z.number().min(0).max(1).optional(),
});

const stepCopy = z.object({ title: short(80).min(1), body: short(240).optional(), cta: short(30).optional() });
const optionCopy = z.object({ id: short(30).min(1), label: short(60).min(1) });

export const copySchema = z.object({
  title: short(120).min(1),
  subtitle: short(200).optional(),
  /** Banner details / article body. Plain text: blank line = paragraph, **bold**. */
  body: short(8000).optional(),
  cta: short(30).optional(),
  secondaryCta: short(30).optional(),
  /** Small label above the title (e.g. "New · iOS 27"). */
  eyebrow: short(40).optional(),
  /** Offer: promo code shown on the banner. */
  code: short(30).optional(),
  steps: z.array(stepCopy).max(6).optional(),
  options: z.array(optionCopy).max(6).optional(),
  /** Poll: text after a vote. */
  thanks: short(120).optional(),
});

export const audienceSchema = z
  .object({
    platforms: z.array(z.enum(["ios", "android"])).max(2).optional(),
    minVersion: version.optional(),
    maxVersion: version.optional(),
    minOS: z.number().min(0).max(99).optional(),
    plans: z.array(z.enum(PLANS)).max(3).optional(),
    locales: z.array(z.enum(CONTENT_LOCALES)).max(CONTENT_LOCALES.length).optional(),
    installedDays: range,
    activeDays: range,
    account: z.enum(["signedIn", "guest"]).optional(),
    /** Setup flags: true = only users who did it, false = only users who did not. */
    when: z.partialRecord(z.enum(SETUP_FLAGS), z.boolean()).optional(),
  })
  .default({});

export const contentInputSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9_-]{2,79}$/, "lower case, digits, _ and -, 3–80 chars"),
  kind: z.enum(CONTENT_KINDS),
  status: z.enum(CONTENT_STATUSES).default("draft"),
  priority: z.number().int().min(0).max(1000).default(50),
  audience: audienceSchema,
  schedule: z.object({ start: isoDate.optional(), until: isoDate.optional() }).default({}),
  behavior: z
    .object({
      dismissible: z.boolean().default(true),
      maxShows: z.number().int().min(1).max(1000).optional(),
      snoozeDays: z.number().int().min(1).max(90).optional(),
      /** Offer: show "N days left" from schedule.until. */
      countdown: z.boolean().optional(),
      /** Tip/article: show the Share button. */
      shareable: z.boolean().optional(),
      likes: z.boolean().default(true),
    })
    .default({ dismissible: true, likes: true }),
  icon: z.enum(CONTENT_ICONS).optional(),
  tone: z.enum(TONES).default("neutral"),
  action: actionSchema.optional(),
  /** Steps: one action per step, same order as copy.steps. */
  stepActions: z.array(actionSchema.nullable()).max(6).optional(),
  media: mediaSchema.optional(),
  /** Tip share screen background. */
  shareBackground: httpsUrl.optional(),
  readMinutes: z.number().int().min(1).max(60).optional(),
  copy: z.partialRecord(z.enum(CONTENT_LOCALES), copySchema).refine((c) => Object.keys(c).length > 0, "at least one language"),
  /** Note for the team, never sent to the app. */
  note: short(500).optional(),
});

export type ContentInput = z.infer<typeof contentInputSchema>;

export interface ContentItem extends ContentInput {
  placement: (typeof PLACEMENTS)[number];
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
}

/** Extra checks zod can't express per kind. Returns a list of problems. */
export function kindProblems(input: ContentInput): string[] {
  const problems: string[] = [];
  const copies = Object.entries(input.copy);
  const ifAny = (check: (c: z.infer<typeof copySchema>) => boolean, text: string) => {
    for (const [locale, c] of copies) if (c && !check(c)) problems.push(`${locale}: ${text}`);
  };
  switch (input.kind) {
    case "poll":
      ifAny((c) => (c.options?.length ?? 0) >= 2, "a poll needs 2–6 options");
      {
        const ids = copies.map(([, c]) => (c?.options ?? []).map((o) => o.id).join("|"));
        if (new Set(ids).size > 1) problems.push("poll option ids must be the same in every language");
      }
      break;
    case "steps": {
      ifAny((c) => (c.steps?.length ?? 0) >= 1, "add at least one step");
      const counts = new Set(copies.map(([, c]) => c?.steps?.length ?? 0));
      if (counts.size > 1) problems.push("every language needs the same number of steps");
      break;
    }
    case "hero":
      if (!input.media) problems.push("a hero banner needs an image or video");
      break;
    case "article":
      ifAny((c) => !!c.body?.trim(), "an article needs a body");
      break;
    case "tip":
      ifAny((c) => !!c.body?.trim() || !!c.subtitle?.trim(), "a tip needs text");
      break;
    case "alert":
      if (input.behavior.dismissible) problems.push("an alert closes only with its button: turn off “Can close with ✕”");
      break;
  }
  if (input.audience.minVersion && input.audience.maxVersion && cmpVersion(input.audience.minVersion, input.audience.maxVersion) > 0) {
    problems.push("min app version is above max");
  }
  if (input.schedule.start && input.schedule.until && input.schedule.start > input.schedule.until) {
    problems.push("start date is after the end date");
  }
  return problems;
}

export function cmpVersion(a: string, b: string): number {
  const x = a.split(".").map((n) => parseInt(n, 10) || 0);
  const y = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// ── Stats ─────────────────────────────────────────────────────────────────────

export const EVENT_TYPES = [
  "impression", // shown on screen (once per app session)
  "open", // banner tapped / reading screen opened
  "cta", // main button
  "dismiss", // ✕
  "snooze", // "Later"
  "done", // alert "Done" / last step finished
  "step", // value = step index reached (1-based)
  "vote", // value = option id
  "like",
  "unlike",
  "share", // share sheet opened from the tip share screen
  "share_open", // share screen opened
  "video_play",
  "video_complete",
] as const;
export type ContentEventType = (typeof EVENT_TYPES)[number];

export const eventSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{2,79}$/),
  type: z.enum(EVENT_TYPES),
  value: z.union([z.string().max(30), z.number().int().min(0).max(100)]).optional(),
});

export interface ContentStats {
  impressions: number;
  viewers: number;
  /** Unique users who opened the item or tapped its button. */
  tappers: number;
  opens: number;
  ctas: number;
  dismisses: number;
  snoozes: number;
  dones: number;
  likes: number;
  shares: number;
  shareOpens: number;
  videoPlays: number;
  videoCompletes: number;
  votes: Record<string, number>;
  steps: Record<string, number>;
}

export const emptyStats = (): ContentStats => ({
  impressions: 0,
  viewers: 0,
  tappers: 0,
  opens: 0,
  ctas: 0,
  dismisses: 0,
  snoozes: 0,
  dones: 0,
  likes: 0,
  shares: 0,
  shareOpens: 0,
  videoPlays: 0,
  videoCompletes: 0,
  votes: {},
  steps: {},
});


// ── Home rules: how much the Home screen may show at once ─────────────────────
// Sent with the feed; the app keeps its own copy of these defaults for offline.

/** Banners the app draws itself; their priority sits on the same 0–1000 scale as items. */
export const NATIVE_NOTICES = ["update", "yearRecap", "aiScanLimit", "support"] as const;

export const homeRulesSchema = z.object({
  /** Notices on Home at once. Problems (Wallet errors, alerts) never count. */
  maxNotices: z.number().int().min(0).max(6),
  /** The same while the setup checklist or the first-record card is on Home. */
  maxNoticesOnboarding: z.number().int().min(0).max(6),
  /** Compact news cards in the carousel at once; the rest rotate. */
  carouselMax: z.number().int().min(1).max(10),
  /** After the user closes or answers a notice, its slot stays empty this long. */
  quietHours: z.number().min(0).max(168),
  /** Articles and tips published without an end date show this many days (incl. the first). */
  readingDays: z.number().int().min(1).max(60),
  nativePriority: z.object(Object.fromEntries(NATIVE_NOTICES.map((n) => [n, z.number().int().min(0).max(1000)])) as Record<(typeof NATIVE_NOTICES)[number], z.ZodNumber>),
});
export type HomeRules = z.infer<typeof homeRulesSchema>;

export const DEFAULT_HOME_RULES: HomeRules = {
  maxNotices: 2,
  maxNoticesOnboarding: 1,
  carouselMax: 3,
  quietHours: 6,
  readingDays: 4,
  nativePriority: { update: 600, yearRecap: 450, aiScanLimit: 300, support: 40 },
};
