"use client";

// /admin/support — read and answer the in-app support chat.
// Talks to /api/support/admin with the same admin key as /admin/messaging.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

const KEY_STORAGE = "lumi-messaging-admin-key"; // shared with /admin/messaging
const POLL_MS = 15000;

interface Context {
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

interface ThreadRow {
  uid: string;
  status: string;
  lastText: string;
  lastFrom: string;
  lastMessageAt: string | null;
  unreadByAgent: number;
  email: string | null;
  context: Context;
}

interface Message {
  id: string;
  from: "user" | "agent";
  text: string;
  imageUrl: string | null;
  createdAt: string | null;
}

interface ThreadDetail {
  thread: {
    uid: string;
    status: string;
    email: string | null;
    context: Context;
    createdAt: string | null;
    actionLogUrl: string | null;
    actionLogAt: string | null;
  };
  messages: Message[];
}

const inputClass =
  "w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3 py-2.5 text-[15px] outline-none focus:border-[var(--color-primary)]";

const when = (value: string | null) =>
  value ? new Date(value).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" }) : "";

const days = (iso?: string) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86_400_000)) : null);
const day = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "");

/** "In Lumi 34 d (since …)" and the Pro line, from the app's context. */
function tenure(ctx: Context): string[] {
  const out: string[] = [];
  const since = [ctx.firstRecordAt, ctx.accountCreatedAt, ctx.installedAt]
    .filter((d): d is string => !!d)
    .sort()[0];
  if (since) out.push(`In Lumi ${days(since)} d (since ${day(since)})`);
  if (ctx.premiumSince) {
    const state = ctx.premiumActive
      ? ctx.premiumLifetime
        ? "lifetime"
        : ctx.premiumTrial
          ? "trial"
          : ctx.premiumWillRenew === false
            ? "cancelled, still active"
            : "renews"
      : "expired";
    out.push(
      `Pro ${ctx.premiumActive ? `for ${days(ctx.premiumSince)} d` : ""} since ${day(ctx.premiumSince)} · ${state}` +
        `${ctx.premiumExpiresAt ? ` · until ${day(ctx.premiumExpiresAt)}` : ""}${ctx.premiumProduct ? ` · ${ctx.premiumProduct}` : ""}`,
    );
  } else {
    out.push("Never Pro");
  }
  return out;
}

const who = (row: { email: string | null; uid: string }) => row.email ?? `guest ${row.uid.slice(0, 8)}`;

