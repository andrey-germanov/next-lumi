// In-app support chat (spec: money-tracker/docs/support-chat-spec.md).
//
// One thread per Firebase uid (real account or the anonymous backup identity):
//   users/{uid}/support/thread                — what the app reads (owner rules)
//   users/{uid}/support/thread/messages/{id}  — the conversation
//   supportInbox/{uid}                        — server-only summary for /admin/support
//   Storage support/{uid}/{id}.jpg            — screenshots (server-only path,
//                                               served by a download-token URL)
//
// Every write goes through here (Admin SDK), so nothing new is needed in the
// security rules. The operator gets an email for each user message.
import { randomUUID } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminBucket, adminDb } from "./firebaseAdmin";
import { HttpError } from "./http";
import { isExpoToken, sendExpoPushes, type OutgoingPush } from "./messaging/expoPush";
import { SITE_URL } from "../constants";

const MAX_TEXT = 4000;
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const RATE_LIMIT_PER_HOUR = 30;

const threadRef = (uid: string) => adminDb().collection("users").doc(uid).collection("support").doc("thread");
const messagesRef = (uid: string) => threadRef(uid).collection("messages");
const inboxRef = (uid: string) => adminDb().collection("supportInbox").doc(uid);

export interface SupportContext {
  appVersion?: string;
  build?: string;
  platform?: string;
  osVersion?: string;
  locale?: string;
  premium?: boolean;
  adaptyProfileId?: string;
  email?: string;
  records?: number;
  installedAt?: string;
  firstRecordAt?: string;
  accountCreatedAt?: string;
  premiumActive?: boolean;
  premiumSince?: string;
  premiumExpiresAt?: string;
  premiumProduct?: string;
  premiumWillRenew?: boolean;
  premiumLifetime?: boolean;
  premiumTrial?: boolean;
}

/** Keeps only known keys with sane types and lengths; the app is not trusted. */
function cleanContext(raw: unknown): SupportContext {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown, max = 120) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);
  const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const date = (v: unknown) => {
    if (typeof v !== "string") return undefined;
    const t = Date.parse(v);
    return Number.isFinite(t) ? new Date(t).toISOString() : undefined;
  };
  const out: SupportContext = {
    appVersion: str(src.appVersion, 32),
    build: str(src.build, 32),
    platform: str(src.platform, 16),
    osVersion: str(src.osVersion, 32),
    locale: str(src.locale, 16),
    premium: typeof src.premium === "boolean" ? src.premium : undefined,
    adaptyProfileId: str(src.adaptyProfileId, 80),
    email: str(src.email, 200),
    records: typeof src.records === "number" && Number.isFinite(src.records) ? Math.max(0, Math.round(src.records)) : undefined,
    installedAt: date(src.installedAt),
    firstRecordAt: date(src.firstRecordAt),
    accountCreatedAt: date(src.accountCreatedAt),
    premiumActive: bool(src.premiumActive),
    premiumSince: date(src.premiumSince),
    premiumExpiresAt: date(src.premiumExpiresAt),
    premiumProduct: str(src.premiumProduct, 120),
    premiumWillRenew: bool(src.premiumWillRenew),
    premiumLifetime: bool(src.premiumLifetime),
    premiumTrial: bool(src.premiumTrial),
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as SupportContext;
}

const iso = (value: unknown) => (value instanceof Timestamp ? value.toDate().toISOString() : null);

// ── Screenshots ────────────────────────────────────────────────────────────

