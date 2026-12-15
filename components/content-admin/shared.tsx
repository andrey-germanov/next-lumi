"use client";

// Shared bits of /admin/content: types, API calls, small form controls.
import type { ReactNode } from "react";
import type { ContentInput, ContentKind, ContentStats } from "@/lib/server/content/model";

export type Draft = ContentInput;
export type Locale = keyof Draft["copy"];
export type Copy = NonNullable<Draft["copy"][Locale]>;

export interface ListedItem extends Draft {
  placement: string;
  createdAt: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
  stats: ContentStats;
}

export const KEY_STORAGE = "lumi-messaging-admin-key";

export const KIND_INFO: Record<ContentKind, { label: string; hint: string; group: "Banner" | "Reading" }> = {
  compact: { label: "Compact", hint: "Short news in the Home carousel", group: "Banner" },
  hero: { label: "Hero card", hint: "Big card with a picture or video, top of Home", group: "Banner" },
  offer: { label: "Offer", hint: "Gold Premium offer with a code and an end date", group: "Banner" },
  steps: { label: "Steps", hint: "Leads the user through setup, step by step", group: "Banner" },
  poll: { label: "Poll", hint: "One question, answer in one tap", group: "Banner" },
  alert: { label: "Alert", hint: "A problem the user must fix; closes with “Done” only", group: "Banner" },
  article: { label: "Article", hint: "Short article with media, likes", group: "Reading" },
  tip: { label: "Tip", hint: "Short advice with likes and a Share card", group: "Reading" },
};

export const LOCALE_NAMES: Record<string, string> = {
  en: "English", ru: "Русский", uk: "Українська", de: "Deutsch", es: "Español", it: "Italiano",
  ja: "日本語", ka: "ქართული", pl: "Polski", ro: "Română", vi: "Tiếng Việt",
};

export const emptyStatsView = {
  impressions: 0, viewers: 0, tappers: 0, opens: 0, ctas: 0, dismisses: 0, snoozes: 0, dones: 0, likes: 0, shares: 0,
  shareOpens: 0, videoPlays: 0, videoCompletes: 0, votes: {}, steps: {},
} satisfies ContentStats;

export function newDraft(kind: ContentKind): Draft {
  const base: Draft = {
    id: "",
    kind,
    status: "draft",
    priority: kind === "alert" ? 100 : kind === "steps" ? 80 : kind === "offer" ? 60 : 50,
    // New users first see a clean Home: items show from the second day after install.
    // Alerts are urgent and reach everyone at once.
    audience: kind === "alert" ? {} : { installedDays: { min: 1 } },
    schedule: {},
    behavior: { dismissible: kind !== "alert", likes: true, ...(kind === "tip" ? { shareable: true } : {}), ...(kind === "steps" ? { snoozeDays: 3 } : {}) },
    tone: kind === "offer" ? "gold" : kind === "alert" ? "red" : kind === "hero" ? "green" : "neutral",
    icon: kind === "alert" ? "warning" : kind === "tip" ? "lightbulb" : kind === "compact" ? "megaphone" : undefined,
    copy: { en: { title: "" } },
  };
  if (kind === "poll") base.copy.en = { title: "", options: [{ id: "a", label: "" }, { id: "b", label: "" }] };
  if (kind === "steps") base.copy.en = { title: "", steps: [{ title: "" }] };
  if (kind === "article" || kind === "tip") base.action = { type: "open" };
  return base;
}

export async function api<T = unknown>(key: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const response = await fetch(path, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(String(data.error ?? response.status)) as Error & { problems?: string[] };
    err.problems = Array.isArray(data.problems) ? data.problems : undefined;
    throw err;
  }
  return data as T;
}

/** Readable title of an item for lists: ru → en → any. */
export function titleOf(item: Draft): string {
  return item.copy.ru?.title || item.copy.en?.title || Object.values(item.copy).find((c) => c?.title)?.title || item.id || "Untitled";
}

export const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 1000) / 10}%` : "—");

export const inputClass =
  "w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-bg-elevated)] px-3 py-2.5 text-[15px] outline-none transition focus:border-[#141414] focus:bg-white disabled:opacity-60";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[13px] font-semibold">{label}</span>
      {children}
      {hint && <span className="text-[12px] leading-snug text-[var(--color-text-muted)]">{hint}</span>}
    </label>
  );
}

export function Chip({ active, onClick, children, title }: { active: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      aria-pressed={active}
      className={`min-h-9 rounded-full border px-3 py-1.5 text-[13px] font-medium transition ${
        active ? "border-[#141414] bg-[#141414] text-white" : "border-[var(--color-border)] bg-white text-[#3A3A3E] hover:border-[#141414]/40"
      }`}
    >
      {children}
    </button>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-1">
      <span className="flex flex-col">
        <span className="text-[14px] font-medium">{label}</span>
        {hint && <span className="text-[12px] leading-snug text-[var(--color-text-muted)]">{hint}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-6 w-10 rounded-full bg-[#D8D8DC] transition peer-checked:bg-[#34C759] peer-focus-visible:ring-2 peer-focus-visible:ring-[#141414]/30" />
        <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
    </label>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-3xl border border-[var(--color-border)] bg-white p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[#6E6E73]">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const numberOrUndefined = (value: string): number | undefined => {
  if (value.trim() === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};
