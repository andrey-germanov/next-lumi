// Storage, feed, events and media uploads for /admin/content (see model.ts).
import { randomUUID } from "node:crypto";
import { FieldValue, type DocumentData, type Firestore, type Timestamp } from "firebase-admin/firestore";
import { adminBucket, adminDb } from "../firebaseAdmin";
import { HttpError } from "../http";
import {
  contentInputSchema,
  DEFAULT_HOME_RULES,
  homeRulesSchema,
  type HomeRules,
  emptyStats,
  eventSchema,
  kindProblems,
  PLACEMENT_BY_KIND,
  type ContentItem,
  type ContentStats,
} from "./model";

const CONTENT = "content";
const STATS = "contentStats";
const CONFIG = "contentConfig";

const iso = (value: unknown): string | null => {
  const ts = value as Timestamp | undefined;
  return ts?.toDate ? ts.toDate().toISOString() : null;
};

function toItem(id: string, data: DocumentData): ContentItem {
  return {
    ...(data as ContentItem),
    id,
    createdAt: iso(data.createdAt),
    updatedAt: iso(data.updatedAt),
    publishedAt: iso(data.publishedAt),
  };
}

function toStats(data: DocumentData | undefined): ContentStats {
  return { ...emptyStats(), ...(data ?? {}) } as ContentStats;
}

// ── Admin ─────────────────────────────────────────────────────────────────────

export async function listContent(): Promise<Array<ContentItem & { stats: ContentStats }>> {
  const db = adminDb();
  const snap = await db.collection(CONTENT).get();
  if (snap.empty) return [];
  const statsSnaps = await db.getAll(...snap.docs.map((d) => db.collection(STATS).doc(d.id)));
  const stats = new Map(statsSnaps.map((s) => [s.id, toStats(s.data())]));
  return snap.docs
    .map((d) => ({ ...toItem(d.id, d.data()), stats: stats.get(d.id) ?? emptyStats() }))
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
}

export async function saveContent(raw: unknown, options: { create: boolean }): Promise<ContentItem> {
  const parsed = contentInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, "invalid_content", {
      problems: parsed.error.issues.map((i) => `${i.path.join(".") || "item"}: ${i.message}`),
    });
  }
  const input = parsed.data;
  // Articles and tips are short-lived: published without an end date, they get one.
  // The app compares dates in UTC, so an item goes at about 01:00–02:00 in Europe.
  if (input.status === "published" && (input.kind === "article" || input.kind === "tip") && !input.schedule.until) {
    const { readingDays } = await getHomeRules();
    const from = input.schedule.start?.slice(0, 10) ?? new Date().toISOString().slice(0, 10);
    input.schedule.until = new Date(Date.parse(`${from}T00:00:00Z`) + (readingDays - 1) * 86_400_000).toISOString().slice(0, 10);
  }
  const problems = kindProblems(input);
  if (problems.length && input.status === "published") throw new HttpError(400, "invalid_content", { problems });

  const db = adminDb();
  const ref = db.collection(CONTENT).doc(input.id);
  return db.runTransaction(async (tx) => {
    const existing = await tx.get(ref);
    if (options.create && existing.exists) throw new HttpError(409, "id_taken");
    const before = existing.data();
    const data = {
      ...JSON.parse(JSON.stringify(input)),
      placement: PLACEMENT_BY_KIND[input.kind],
      updatedAt: FieldValue.serverTimestamp(),
      createdAt: before?.createdAt ?? FieldValue.serverTimestamp(),
      publishedAt:
        input.status === "published" ? (before?.status === "published" ? before.publishedAt : FieldValue.serverTimestamp()) : before?.publishedAt ?? null,
    };
    tx.set(ref, data);
    return { ...input, placement: data.placement, createdAt: null, updatedAt: null, publishedAt: null } as ContentItem;
  });
}

/** Deletes the item and its counters. Archive instead to keep the numbers. */
export async function deleteContent(id: string): Promise<void> {
  const db = adminDb();
  await db.recursiveDelete(db.collection(STATS).doc(id));
  await db.collection(CONTENT).doc(id).delete();
  // Media uploaded for this item lives under content/{id}/ (see startUpload).
  await adminBucket().deleteFiles({ prefix: `content/${id}/` }).catch(() => {});
}