async function storeImage(uid: string, base64: string): Promise<string> {
  const clean = base64.replace(/^data:image\/\w+;base64,/, "");
  const bytes = Buffer.from(clean, "base64");
  if (bytes.length === 0) throw new HttpError(400, "invalid_image");
  if (bytes.length > MAX_IMAGE_BYTES) throw new HttpError(413, "image_too_large");
  // JPEG magic number: the app always sends a compressed JPEG.
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new HttpError(400, "invalid_image");

  const bucket = adminBucket();
  const path = `support/${uid}/${randomUUID()}.jpg`;
  const token = randomUUID();
  await bucket.file(path).save(bytes, {
    resumable: false,
    metadata: { contentType: "image/jpeg", metadata: { firebaseStorageDownloadTokens: token } },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

const MAX_LOG_BYTES = 400 * 1024;

/** The app's action log (plain text) → Storage, readable by a download-token URL. */
async function storeActionLog(uid: string, raw: unknown): Promise<string | null> {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const bytes = Buffer.from(raw.slice(0, MAX_LOG_BYTES), "utf8");
  const bucket = adminBucket();
  const path = `support/${uid}/logs/${Date.now()}.txt`;
  const token = randomUUID();
  await bucket.file(path).save(bytes, {
    resumable: false,
    metadata: {
      contentType: "text/plain; charset=utf-8",
      metadata: { firebaseStorageDownloadTokens: token },
    },
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
}

/** Earliest of several ISO dates (the best guess of when the user started). */
export function earliest(...dates: (string | undefined)[]): string | undefined {
  const ts = dates.map((d) => (d ? Date.parse(d) : NaN)).filter(Number.isFinite);
  return ts.length ? new Date(Math.min(...ts)).toISOString() : undefined;
}

/** "34 d" style age of an ISO date, for the operator email. */
function age(iso?: string): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  return Number.isFinite(days) && days >= 0 ? `${days} d` : null;
}

// ── User → operator ────────────────────────────────────────────────────────

export async function postUserMessage(
  uid: string,
  accountEmail: string | undefined,
  body: Record<string, unknown>,
): Promise<{ id: string }> {
  const text = typeof body.text === "string" ? body.text.trim() : "";
  const image = typeof body.image === "string" && body.image.length > 0 ? body.image : null;
  if (!text && !image) throw new HttpError(400, "empty_message");
  if (text.length > MAX_TEXT) throw new HttpError(400, "text_too_long");

  const since = Timestamp.fromMillis(Date.now() - 60 * 60 * 1000);
  // Single-field filter only: a (from, createdAt) query would need a composite index.
  const recent = await messagesRef(uid).where("createdAt", ">", since).limit(RATE_LIMIT_PER_HOUR * 3).get();
  const sentByUser = recent.docs.filter((doc) => doc.get("from") === "user").length;
  if (sentByUser >= RATE_LIMIT_PER_HOUR) throw new HttpError(429, "rate_limited");

  const imageUrl = image ? await storeImage(uid, image) : null;
  // A missing log must never block the message itself.
  const actionLogUrl = await storeActionLog(uid, body.actionLog).catch((error) => {
    console.warn("[support] action log upload failed", error);
    return null;
  });
  const context = cleanContext(body.context);
  const email = accountEmail ?? context.email ?? null;

  const db = adminDb();
  const isNew = !(await inboxRef(uid).get()).exists;
  const messageRef = messagesRef(uid).doc();
  const now = FieldValue.serverTimestamp();
  const preview = text || "📷";
  const batch = db.batch();
  batch.set(messageRef, { from: "user", text, ...(imageUrl ? { imageUrl } : {}), createdAt: now });
  // The log link stays server-side (inbox only): the app never needs it.
  batch.set(threadRef(uid), { lastMessageAt: now, lastFrom: "user" }, { merge: true });
  batch.set(
    inboxRef(uid),
    {
      uid,
      status: "open",
      lastMessageAt: now,
      lastText: preview.slice(0, 200),
      lastFrom: "user",
      unreadByAgent: FieldValue.increment(1),
      email,
      context,
      ...(actionLogUrl ? { actionLogUrl, actionLogAt: now } : {}),
      ...(isNew ? { createdAt: now } : {}),
    },
    { merge: true },
  );
  await batch.commit();

  await notifyOperator(uid, text, imageUrl, context, email, actionLogUrl).catch((error) =>
    console.warn("[support] operator email failed", error),
  );
  return { id: messageRef.id };
}

async function notifyOperator(
  uid: string,
  text: string,
  imageUrl: string | null,
  context: SupportContext,
  email: string | null,
  actionLogUrl: string | null,
): Promise<void> {
  const to = process.env.SUPPORT_NOTIFY_EMAIL?.trim();
  const apiKey = process.env.RESEND_API_KEY?.trim();
  // Own sender for operator mail, so it can work before the campaign domain is verified.
  const from = process.env.SUPPORT_EMAIL_FROM?.trim() || process.env.EMAIL_FROM?.trim();
  if (!to || !apiKey || !from) {
    console.warn("[support] SUPPORT_NOTIFY_EMAIL / RESEND_API_KEY / SUPPORT_EMAIL_FROM not set; no operator email");
    return;
  }
  const escape = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const who = email ?? `guest ${uid.slice(0, 8)}`;
  const facts = [
    context.premium === undefined ? null : context.premium ? "Pro" : "Free",
    context.appVersion ? `v${context.appVersion}${context.build ? ` (${context.build})` : ""}` : null,
    context.platform ? `${context.platform} ${context.osVersion ?? ""}`.trim() : null,
    context.locale ?? null,
    (() => {
      const since = earliest(context.firstRecordAt, context.accountCreatedAt, context.installedAt);
      const a = age(since);
      return a ? `in Lumi ${a}` : null;
    })(),
    context.premiumSince && context.premiumActive ? `Pro for ${age(context.premiumSince)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const link = `${SITE_URL}/admin/support?uid=${encodeURIComponent(uid)}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5">
<p style="color:#666;margin:0 0 8px">${escape(who)}${facts ? ` · ${escape(facts)}` : ""}</p>
<p style="white-space:pre-wrap;margin:0 0 12px">${escape(text || "(screenshot)")}</p>
${imageUrl ? `<p><a href="${imageUrl}">Screenshot</a></p>` : ""}
${actionLogUrl ? `<p><a href="${actionLogUrl}">Action log (14 days)</a></p>` : ""}
<p><a href="${link}">Reply in /admin/support</a></p></div>`;
  const plain = `${who}${facts ? ` · ${facts}` : ""}\n\n${text || "(screenshot)"}\n\n${imageUrl ?? ""}\nReply: ${link}`;

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: `Lumi support: ${who} — ${(text || "screenshot").slice(0, 60)}`,
      html,
      text: plain,
      ...(email ? { reply_to: email } : {}),
      tags: [{ name: "kind", value: "support" }],
    }),
  });
  if (!response.ok) console.warn("[support] resend", response.status, (await response.text()).slice(0, 300));
}

// ── Operator → user ────────────────────────────────────────────────────────

const PUSH_TITLE: Record<string, string> = {
  en: "Lumi support",
  ru: "Поддержка Lumi",
  uk: "Підтримка Lumi",
  de: "Lumi Support",
  es: "Soporte de Lumi",
  it: "Supporto Lumi",
  ja: "Lumiサポート",
  ka: "Lumi-ს მხარდაჭერა",
  pl: "Wsparcie Lumi",
  ro: "Suport Lumi",
  vi: "Hỗ trợ Lumi",
};

export async function postAgentReply(uid: string, rawText: unknown): Promise<{ id: string; push: { sent: number; failed: number } }> {
  const text = typeof rawText === "string" ? rawText.trim() : "";
  if (!text) throw new HttpError(400, "empty_message");
  if (text.length > MAX_TEXT) throw new HttpError(400, "text_too_long");
  if (!(await inboxRef(uid).get()).exists) throw new HttpError(404, "thread_not_found");

  const db = adminDb();
  const messageRef = messagesRef(uid).doc();
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  batch.set(messageRef, { from: "agent", text, createdAt: now });
  batch.set(
    threadRef(uid),
    { lastMessageAt: now, lastFrom: "agent", unreadByUser: FieldValue.increment(1) },
    { merge: true },
  );
  batch.set(
    inboxRef(uid),
    { lastMessageAt: now, lastText: text.slice(0, 200), lastFrom: "agent", unreadByAgent: 0 },
    { merge: true },
  );
  await batch.commit();

  // One push per distinct token: a device that was a guest and then signed in
  // can sit under two uids, but here we only look at this uid's tokens.
  const tokens = await db.collection("users").doc(uid).collection("pushTokens").get();
  const seen = new Set<string>();
  const pushes: OutgoingPush[] = [];
  for (const doc of tokens.docs) {
    const { token, locale } = doc.data() as { token?: unknown; locale?: unknown };
    if (!isExpoToken(token) || seen.has(token)) continue;
    seen.add(token);
    const lang = typeof locale === "string" ? locale.slice(0, 2) : "en";
    pushes.push({
      message: {
        to: token,
        title: PUSH_TITLE[lang] ?? PUSH_TITLE.en,
        body: text.length > 180 ? `${text.slice(0, 177)}…` : text,
        data: { type: "support" },
        sound: "default",
      },
      tokenRef: doc.ref,
    });
  }
  const result = pushes.length ? await sendExpoPushes(pushes) : { sent: 0, failed: 0 };
  return { id: messageRef.id, push: { sent: result.sent, failed: result.failed } };
}

export async function setThreadStatus(uid: string, status: unknown): Promise<{ status: string }> {
  if (status !== "open" && status !== "closed") throw new HttpError(400, "invalid_status");
  await inboxRef(uid).set({ status, ...(status === "closed" ? { unreadByAgent: 0 } : {}) }, { merge: true });
  return { status };
}

// ── Admin reads ────────────────────────────────────────────────────────────

export async function listThreads() {
  const snap = await adminDb().collection("supportInbox").orderBy("lastMessageAt", "desc").limit(200).get();
  const threads = snap.docs.map((doc) => {
    const d = doc.data();
    return {
      uid: doc.id,
      status: (d.status as string) ?? "open",
      lastText: (d.lastText as string) ?? "",
      lastFrom: (d.lastFrom as string) ?? "user",
      lastMessageAt: iso(d.lastMessageAt),
      unreadByAgent: (d.unreadByAgent as number) ?? 0,
      email: (d.email as string | null) ?? null,
      context: (d.context as SupportContext) ?? {},
    };
  });
  // Open threads first, newest first inside each group.
  threads.sort((a, b) => (a.status === b.status ? 0 : a.status === "open" ? -1 : 1));
  return { threads };
}

export async function getThread(uid: string) {
  const [inbox, messages] = await Promise.all([
    inboxRef(uid).get(),
    messagesRef(uid).orderBy("createdAt", "asc").limitToLast(300).get(),
  ]);
  if (!inbox.exists) throw new HttpError(404, "thread_not_found");
  await inboxRef(uid).set({ unreadByAgent: 0 }, { merge: true });
  const d = inbox.data()!;
  return {
    thread: {
      uid,
      status: d.status ?? "open",
      email: d.email ?? null,
      context: d.context ?? {},
      createdAt: iso(d.createdAt),
      actionLogUrl: (d.actionLogUrl as string | undefined) ?? null,
      actionLogAt: iso(d.actionLogAt),
    },
    messages: messages.docs.map((doc) => {
      const m = doc.data();
      return { id: doc.id, from: m.from, text: m.text ?? "", imageUrl: m.imageUrl ?? null, createdAt: iso(m.createdAt) };
    }),
  };
}

// ── Account deletion ───────────────────────────────────────────────────────

/** Best effort: removes the thread, the inbox row and the screenshots of a uid. */
export async function deleteSupportData(uid: string): Promise<void> {
  try {
    await adminDb().recursiveDelete(threadRef(uid));
    await inboxRef(uid).delete();
    await adminBucket().deleteFiles({ prefix: `support/${uid}/` });
  } catch (error) {
    console.warn("[support] cleanup failed", uid, error);
  }
}
