"use client";

// /admin/content — banners, articles and tips shown in the app.
// Everything about an item is set here: copy in 11 languages, media, audience,
// schedule, behaviour. Metrics come from the app's events (/api/content/events).
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CONTENT_ICONS,
  CONTENT_KINDS,
  CONTENT_LOCALES,
  SETUP_FLAGS,
  TONES,
  type ContentKind,
} from "@/lib/server/content/model";
import { Metrics } from "./Metrics";
import { HomeRulesPanel } from "./HomeRules";
import { MediaUploader } from "./Uploader";
import { Icon, PhonePreview, TONE } from "./Preview";
import {
  api,
  Chip,
  emptyStatsView,
  Field,
  inputClass,
  KEY_STORAGE,
  KIND_INFO,
  LOCALE_NAMES,
  newDraft,
  numberOrUndefined,
  pct,
  Section,
  titleOf,
  Toggle,
  type Copy,
  type Draft,
  type ListedItem,
  type Locale,
} from "./shared";

const APP_LINKS = ["", "premium", "paywall", "settings", "app-icon", "budgets", "savings", "forecast", "analytics", "transactions", "categories", "groups", "quick-add", "scan", "voice-input", "potential"];
const SETUP_LABELS: Record<(typeof SETUP_FLAGS)[number], string> = {
  notifications: "Push notifications allowed",
  applePay: "Apple Pay / Android payments automation",
  bankNotifications: "Bank notifications (iOS 27)",
  bankImport: "Bank statement imported",
  firstExpense: "Has an expense",
};
type Tab = "content" | "audience" | "behavior" | "metrics";
type Status = { tone: "ok" | "error"; text: string; problems?: string[] } | null;

const statusDot: Record<string, string> = { published: "#34C759", draft: "#C7C7CC", archived: "#8E8E93" };