export default function SupportAdmin() {
  const router = useRouter();
  const params = useSearchParams();
  const selected = params.get("uid");
  const [adminKey, setAdminKey] = useState("");
  const [threads, setThreads] = useState<ThreadRow[]>([]);
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setAdminKey(sessionStorage.getItem(KEY_STORAGE) ?? "");
    } catch {}
  }, []);

  const call = useCallback(
    async (method: "GET" | "POST", query = "", payload?: unknown) => {
      const response = await fetch(`/api/support/admin${query}`, {
        method,
        headers: { Authorization: `Bearer ${adminKey}`, "Content-Type": "application/json" },
        body: payload ? JSON.stringify(payload) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(data.error ?? response.status));
      return data;
    },
    [adminKey],
  );

  const loadThreads = useCallback(async () => {
    if (!adminKey) return;
    try {
      setThreads((await call("GET")).threads ?? []);
      setError(null);
    } catch (e) {
      setError(`List: ${(e as Error).message}`);
    }
  }, [adminKey, call]);

  const loadDetail = useCallback(async () => {
    if (!adminKey || !selected) return setDetail(null);
    try {
      setDetail(await call("GET", `?uid=${encodeURIComponent(selected)}`));
      setError(null);
    } catch (e) {
      setError(`Thread: ${(e as Error).message}`);
    }
  }, [adminKey, call, selected]);

  useEffect(() => {
    loadThreads();
    loadDetail();
    const timer = setInterval(() => {
      loadThreads();
      loadDetail();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [loadThreads, loadDetail]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [detail?.messages.length]);

  const saveKey = (value: string) => {
    setAdminKey(value);
    try {
      sessionStorage.setItem(KEY_STORAGE, value);
    } catch {}
  };

  const send = async () => {
    if (!selected || !reply.trim()) return;
    setBusy(true);
    try {
      const result = await call("POST", "", { uid: selected, text: reply });
      setReply("");
      setError(result.push?.sent ? null : "Sent, but no push went out (no device token). The user sees it when they open the chat.");
      await Promise.all([loadDetail(), loadThreads()]);
    } catch (e) {
      setError(`Reply: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const toggleStatus = async () => {
    if (!detail) return;
    const status = detail.thread.status === "open" ? "closed" : "open";
    try {
      await call("POST", "", { uid: detail.thread.uid, status });
      await Promise.all([loadDetail(), loadThreads()]);
    } catch (e) {
      setError(`Status: ${(e as Error).message}`);
    }
  };

  const ctx = detail?.thread.context ?? {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">Support</h1>
        <input
          type="password"
          className={`${inputClass} max-w-xs`}
          placeholder="Admin key"
          value={adminKey}
          onChange={(e) => saveKey(e.target.value)}
        />
      </div>

      {error && <p className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-500">{error}</p>}

      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        <ul className="max-h-[75vh] overflow-y-auto rounded-2xl border border-[var(--color-border)]">
          {threads.length === 0 && <li className="p-4 text-sm opacity-60">No threads yet.</li>}
          {threads.map((row) => (
            <li key={row.uid}>
              <button
                onClick={() => router.replace(`/admin/support?uid=${encodeURIComponent(row.uid)}`)}
                className={`block w-full border-b border-[var(--color-border)] px-4 py-3 text-left ${
                  row.uid === selected ? "bg-[var(--color-bg-elevated)]" : ""
                } ${row.status === "closed" ? "opacity-50" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-semibold">
                    {row.unreadByAgent > 0 && <span className="mr-1.5 inline-block h-2 w-2 rounded-full bg-[var(--color-primary)]" />}
                    {who(row)}
                  </span>
                  <span className="shrink-0 text-xs opacity-60">{when(row.lastMessageAt)}</span>
                </div>
                <p className="mt-0.5 truncate text-sm opacity-70">
                  {row.lastFrom === "agent" ? "You: " : ""}
                  {row.lastText}
                </p>
                <p className="mt-0.5 text-xs opacity-50">
                  {[row.context.premium ? "Pro" : "Free", row.context.platform, row.context.locale].filter(Boolean).join(" · ")}
                </p>
              </button>
            </li>
          ))}
        </ul>

        <section className="flex max-h-[75vh] min-h-[400px] flex-col rounded-2xl border border-[var(--color-border)]">
          {!detail ? (
            <p className="m-auto text-sm opacity-60">Pick a thread.</p>
          ) : (
            <>
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
                <div className="text-sm">
                  <p className="font-semibold">{who(detail.thread)}</p>
                  <p className="opacity-70">
                    {[
                      ctx.premium === undefined ? null : ctx.premium ? "Pro" : "Free",
                      ctx.appVersion && `v${ctx.appVersion}${ctx.build ? ` (${ctx.build})` : ""}`,
                      ctx.platform && `${ctx.platform} ${ctx.osVersion ?? ""}`,
                      ctx.locale,
                      ctx.records !== undefined && `${ctx.records} records`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {tenure(ctx).map((line) => (
                    <p key={line} className="opacity-70">
                      {line}
                    </p>
                  ))}
                  {detail.thread.actionLogUrl && (
                    <p>
                      <a
                        href={detail.thread.actionLogUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[var(--color-primary)] underline"
                      >
                        Action log, 14 days
                      </a>
                      <span className="opacity-50"> · sent {when(detail.thread.actionLogAt)}</span>
                    </p>
                  )}
                  <p className="font-mono text-xs opacity-50">
                    uid {detail.thread.uid}
                    {ctx.adaptyProfileId ? ` · adapty ${ctx.adaptyProfileId}` : ""}
                  </p>
                </div>
                <button
                  onClick={toggleStatus}
                  className="rounded-xl border border-[var(--color-border)] px-3 py-1.5 text-sm"
                >
                  {detail.thread.status === "open" ? "Close" : "Reopen"}
                </button>
              </header>

              <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
                {detail.messages.map((m) => (
                  <div key={m.id} className={`flex ${m.from === "agent" ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[75%] rounded-2xl px-3 py-2 text-[15px] ${
                        m.from === "agent" ? "bg-[var(--color-primary)] text-white" : "bg-[var(--color-bg-elevated)]"
                      }`}
                    >
                      {m.imageUrl && (
                        <a href={m.imageUrl} target="_blank" rel="noreferrer">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={m.imageUrl} alt="screenshot" className="mb-1 max-h-72 rounded-lg" />
                        </a>
                      )}
                      {m.text && <p className="whitespace-pre-wrap">{m.text}</p>}
                      <p className="mt-1 text-right text-[11px] opacity-60">{when(m.createdAt)}</p>
                    </div>
                  </div>
                ))}
                <div ref={bottomRef} />
              </div>

              <footer className="flex gap-2 border-t border-[var(--color-border)] p-3">
                <textarea
                  className={`${inputClass} min-h-[44px] resize-y`}
                  rows={2}
                  placeholder="Reply…  (⌘↵ to send)"
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
                  }}
                />
                <button
                  onClick={send}
                  disabled={busy || !reply.trim()}
                  className="rounded-xl bg-[var(--color-primary)] px-4 text-sm font-semibold text-white disabled:opacity-40"
                >
                  Send
                </button>
              </footer>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