/** Last 30 days of counters for one item, oldest first. */
export async function dailyStats(id: string): Promise<Array<{ day: string } & Partial<ContentStats>>> {
  // Read the last 30 day docs by id: a descending query on the id needs a composite index.
  const days = Array.from({ length: 30 }, (_, i) => new Date(Date.now() - (29 - i) * 86_400_000).toISOString().slice(0, 10));
  const col = adminDb().collection(STATS).doc(id).collection("days");
  const snaps = await adminDb().getAll(...days.map((d) => col.doc(d)));
  if (!snaps.some((s) => s.exists)) return [];
  // All 30 days, empty ones included, so the chart has a true time axis.
  return snaps.map((s) => ({ day: s.id, ...((s.data() ?? {}) as Partial<ContentStats>) }));
}

// ── Feed ──────────────────────────────────────────────────────────────────────

const today = () => new Date().toISOString().slice(0, 10);

/** Published items whose schedule has not ended, without team notes. */
export async function publicFeed() {
  const db = adminDb();
  const snap = await db.collection(CONTENT).where("status", "==", "published").get();
  const now = today();
  const docs = snap.docs.filter((d) => {
    const until = (d.get("schedule.until") as string | undefined)?.slice(0, 10);
    return !until || until >= now;
  });
  const statsSnaps = docs.length ? await db.getAll(...docs.map((d) => db.collection(STATS).doc(d.id))) : [];
  const likes = new Map(statsSnaps.map((s) => [s.id, (s.get("likes") as number | undefined) ?? 0]));
  return docs.map((d) => {
    const { note: _note, createdAt: _c, updatedAt, publishedAt, ...rest } = d.data();
    return { ...rest, id: d.id, updatedAt: iso(updatedAt), publishedAt: iso(publishedAt), likes: likes.get(d.id) ?? 0 };
  });
}

// ── Events ────────────────────────────────────────────────────────────────────

let knownIds: { ids: Set<string>; at: number } | null = null;
async function contentIds(db: Firestore): Promise<Set<string>> {
  if (knownIds && Date.now() - knownIds.at < 60_000) return knownIds.ids;
  const snap = await db.collection(CONTENT).select().get();
  knownIds = { ids: new Set(snap.docs.map((d) => d.id)), at: Date.now() };
  return knownIds.ids;
}

const COUNTER: Partial<Record<string, keyof ContentStats>> = {
  open: "opens",
  cta: "ctas",
  dismiss: "dismisses",
  snooze: "snoozes",
  done: "dones",
  share: "shares",
  share_open: "shareOpens",
  video_play: "videoPlays",
  video_complete: "videoCompletes",
};