export default function ContentAdmin() {
  const [adminKey, setAdminKey] = useState("");
  const [items, setItems] = useState<ListedItem[] | null>(null);
  const [filter, setFilter] = useState<"all" | "banners" | "reading" | "archived">("all");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [locale, setLocale] = useState<Locale>("en");
  const [tab, setTab] = useState<Tab>("content");
  const [view, setView] = useState<"home" | "screen" | "share">("home");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);
  const [picker, setPicker] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    try {
      setAdminKey(sessionStorage.getItem(KEY_STORAGE) ?? "");
    } catch {}
  }, []);

  const load = useCallback(async () => {
    if (!adminKey) return;
    try {
      setItems((await api<{ items: ListedItem[] }>(adminKey, "/api/content/admin")).items);
    } catch (e) {
      setItems([]);
      setStatus({ tone: "error", text: `Load failed: ${(e as Error).message}` });
    }
  }, [adminKey]);
  useEffect(() => {
    load();
  }, [load]);

  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const listed = useMemo(() => {
    const all = items ?? [];
    return all.filter((i) =>
      filter === "archived"
        ? i.status === "archived"
        : i.status !== "archived" &&
          (filter === "all" || (filter === "reading" ? i.kind === "article" || i.kind === "tip" : i.kind !== "article" && i.kind !== "tip")),
    );
  }, [items, filter]);

  const stats = useMemo(() => items?.find((i) => i.id === draft?.id)?.stats ?? emptyStatsView, [items, draft?.id]);

  const confirmLeave = () => !dirty || window.confirm("Discard unsaved changes?");

  const open = (item: ListedItem) => {
    if (!confirmLeave()) return;
    setRulesOpen(false);
    const { stats: _s, placement: _p, createdAt: _c, updatedAt: _u, publishedAt: _pa, ...rest } = item;
    setDraft(structuredClone(rest) as Draft);
    setIsNew(false);
    setDirty(false);
    setStatus(null);
    setLocale(item.copy.en ? "en" : (Object.keys(item.copy)[0] as Locale));
    setView("home");
    setTab("content");
  };

  const create = (kind: ContentKind) => {
    setPicker(false);
    setDraft(newDraft(kind));
    setIsNew(true);
    setDirty(false);
    setStatus(null);
    setLocale("en");
    setView("home");
    setTab("content");
  };

  const update = (fn: (d: Draft) => void) => {
    setDraft((d) => {
      if (!d) return d;
      const next = structuredClone(d);
      fn(next);
      return next;
    });
    setDirty(true);
  };
  const copy: Copy = (draft?.copy[locale] as Copy | undefined) ?? { title: "" };
  const setCopy = (fn: (c: Copy) => void) =>
    update((d) => {
      const c = (d.copy[locale] as Copy | undefined) ?? { title: "" };
      fn(c);
      (d.copy as Record<string, Copy>)[locale] = c;
    });

  const save = async (nextStatus?: Draft["status"]) => {
    if (!draft) return;
    setBusy(true);
    setStatus(null);
    try {
      const item = { ...draft, status: nextStatus ?? draft.status };
      // Empty languages (no title) are dropped rather than rejected.
      item.copy = Object.fromEntries(Object.entries(item.copy).filter(([, c]) => c?.title?.trim())) as Draft["copy"];
      const saved = await api<{ item: Draft }>(adminKey, "/api/content/admin", { method: "POST", body: { item, create: isNew } });
      // The server may fill in the end date of an article or tip (Home rules → reading days).
      setDraft({ ...item, schedule: saved.item?.schedule ?? item.schedule });
      setIsNew(false);
      setDirty(false);
      setStatus({ tone: "ok", text: item.status === "published" ? "Published. The app picks it up within 30 minutes (or on the next Home refresh after a restart)." : item.status === "archived" ? "Archived. Hidden in the app; numbers are kept." : "Saved as draft." });
      load();
    } catch (e) {
      const err = e as Error & { problems?: string[] };
      setStatus({ tone: "error", text: err.message === "id_taken" ? "This id is taken." : "Not saved.", problems: err.problems });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!draft || isNew) return;
    if (!window.confirm(`Delete “${titleOf(draft)}” and all its numbers? Archive keeps the numbers.`)) return;
    setBusy(true);
    try {
      await api(adminKey, `/api/content/admin?id=${encodeURIComponent(draft.id)}`, { method: "DELETE" });
      setDraft(null);
      setDirty(false);
      load();
    } catch (e) {
      setStatus({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const reading = draft?.kind === "article" || draft?.kind === "tip";

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="label" style={{ marginBottom: 8 }}>Lumi content</p>
          <h1 className="text-3xl font-bold tracking-tight">Banners, articles and tips</h1>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="password"
            aria-label="Admin key"
            className={`${inputClass} w-[260px]`}
            value={adminKey}
            onChange={(e) => {
              setAdminKey(e.target.value);
              try {
                sessionStorage.setItem(KEY_STORAGE, e.target.value);
              } catch {}
            }}
            placeholder="Admin key"
            autoComplete="off"
          />
          <a href="/admin/messaging" className="min-h-11 whitespace-nowrap rounded-full border border-[var(--color-border)] px-4 py-2.5 text-[14px] font-semibold">
            Push &amp; email →
          </a>
        </div>
      </header>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)_395px]">
        {/* ── List ── */}
        <aside className="flex flex-col gap-3 xl:sticky xl:top-6">
          <button type="button" onClick={() => confirmLeave() && (setRulesOpen(false), setPicker(true))} className="min-h-11 rounded-full bg-[#141414] px-4 text-[14px] font-semibold text-white">
            + New item
          </button>
          <button type="button" onClick={() => { setPicker(false); setRulesOpen(true); }} className="min-h-11 rounded-full border border-[var(--color-border)] px-4 text-[14px] font-semibold">
            Home rules · priorities
          </button>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "banners", "reading", "archived"] as const).map((f) => (
              <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "All" : f === "banners" ? "Banners" : f === "reading" ? "Articles & tips" : "Archive"}
              </Chip>
            ))}
          </div>
          <div className="flex max-h-[70vh] flex-col gap-1.5 overflow-y-auto pr-1">
            {items === null ? (
              [0, 1, 2, 3].map((i) => <div key={i} className="h-[68px] animate-pulse rounded-2xl bg-[#F2F2F3]" />)
            ) : listed.length === 0 ? (
              <p className="rounded-2xl bg-[#F7F7F8] p-4 text-[13px] text-[#6E6E73]">{adminKey ? "Nothing here yet." : "Enter the admin key to load items."}</p>
            ) : (
              listed.map((i) => (
                <button
                  key={i.id}
                  type="button"
                  onClick={() => open(i)}
                  className={`flex min-h-[68px] shrink-0 flex-col gap-1 rounded-2xl border px-3.5 py-2.5 text-left transition ${draft?.id === i.id && !isNew ? "border-[#141414] bg-white" : "border-transparent bg-[#F7F7F8] hover:bg-[#F0F0F2]"}`}
                >
                  <span className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: statusDot[i.status] }} title={i.status} />
                    <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6E73]">{KIND_INFO[i.kind].label}</span>
                    <span className="ml-auto font-mono text-[10px] text-[#8A8A90]">{Object.keys(i.copy).length} lang</span>
                  </span>
                  <span className="line-clamp-1 text-[14px] font-medium">{titleOf(i)}</span>
                  <span className="font-mono text-[11px] text-[#6E6E73] [font-variant-numeric:tabular-nums]">
                    {i.stats.viewers} saw · {i.kind === "poll" ? `${pct(Object.values(i.stats.votes ?? {}).reduce((a, b) => a + b, 0), i.stats.viewers)} voted` : `${pct(i.stats.tappers, i.stats.viewers)} tap`}{i.kind === "article" || i.kind === "tip" ? ` · ♥ ${i.stats.likes}` : ""}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>

        {/* ── Editor ── */}
        <main className="flex min-w-0 flex-col gap-4">
          {rulesOpen && (
            <HomeRulesPanel
              adminKey={adminKey}
              items={items}
              onClose={() => setRulesOpen(false)}
              onOpen={(i) => {
                setRulesOpen(false);
                open(i);
              }}
            />
          )}
          {picker && (
            <Section title="What do you want to make?" aside={<button type="button" className="text-[13px] font-semibold" onClick={() => setPicker(false)}>Cancel</button>}>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CONTENT_KINDS.map((k) => (
                  <button key={k} type="button" onClick={() => create(k)} className="flex min-h-[72px] flex-col gap-1 rounded-2xl border border-[var(--color-border)] p-3.5 text-left transition hover:border-[#141414]">
                    <span className="flex items-center gap-2 text-[15px] font-semibold">
                      {KIND_INFO[k].label}
                      <span className="font-mono text-[10px] font-normal uppercase text-[#8A8A90]">{KIND_INFO[k].group}</span>
                    </span>
                    <span className="text-[13px] leading-snug text-[#6E6E73]">{KIND_INFO[k].hint}</span>
                  </button>
                ))}
              </div>
            </Section>
          )}

          {!draft && !picker && (
            <div className="flex min-h-[320px] flex-col items-center justify-center gap-2 rounded-3xl border border-dashed border-[#D4D4D8] p-8 text-center">
              <span className="text-[17px] font-semibold">Choose an item or make a new one</span>
              <span className="max-w-[380px] text-[14px] text-[#6E6E73]">Banners show on Home. Articles and tips show in the “Tips and articles” row and open full screen.</span>
            </div>
          )}

          {draft && !picker && !rulesOpen && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#F2F2F3] px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.06em]">{KIND_INFO[draft.kind].label}</span>
                <span className="flex items-center gap-1.5 text-[13px] text-[#6E6E73]">
                  <span className="h-2 w-2 rounded-full" style={{ background: statusDot[draft.status] }} /> {draft.status}
                  {dirty && <span className="text-[#C9780A]">· unsaved</span>}
                </span>
                <div className="ml-auto flex gap-1 rounded-full bg-[#F2F2F3] p-1" role="tablist">
                  {(["content", "audience", "behavior", "metrics"] as const).map((t) => (
                    <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`min-h-9 rounded-full px-3.5 text-[13px] font-semibold transition ${tab === t ? "bg-white shadow-sm" : "text-[#6E6E73]"}`} disabled={t === "metrics" && isNew}>
                      {t === "content" ? "Content" : t === "audience" ? "Audience" : t === "behavior" ? "Schedule & rules" : "Metrics"}
                    </button>
                  ))}
                </div>
              </div>

              {tab === "content" && (
                <>
                  <Section title="Identity">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <Field label="Id" hint={isNew ? "Never reuse: a closed banner with this id never comes back." : "Fixed after the first save."}>
                        <input className={inputClass} value={draft.id} disabled={!isNew} onChange={(e) => update((d) => void (d.id = e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "_")))} placeholder="bank_notifications_2026_12" />
                      </Field>
                      <Field label="Note for the team" hint="Not shown in the app.">
                        <input className={inputClass} value={draft.note ?? ""} onChange={(e) => update((d) => void (d.note = e.target.value || undefined))} />
                      </Field>
                    </div>
                  </Section>

                  <Section
                    title="Text"
                    aside={
                      <button type="button" className="text-[12px] font-semibold text-[#6E6E73] hover:text-[#141414]" onClick={() => setCopy((c) => Object.assign(c, structuredClone(draft.copy.en ?? { title: "" })))} disabled={locale === "en" || !draft.copy.en}>
                        Copy from English
                      </button>
                    }
                  >
                    <div className="flex flex-wrap gap-1.5">
                      {CONTENT_LOCALES.map((l) => {
                        const filled = !!(draft.copy as Record<string, Copy | undefined>)[l]?.title?.trim();
                        return (
                          <Chip key={l} active={locale === l} onClick={() => setLocale(l)} title={LOCALE_NAMES[l]}>
                            {l}
                            {filled ? " ✓" : ""}
                          </Chip>
                        );
                      })}
                    </div>
                    <p className="text-[12px] text-[#6E6E73]">A user sees their app language; without it, English. A language with no title is not saved.</p>

                    {draft.kind !== "compact" && draft.kind !== "poll" && (
                      <Field label="Small label above the title" hint="Optional. For example: New · iOS 27">
                        <input className={inputClass} value={copy.eyebrow ?? ""} maxLength={40} onChange={(e) => setCopy((c) => void (c.eyebrow = e.target.value || undefined))} />
                      </Field>
                    )}
                    <Field label={draft.kind === "poll" ? "Question" : draft.kind === "steps" ? "Name of the flow (small, top right)" : "Title"}>
                      <input className={inputClass} value={copy.title} maxLength={120} onChange={(e) => setCopy((c) => void (c.title = e.target.value))} />
                    </Field>
                    {draft.kind !== "steps" && (
                      <Field label={draft.kind === "poll" ? "Note under the options" : "Subtitle"} hint={draft.kind === "compact" ? "One line on the banner. Up to 2 lines show." : undefined}>
                        <input className={inputClass} value={copy.subtitle ?? ""} maxLength={200} onChange={(e) => setCopy((c) => void (c.subtitle = e.target.value || undefined))} />
                      </Field>
                    )}
                    {draft.kind === "offer" && (
                      <Field label="Promo code" hint="Shown on the banner; the button copies it and opens the code sheet.">
                        <input className={inputClass} value={copy.code ?? ""} maxLength={30} onChange={(e) => setCopy((c) => void (c.code = e.target.value.toUpperCase() || undefined))} />
                      </Field>
                    )}
                    {(reading || draft.kind === "compact" || draft.kind === "hero" || draft.kind === "alert") && (
                      <Field label={reading ? "Body" : "Details (opens in a sheet on tap)"} hint="Blank line = new paragraph. **bold** for bold.">
                        <textarea className={inputClass} rows={reading ? 10 : 4} value={copy.body ?? ""} maxLength={8000} onChange={(e) => setCopy((c) => void (c.body = e.target.value || undefined))} />
                      </Field>
                    )}
                    {draft.kind !== "poll" && draft.kind !== "steps" && !reading && (
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Field label="Button">
                          <input className={inputClass} value={copy.cta ?? ""} maxLength={30} onChange={(e) => setCopy((c) => void (c.cta = e.target.value || undefined))} />
                        </Field>
                        {draft.kind === "alert" && (
                          <Field label="Close button" hint="Default: Done">
                            <input className={inputClass} value={copy.secondaryCta ?? ""} maxLength={30} onChange={(e) => setCopy((c) => void (c.secondaryCta = e.target.value || undefined))} />
                          </Field>
                        )}
                      </div>
                    )}

                    {draft.kind === "poll" && (
                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] font-semibold">Options</span>
                        {(copy.options ?? []).map((o, i) => (
                          <div key={i} className="flex gap-2">
                            <input className={`${inputClass} w-[90px] font-mono`} aria-label="Option id" value={o.id} onChange={(e) => update((d) => { for (const c of Object.values(d.copy)) if (c?.options?.[i]) c.options[i].id = e.target.value.replace(/[^\w-]/g, ""); })} />
                            <input className={inputClass} aria-label="Option text" value={o.label} maxLength={60} onChange={(e) => setCopy((c) => void (c.options![i].label = e.target.value))} />
                            <button type="button" aria-label="Remove option" className="min-h-11 rounded-xl border border-[var(--color-border)] px-3" onClick={() => update((d) => { for (const c of Object.values(d.copy)) c?.options?.splice(i, 1); })}>✕</button>
                          </div>
                        ))}
                        {(copy.options?.length ?? 0) < 6 && (
                          <button type="button" className="self-start text-[13px] font-semibold" onClick={() => update((d) => { const id = "abcdef"[copy.options?.length ?? 0]; for (const c of Object.values(d.copy)) if (c) c.options = [...(c.options ?? []), { id, label: "" }]; })}>
                            + Add option
                          </button>
                        )}
                        <Field label="Thanks text after a vote">
                          <input className={inputClass} value={copy.thanks ?? ""} maxLength={120} onChange={(e) => setCopy((c) => void (c.thanks = e.target.value || undefined))} />
                        </Field>
                        <p className="text-[12px] text-[#6E6E73]">Option ids are the same in every language; the metrics group votes by id.</p>
                      </div>
                    )}

                    {draft.kind === "steps" && (
                      <div className="flex flex-col gap-3">
                        {(copy.steps ?? []).map((s, i) => (
                          <div key={i} className="flex flex-col gap-2 rounded-2xl bg-[#F7F7F8] p-3">
                            <span className="flex items-center justify-between font-mono text-[11px] uppercase text-[#6E6E73]">
                              Step {i + 1}
                              <button type="button" className="text-[12px] normal-case" onClick={() => update((d) => { for (const c of Object.values(d.copy)) c?.steps?.splice(i, 1); d.stepActions?.splice(i, 1); })}>Remove</button>
                            </span>
                            <input className={inputClass} placeholder="Step title" value={s.title} maxLength={80} onChange={(e) => setCopy((c) => void (c.steps![i].title = e.target.value))} />
                            <input className={inputClass} placeholder="One line about it" value={s.body ?? ""} maxLength={240} onChange={(e) => setCopy((c) => void (c.steps![i].body = e.target.value || undefined))} />
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                              <input className={inputClass} placeholder="Button (default: Next)" value={s.cta ?? ""} maxLength={30} onChange={(e) => setCopy((c) => void (c.steps![i].cta = e.target.value || undefined))} />
                              <select className={inputClass} aria-label="Button opens" value={draft.stepActions?.[i]?.type === "app" ? (draft.stepActions[i] as { value: string }).value.replace("lumi://", "") : ""} onChange={(e) => update((d) => { d.stepActions = d.stepActions ?? []; d.stepActions[i] = e.target.value ? { type: "app", value: `lumi://${e.target.value}` } : null; })}>
                                {APP_LINKS.map((l) => <option key={l} value={l}>{l ? `Opens ${l}` : "Just goes to the next step"}</option>)}
                              </select>
                            </div>
                          </div>
                        ))}
                        {(copy.steps?.length ?? 0) < 6 && (
                          <button type="button" className="self-start text-[13px] font-semibold" onClick={() => update((d) => { for (const c of Object.values(d.copy)) if (c) c.steps = [...(c.steps ?? []), { title: "" }]; })}>
                            + Add step
                          </button>
                        )}
                        <Field label="“Later” button" hint="Default: Later">
                          <input className={inputClass} value={copy.secondaryCta ?? ""} maxLength={30} onChange={(e) => setCopy((c) => void (c.secondaryCta = e.target.value || undefined))} />
                        </Field>
                      </div>
                    )}
                  </Section>

                  <Section title="Look">
                    {(draft.kind === "compact" || draft.kind === "alert" || draft.kind === "tip") && (
                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] font-semibold">Icon</span>
                        <div className="flex flex-wrap gap-1.5">
                          {CONTENT_ICONS.map((ic) => (
                            <button key={ic} type="button" aria-label={ic} aria-pressed={draft.icon === ic} title={ic} onClick={() => update((d) => void (d.icon = ic))} className={`flex h-10 w-10 items-center justify-center rounded-xl border transition ${draft.icon === ic ? "border-[#141414] bg-[#141414] text-white" : "border-[var(--color-border)] hover:border-[#141414]/40"}`}>
                              <Icon name={ic} />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {draft.kind !== "offer" && (
                      <div className="flex flex-col gap-2">
                        <span className="text-[13px] font-semibold">Colour</span>
                        <div className="flex flex-wrap gap-1.5">
                          {TONES.map((t) => (
                            <button key={t} type="button" aria-pressed={draft.tone === t} onClick={() => update((d) => void (d.tone = t))} className={`flex min-h-9 items-center gap-2 rounded-full border px-3 text-[13px] ${draft.tone === t ? "border-[#141414]" : "border-[var(--color-border)]"}`}>
                              <span className="h-4 w-4 rounded-full border border-black/10" style={{ background: TONE[t].soft }} />
                              {t}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {(draft.kind === "hero" || reading) && (
                      <MediaUploader adminKey={adminKey} itemId={draft.id} label={draft.kind === "hero" ? "Picture or video (16:9 works best)" : "Cover picture or video (optional for tips)"} value={draft.media} onChange={(m) => update((d) => void (d.media = m))} />
                    )}
                    {draft.kind === "tip" && (
                      <MediaUploader adminKey={adminKey} itemId={draft.id} label="Share screen background (calm photo, portrait)" accept="image/*" crop={false} value={draft.shareBackground ? { type: "image", url: draft.shareBackground } : undefined} onChange={(m) => update((d) => void (d.shareBackground = m?.url))} />
                    )}
                    {reading && (
                      <Field label="Reading time, minutes" hint={`Leave empty to count it: ~${Math.max(1, Math.round(((copy.body ?? "").split(/\s+/).filter(Boolean).length || 1) / 180))} min for this text.`}>
                        <input className={`${inputClass} w-[120px]`} inputMode="numeric" value={draft.readMinutes ?? ""} onChange={(e) => update((d) => void (d.readMinutes = numberOrUndefined(e.target.value)))} />
                      </Field>
                    )}
                  </Section>

                  {!reading && draft.kind !== "poll" && (
                    <Section title="Button opens">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                        <select
                          className={inputClass}
                          aria-label="Action type"
                          value={draft.action?.type ?? ""}
                          onChange={(e) => update((d) => void (d.action = e.target.value === "app" ? { type: "app", value: "lumi://premium" } : e.target.value === "url" ? { type: "url", value: "https://" } : e.target.value === "open" ? { type: "open" } : undefined))}
                        >
                          <option value="">Nothing</option>
                          <option value="open">Details sheet</option>
                          <option value="app">Screen in the app</option>
                          <option value="url">Web page</option>
                        </select>
                        {draft.action?.type === "app" && (
                          <select className={inputClass} aria-label="Screen" value={draft.action.value.replace("lumi://", "")} onChange={(e) => update((d) => void (d.action = { type: "app", value: `lumi://${e.target.value}` }))}>
                            {APP_LINKS.filter(Boolean).map((l) => <option key={l} value={l}>{l}</option>)}
                          </select>
                        )}
                        {draft.action?.type === "url" && (
                          <input className={inputClass} aria-label="URL" value={draft.action.value} onChange={(e) => update((d) => void (d.action = { type: "url", value: e.target.value }))} />
                        )}
                      </div>
                    </Section>
                  )}
                </>
              )}

              {tab === "audience" && <AudienceEditor draft={draft} update={update} />}
              {tab === "behavior" && <BehaviorEditor draft={draft} update={update} />}
              {tab === "metrics" && (
                <Section title="Metrics">
                  <Metrics adminKey={adminKey} item={draft} stats={stats} />
                </Section>
              )}

              {/* Save bar */}
              <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--color-border)] bg-white/95 p-3 shadow-[0_8px_30px_rgba(0,0,0,.08)] backdrop-blur">
                <button type="button" disabled={busy} onClick={() => save("published")} className="min-h-11 rounded-full bg-[#141414] px-5 text-[14px] font-semibold text-white disabled:opacity-50">
                  {busy ? "Saving…" : draft.status === "published" ? "Save and update" : "Publish"}
                </button>
                <button type="button" disabled={busy} onClick={() => save(draft.status === "published" ? "published" : "draft")} className="min-h-11 rounded-full border border-[var(--color-border)] px-5 text-[14px] font-semibold disabled:opacity-50" hidden={draft.status === "published"}>
                  Save draft
                </button>
                {draft.status === "published" && (
                  <button type="button" disabled={busy} onClick={() => save("draft")} className="min-h-11 rounded-full border border-[var(--color-border)] px-5 text-[14px] font-semibold">
                    Unpublish
                  </button>
                )}
                {!isNew && draft.status !== "archived" && (
                  <button type="button" disabled={busy} onClick={() => save("archived")} className="min-h-11 rounded-full px-4 text-[14px] font-semibold text-[#6E6E73]">
                    Archive
                  </button>
                )}
                {!isNew && (
                  <button type="button" disabled={busy} onClick={remove} className="ml-auto min-h-11 rounded-full px-4 text-[14px] font-semibold text-[var(--color-danger)]">
                    Delete
                  </button>
                )}
                {status && (
                  <div className={`w-full text-[13px] font-medium ${status.tone === "ok" ? "text-[var(--color-success)]" : "text-[var(--color-danger)]"}`} role="status">
                    {status.text}
                    {status.problems && (
                      <ul className="mt-1 list-disc pl-5 font-normal">
                        {status.problems.map((p) => <li key={p}>{p}</li>)}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </main>

        {/* ── Preview ── */}
        <aside className="flex flex-col gap-3 xl:sticky xl:top-6">
          {draft && !picker ? (
            <>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#6E6E73]">Preview · {locale}</span>
                {reading && (
                  <div className="flex gap-1 rounded-full bg-[#F2F2F3] p-1">
                    {(["home", "screen", ...(draft.kind === "tip" && draft.behavior.shareable ? ["share"] : [])] as const).map((v) => (
                      <button key={v} type="button" onClick={() => setView(v as typeof view)} className={`min-h-8 rounded-full px-3 text-[12px] font-semibold ${view === v ? "bg-white shadow-sm" : "text-[#6E6E73]"}`}>
                        {v === "home" ? "Card" : v === "screen" ? "Screen" : "Share"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <PhonePreview item={draft} locale={locale} view={reading ? view : "home"} />
            </>
          ) : (
            <div className="hidden h-[720px] rounded-[44px] border-[10px] border-[#ECECEE] xl:block" />
          )}
        </aside>
      </div>
    </div>
  );
}

function AudienceEditor({ draft, update }: { draft: Draft; update: (fn: (d: Draft) => void) => void }) {
  const a = draft.audience;
  const toggleIn = <T extends string>(list: T[] | undefined, v: T): T[] | undefined => {
    const next = list?.includes(v) ? list.filter((x) => x !== v) : [...(list ?? []), v];
    return next.length ? next : undefined;
  };
  const rangeField = (key: "installedDays" | "activeDays", side: "min" | "max", value: string) =>
    update((d) => {
      const r = { ...(d.audience[key] ?? {}), [side]: numberOrUndefined(value) };
      d.audience[key] = r.min === undefined && r.max === undefined ? undefined : r;
    });
  const summary = [
    a.platforms?.join(" + "),
    a.plans?.join(" + "),
    a.locales?.length ? `${a.locales.length} languages` : null,
    a.minVersion && `app ≥ ${a.minVersion}`,
    a.maxVersion && `app ≤ ${a.maxVersion}`,
    a.minOS && `OS ≥ ${a.minOS}`,
    a.installedDays && `installed ${a.installedDays.min ?? 0}–${a.installedDays.max ?? "∞"} d`,
    a.activeDays && `active ${a.activeDays.min ?? 0}–${a.activeDays.max ?? 30} of 30 d`,
    a.account,
    ...Object.entries(a.when ?? {}).map(([k, v]) => `${v ? "" : "no "}${k}`),
  ].filter(Boolean);

  return (
    <>
      <div className="rounded-2xl bg-[#F7F7F8] px-4 py-3 text-[13px]">
        <span className="font-semibold">Who sees it: </span>
        {summary.length ? summary.join(" · ") : "everyone"}
        <span className="mt-1 block text-[12px] text-[#6E6E73]">All rules must match. No rule = no limit. The app checks the rules itself, so they work without a server call.</span>
      </div>
      <Section title="Device">
        <div className="flex flex-wrap gap-1.5">
          {(["ios", "android"] as const).map((p) => (
            <Chip key={p} active={!!a.platforms?.includes(p)} onClick={() => update((d) => void (d.audience.platforms = toggleIn(d.audience.platforms, p)))}>
              {p === "ios" ? "iOS" : "Android"}
            </Chip>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="App version from" hint="Old builds don’t know new kinds: set this for new kinds.">
            <input className={inputClass} placeholder="3.02.11" value={a.minVersion ?? ""} onChange={(e) => update((d) => void (d.audience.minVersion = e.target.value.trim() || undefined))} />
          </Field>
          <Field label="App version up to">
            <input className={inputClass} value={a.maxVersion ?? ""} onChange={(e) => update((d) => void (d.audience.maxVersion = e.target.value.trim() || undefined))} />
          </Field>
          <Field label="OS version from" hint="iOS 27 → 27">
            <input className={inputClass} inputMode="decimal" value={a.minOS ?? ""} onChange={(e) => update((d) => void (d.audience.minOS = numberOrUndefined(e.target.value)))} />
          </Field>
        </div>
      </Section>
      <Section title="User">
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Plan</span>
          <div className="flex flex-wrap gap-1.5">
            {(["free", "premium", "family"] as const).map((p) => (
              <Chip key={p} active={!!a.plans?.includes(p)} onClick={() => update((d) => void (d.audience.plans = toggleIn(d.audience.plans, p)))}>
                {p === "free" ? "Free" : p === "premium" ? "Premium" : "Family"}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">App language</span>
          <div className="flex flex-wrap gap-1.5">
            {CONTENT_LOCALES.map((l) => (
              <Chip key={l} active={!!a.locales?.includes(l)} onClick={() => update((d) => void (d.audience.locales = toggleIn(d.audience.locales, l)))}>
                {l}
              </Chip>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Account</span>
          <div className="flex flex-wrap gap-1.5">
            {([undefined, "signedIn", "guest"] as const).map((v) => (
              <Chip key={v ?? "any"} active={a.account === v} onClick={() => update((d) => void (d.audience.account = v))}>
                {v === undefined ? "Any" : v === "signedIn" ? "Signed in" : "Guest"}
              </Chip>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Installed, days from">
            <input className={inputClass} inputMode="numeric" value={a.installedDays?.min ?? ""} onChange={(e) => rangeField("installedDays", "min", e.target.value)} />
          </Field>
          <Field label="to">
            <input className={inputClass} inputMode="numeric" value={a.installedDays?.max ?? ""} onChange={(e) => rangeField("installedDays", "max", e.target.value)} />
          </Field>
          <Field label="Active days (of 30), from" hint="Days with a record">
            <input className={inputClass} inputMode="numeric" value={a.activeDays?.min ?? ""} onChange={(e) => rangeField("activeDays", "min", e.target.value)} />
          </Field>
          <Field label="to">
            <input className={inputClass} inputMode="numeric" value={a.activeDays?.max ?? ""} onChange={(e) => rangeField("activeDays", "max", e.target.value)} />
          </Field>
        </div>
      </Section>
      <Section title="Setup in the app">
        {SETUP_FLAGS.map((f) => {
          const v = a.when?.[f];
          return (
            <div key={f} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px]">{SETUP_LABELS[f]}</span>
              <div className="flex gap-1">
                {([undefined, true, false] as const).map((opt) => (
                  <Chip key={String(opt)} active={v === opt} onClick={() => update((d) => { const w = { ...(d.audience.when ?? {}) }; if (opt === undefined) delete w[f]; else w[f] = opt; d.audience.when = Object.keys(w).length ? w : undefined; })}>
                    {opt === undefined ? "Any" : opt ? "Done" : "Not done"}
                  </Chip>
                ))}
              </div>
            </div>
          );
        })}
      </Section>
    </>
  );
}

function BehaviorEditor({ draft, update }: { draft: Draft; update: (fn: (d: Draft) => void) => void }) {
  const b = draft.behavior;
  const reading = draft.kind === "article" || draft.kind === "tip";
  return (
    <>
      <Section title="Schedule">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Show from" hint="Empty = right after publish">
            <input type="date" className={inputClass} value={draft.schedule.start ?? ""} onChange={(e) => update((d) => void (d.schedule.start = e.target.value || undefined))} />
          </Field>
          <Field label="Show until (incl.)" hint={reading ? "Empty = ends after the Home rules days (4 by default)" : "Empty = no end"}>
            <input type="date" className={inputClass} value={draft.schedule.until ?? ""} onChange={(e) => update((d) => void (d.schedule.until = e.target.value || undefined))} />
          </Field>
          <Field label="Priority" hint="0–1000, one scale with app banners (Home rules). Alert always shows.">
            <input className={inputClass} inputMode="numeric" value={draft.priority} onChange={(e) => update((d) => void (d.priority = numberOrUndefined(e.target.value) ?? 0))} />
          </Field>
        </div>
      </Section>
      <Section title="Rules">
        {!reading && (
          <Toggle checked={b.dismissible} onChange={(v) => update((d) => void (d.behavior.dismissible = v))} label="Can close with ✕" hint={draft.kind === "alert" ? "Alerts close only with their button." : "A closed item never comes back for this user."} />
        )}
        {draft.kind === "offer" && (
          <Toggle checked={!!b.countdown} onChange={(v) => update((d) => void (d.behavior.countdown = v || undefined))} label="Show “N days left”" hint="Counts to “Show until”." />
        )}
        {reading && (
          <>
            <Toggle checked={b.likes !== false} onChange={(v) => update((d) => void (d.behavior.likes = v))} label="Likes" />
            <Toggle checked={!!b.shareable} onChange={(v) => update((d) => void (d.behavior.shareable = v || undefined))} label="Share button" hint="Opens a share card with the tip on the background photo." />
          </>
        )}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {!reading && (
            <Field label="Show at most, times" hint="Per user; one view = one app session. Empty = no limit.">
              <input className={inputClass} inputMode="numeric" value={b.maxShows ?? ""} onChange={(e) => update((d) => void (d.behavior.maxShows = numberOrUndefined(e.target.value)))} />
            </Field>
          )}
          {draft.kind === "steps" && (
            <Field label="“Later” hides for, days">
              <input className={inputClass} inputMode="numeric" value={b.snoozeDays ?? ""} onChange={(e) => update((d) => void (d.behavior.snoozeDays = numberOrUndefined(e.target.value)))} />
            </Field>
          )}
        </div>
      </Section>
    </>
  );
}
