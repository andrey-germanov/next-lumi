"use client";
// Home rules: how many notices the app shows on Home at once, and one priority
// ladder for admin banners and the app's own banners. Saved to
// contentConfig/home and sent to the app with the feed.
import { useEffect, useMemo, useState } from "react";
import type { HomeRules } from "@/lib/server/content/model";
import { api, Field, inputClass, KIND_INFO, Section, titleOf, type ListedItem } from "./shared";

const NATIVE: { key: keyof HomeRules["nativePriority"]; label: string; hint: string }[] = [
  { key: "update", label: "App update", hint: "A new version is in the store" },
  { key: "yearRecap", label: "Year recap", hint: "December and January" },
  { key: "aiScanLimit", label: "AI scan limit", hint: "Free plan, 2 scans or less left" },
  { key: "support", label: "Support chat", hint: "Reminder that the chat exists" },
];

// Kinds that take a notice slot. Compact cards live in the carousel; alerts are always shown.
const SLOT_KINDS = new Set(["hero", "offer", "steps", "poll"]);

type Row = { id: string; label: string; kind: string; priority: number; native?: keyof HomeRules["nativePriority"]; item?: ListedItem };

export function HomeRulesPanel({ adminKey, items, onOpen, onClose }: {
  adminKey: string;
  items: ListedItem[] | null;
  onOpen: (item: ListedItem) => void;
  onClose: () => void;
}) {
  const [rules, setRules] = useState<HomeRules | null>(null);
  const [defaults, setDefaults] = useState<HomeRules | null>(null);
  const [saved, setSaved] = useState("");
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!adminKey) return;
    api<{ rules: HomeRules; defaults: HomeRules }>(adminKey, "/api/content/admin/rules")
      .then((r) => {
        setRules(r.rules);
        setDefaults(r.defaults);
        setSaved(JSON.stringify(r.rules));
      })
      .catch((e) => setStatus({ tone: "error", text: `Could not load: ${String(e.message ?? e)}` }));
  }, [adminKey]);

  const ladder = useMemo<Row[]>(() => {
    if (!rules) return [];
    const rows: Row[] = NATIVE.map((n) => ({ id: `native:${n.key}`, label: n.label, kind: "App banner", priority: rules.nativePriority[n.key], native: n.key }));
    for (const i of items ?? []) {
      if (i.status !== "published" || !SLOT_KINDS.has(i.kind)) continue;
      rows.push({ id: i.id, label: titleOf(i), kind: KIND_INFO[i.kind].label, priority: i.priority, item: i });
    }
    return rows.sort((a, b) => b.priority - a.priority);
  }, [rules, items]);

  if (!rules) {
    return (
      <Section title="Home rules" aside={<button type="button" className="text-[13px] font-semibold" onClick={onClose}>Close</button>}>
        <p className="text-[13px] text-[#6E6E73]">{status?.text ?? (adminKey ? "Loading…" : "Enter the admin key.")}</p>
      </Section>
    );
  }

  const dirty = JSON.stringify(rules) !== saved;
  const set = (patch: Partial<HomeRules>) => setRules({ ...rules, ...patch });
  const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const r = await api<{ rules: HomeRules }>(adminKey, "/api/content/admin/rules", { method: "POST", body: { rules } });
      setRules(r.rules);
      setSaved(JSON.stringify(r.rules));
      setStatus({ tone: "ok", text: "Saved. Phones get it with the next feed (up to 30 min)." });
    } catch (e) {
      const err = e as Error & { problems?: string[] };
      setStatus({ tone: "error", text: err.problems?.join("; ") ?? err.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="Home rules" aside={<button type="button" className="text-[13px] font-semibold" onClick={onClose}>Close</button>}>
      <p className="text-[13px] leading-5 text-[#6E6E73]">
        Home shows only a few notices at once. Problems always show: Wallet errors and banners of the kind <b>Alert</b>.
        The other notices share the slots below, highest priority first. Compact news cards live in the carousel and do not take a slot.
      </p>

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Field label="Notices at once" hint={`Default ${defaults?.maxNotices}`}>
          <input className={inputClass} inputMode="numeric" value={rules.maxNotices} onChange={(e) => set({ maxNotices: num(e.target.value) })} />
        </Field>
        <Field label="During setup" hint="Checklist or first-record card on Home">
          <input className={inputClass} inputMode="numeric" value={rules.maxNoticesOnboarding} onChange={(e) => set({ maxNoticesOnboarding: num(e.target.value) })} />
        </Field>
        <Field label="Carousel cards" hint="The rest rotate between launches">
          <input className={inputClass} inputMode="numeric" value={rules.carouselMax} onChange={(e) => set({ carouselMax: num(e.target.value) })} />
        </Field>
        <Field label="Quiet hours" hint="After a close, the slot stays empty">
          <input className={inputClass} inputMode="decimal" value={rules.quietHours} onChange={(e) => set({ quietHours: num(e.target.value) })} />
        </Field>
        <Field label="Article / tip days" hint="Set as the end date when you publish without one">
          <input className={inputClass} inputMode="numeric" value={rules.readingDays} onChange={(e) => set({ readingDays: num(e.target.value) })} />
        </Field>
      </div>

      <p className="label mt-6" style={{ marginBottom: 8 }}>Priority ladder · 0–1000</p>
      <div className="flex flex-col gap-1.5">
        {ladder.map((r, idx) => {
          const inSlots = idx < rules.maxNotices;
          return (
            <div key={r.id} className={`flex min-h-12 items-center gap-3 rounded-2xl px-3.5 py-2 ${r.native ? "bg-[#F7F7F8]" : "border border-[var(--color-border)] bg-white"}`}>
              <span className="w-6 text-right font-mono text-[11px] text-[#8A8A90]">{idx + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6E73]">{r.kind}</span>
                {r.item ? (
                  <button type="button" className="line-clamp-1 text-left text-[14px] font-medium underline-offset-2 hover:underline" onClick={() => onOpen(r.item!)}>{r.label}</button>
                ) : (
                  <span className="line-clamp-1 text-[14px] font-medium">{r.label} <span className="font-normal text-[#8A8A90]">· {NATIVE.find((n) => n.key === r.native)?.hint}</span></span>
                )}
              </span>
              {inSlots && <span className="shrink-0 rounded-full bg-[#E9F7EE] px-2 py-0.5 font-mono text-[10px] text-[#1F7A3A]">fits</span>}
              {r.native ? (
                <span className="w-[88px] shrink-0">
                  <input
                    aria-label={`${r.label} priority`}
                    className={`${inputClass} text-right`}
                    inputMode="numeric"
                    value={r.priority}
                    onChange={(e) => set({ nativePriority: { ...rules.nativePriority, [r.native!]: num(e.target.value) } })}
                  />
                </span>
              ) : (
                <span className="w-[88px] shrink-0 pr-3 text-right font-mono text-[14px] [font-variant-numeric:tabular-nums]">{r.priority}</span>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[12px] text-[#8A8A90]">
        “Fits” = would show if all of these were on Home at the same time. Change an admin banner&apos;s priority in its own editor. New banners start at 50.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <button type="button" disabled={!dirty || busy} onClick={save} className="min-h-11 rounded-full bg-[#141414] px-5 text-[14px] font-semibold text-white disabled:opacity-40">
          {busy ? "Saving…" : "Save rules"}
        </button>
        {defaults && (
          <button type="button" onClick={() => setRules(defaults)} className="min-h-11 rounded-full border border-[var(--color-border)] px-4 text-[14px] font-semibold">
            Reset to defaults
          </button>
        )}
        {status && <span className={`text-[13px] ${status.tone === "ok" ? "text-[#1F7A3A]" : "text-[#C0362C]"}`}>{status.text}</span>}
      </div>
    </Section>
  );
}