/** Applies a batch of app events from one user. Unknown ids and bad events are skipped. */
export async function recordEvents(uid: string, rawEvents: unknown): Promise<{ accepted: number; likes: Record<string, number> }> {
  if (!Array.isArray(rawEvents)) throw new HttpError(400, "events_required");
  const db = adminDb();
  const ids = await contentIds(db);
  const day = today();
  let accepted = 0;
  const likes: Record<string, number> = {};

  for (const raw of rawEvents.slice(0, 50)) {
    const parsed = eventSchema.safeParse(raw);
    if (!parsed.success || !ids.has(parsed.data.id)) continue;
    const { id, type, value } = parsed.data;
    const statsRef = db.collection(STATS).doc(id);
    const dayRef = statsRef.collection("days").doc(day);
    const userRef = statsRef.collection("users").doc(uid);
    const bump = async (field: string, by = 1) => {
      const batch = db.batch();
      batch.set(statsRef, { [field]: FieldValue.increment(by) }, { merge: true });
      batch.set(dayRef, { [field]: FieldValue.increment(by) }, { merge: true });
      await batch.commit();
    };

    if (type === "impression") {
      await bump("impressions");
      try {
        await userRef.create({ seenAt: FieldValue.serverTimestamp() });
        await bump("viewers");
      } catch {
        /* already counted as a viewer */
      }
    } else if (type === "like" || type === "unlike") {
      const want = type === "like";
      const total = await db.runTransaction(async (tx) => {
        const [user, stats] = await Promise.all([tx.get(userRef), tx.get(statsRef)]);
        const current = (stats.get("likes") as number | undefined) ?? 0;
        if (!!user.get("liked") === want) return current;
        const delta = want ? 1 : -1;
        tx.set(userRef, { liked: want, likedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(statsRef, { likes: FieldValue.increment(delta) }, { merge: true });
        tx.set(dayRef, { likes: FieldValue.increment(delta) }, { merge: true });
        return Math.max(0, current + delta);
      });
      likes[id] = total;
    } else if (type === "vote") {
      if (typeof value !== "string" || !/^[\w-]{1,30}$/.test(value)) continue;
      await db.runTransaction(async (tx) => {
        const user = await tx.get(userRef);
        if (user.get("vote")) return;
        tx.set(userRef, { vote: value, votedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.set(statsRef, { votes: { [value]: FieldValue.increment(1) } }, { merge: true });
        tx.set(dayRef, { voteCount: FieldValue.increment(1) }, { merge: true });
      });
    } else if (type === "step") {
      if (typeof value !== "number" || value < 1 || value > 6) continue;
      await db.runTransaction(async (tx) => {
        const user = await tx.get(userRef);
        if (((user.get("step") as number | undefined) ?? 0) >= value) return;
        tx.set(userRef, { step: value }, { merge: true });
        tx.set(statsRef, { steps: { [String(value)]: FieldValue.increment(1) } }, { merge: true });
      });
    } else {
      const field = COUNTER[type];
      if (!field) continue;
      await bump(field);
      if (type === "open" || type === "cta") {
        // Unique tappers, like viewers: the tap rate is users who tapped / users who saw.
        await db.runTransaction(async (tx) => {
          const user = await tx.get(userRef);
          if (user.get("tapped")) return;
          tx.set(userRef, { tapped: true }, { merge: true });
          tx.set(statsRef, { tappers: FieldValue.increment(1) }, { merge: true });
          tx.set(dayRef, { tappers: FieldValue.increment(1) }, { merge: true });
        });
      }
    }
    accepted += 1;
  }
  return { accepted, likes };
}

// ── Media ─────────────────────────────────────────────────────────────────────

const MEDIA_TYPES: Record<string, number> = {
  "image/jpeg": 15,
  "image/png": 15,
  "image/webp": 15,
  "image/gif": 15,
  "video/mp4": 300,
  "video/quicktime": 300,
};

/**
 * Starts a resumable upload the admin's browser finishes itself (big videos
 * don't fit the 4.5 MB Vercel body limit). The session is bound to the
 * browser's origin, so GCS answers its CORS checks without a bucket CORS config.
 * The download token makes the file readable by URL only (Storage rules stay closed).
 */
export async function startUpload(input: { itemId?: unknown; fileName?: unknown; contentType?: unknown; size?: unknown }, origin: string) {
  const contentType = typeof input.contentType === "string" ? input.contentType : "";
  const maxMb = MEDIA_TYPES[contentType];
  if (!maxMb) throw new HttpError(400, "unsupported_type", { allowed: Object.keys(MEDIA_TYPES) });
  const size = typeof input.size === "number" ? input.size : 0;
  if (size <= 0 || size > maxMb * 1024 * 1024) throw new HttpError(400, "file_too_large", { maxMb });
  const folder = typeof input.itemId === "string" && /^[a-z0-9_-]{1,80}$/.test(input.itemId) ? input.itemId : "_drafts";
  const name = (typeof input.fileName === "string" ? input.fileName : "file")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .slice(-60);
  const path = `content/${folder}/${Date.now()}-${name}`;
  const token = randomUUID();
  const bucket = adminBucket();
  const [uploadUrl] = await bucket.file(path).createResumableUpload({
    origin,
    metadata: {
      contentType,
      cacheControl: "public, max-age=31536000, immutable",
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  const publicUrl = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
  return { uploadUrl, publicUrl, path };
}


// ── Home rules ────────────────────────────────────────────────────────────────

export async function getHomeRules(): Promise<HomeRules> {
  const snap = await adminDb().collection(CONFIG).doc("home").get();
  const parsed = homeRulesSchema.safeParse({ ...DEFAULT_HOME_RULES, ...(snap.data() ?? {}), nativePriority: { ...DEFAULT_HOME_RULES.nativePriority, ...(snap.get("nativePriority") ?? {}) } });
  return parsed.success ? parsed.data : DEFAULT_HOME_RULES;
}

export async function saveHomeRules(raw: unknown): Promise<HomeRules> {
  const parsed = homeRulesSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, "invalid_rules", { problems: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });
  await adminDb().collection(CONFIG).doc("home").set({ ...parsed.data, updatedAt: FieldValue.serverTimestamp() });
  return parsed.data;
}
