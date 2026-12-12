"use client";

// Phone preview of one content item, drawn in the app's Theme K (light).
// It follows the app's components closely, so the editor sees the real layout:
// widths, paddings and type sizes match src/components/content/* in the app.
import type { Copy, Draft } from "./shared";
import { autoFocus } from "./Uploader";

const INK = "#141414";
const MUTED = "#6E6E73";
const EDGE = "0 0 0 1px rgba(0,0,0,.05)";

export const TONE: Record<string, { bg: string; fg: string; soft: string }> = {
  neutral: { bg: "#FFFFFF", fg: INK, soft: "#EEEEF0" },
  green: { bg: "#EAF3EE", fg: "#1F8A52", soft: "#E4F1E9" },
  gold: { bg: "#FBEFD9", fg: "#8A5F12", soft: "#F6E6C8" },
  red: { bg: "#FBEDEC", fg: "#B02E27", soft: "#F6D5D2" },
  blue: { bg: "#EAF0FB", fg: "#2C5BB8", soft: "#DCE6F8" },
};

const ICON_PATHS: Record<string, string> = {
  sparkles: "M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z",
  bell: "M6 16V11a6 6 0 1112 0v5l1.5 2h-15z M10 20a2 2 0 004 0",
  card: "M3 6.5A1.5 1.5 0 014.5 5h15A1.5 1.5 0 0121 6.5v11a1.5 1.5 0 01-1.5 1.5h-15A1.5 1.5 0 013 17.5z M3 10h18 M7 15h4",
  wallet: "M4 7.5A2.5 2.5 0 016.5 5H18v3 M4 7.5V17a2 2 0 002 2h13a1 1 0 001-1V9a1 1 0 00-1-1H6.5A2.5 2.5 0 014 7.5z M16 13.5h.01",
  chart: "M4 20V10 M10 20V4 M16 20v-7 M22 20H2",
  family: "M8 11a3 3 0 100-6 3 3 0 000 6z M17 11a2.5 2.5 0 100-5 2.5 2.5 0 000 5z M2.5 20c.8-3.5 3-5.5 5.5-5.5s4.7 2 5.5 5.5 M14 15.5c.9-.7 1.9-1 3-1 2.2 0 3.8 1.8 4.5 5",
  gift: "M4 11h16v9H4z M3 7h18v4H3z M12 7v13 M12 7c-1.5-3-5-3-5-1s3 1 5 1c2 0 5 1 5-1s-3.5-2-5 1",
  megaphone: "M4 10v4a1 1 0 001 1h2l7 4V5L7 9H5a1 1 0 00-1 1z M17 9a4 4 0 010 6",
  lightbulb: "M9 18h6 M10 21h4 M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z",
  shield: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z M9 12l2 2 4-4",
  warning: "M12 3l10 18H2z M12 10v5 M12 18h.01",
  android: "M7 10h10v7a1 1 0 01-1 1H8a1 1 0 01-1-1z M7 10a5 5 0 0110 0 M5 11v5 M19 11v5 M10 18v3 M14 18v3",
  telegram: "M21 4L3 11l6 2 2 6 3-4 5 4z M9 13l9-7",
  globe: "M12 21a9 9 0 100-18 9 9 0 000 18z M3 12h18 M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z",
};

export function Icon({ name, size = 18, color = "currentColor" }: { name?: string; size?: number; color?: string }) {
  const d = ICON_PATHS[name ?? "sparkles"] ?? ICON_PATHS.sparkles;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const Close = ({ color = "#8A8A90" }: { color?: string }) => (
  <span className="flex h-7 w-7 shrink-0 items-center justify-center" style={{ color }}>
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  </span>
);

const ph = (value: string | undefined, fallback: string) => (value?.trim() ? value : fallback);

function Media({ item, height }: { item: Draft; height: number }) {
  const m = item.media;
  if (!m) return <div style={{ height, background: TONE[item.tone]?.bg ?? "#EEE" }} className="flex items-center justify-center text-[12px] text-[#8A8A90]">No picture yet</div>;
  const src = m.type === "video" ? m.posterUrl : m.url;
  return (
    <div className="relative overflow-hidden" style={{ height, background: "#EDEDEF" }}>
      {src ? <img src={src} alt="" className="h-full w-full object-cover" style={{ objectPosition: `50% ${Math.round(autoFocus(m) * 100)}%` }} /> : null}
      {m.type === "video" && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-black/45 backdrop-blur">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </span>
        </span>
      )}
    </div>
  );
}

function daysLeft(until?: string): number | null {
  if (!until) return null;
  // Local end of day, same as the app.
  const ms = Date.parse(until.slice(0, 10) + "T23:59:59") - Date.now();
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0;
}

export function BannerPreview({ item, copy }: { item: Draft; copy: Copy }) {
  const tone = TONE[item.tone] ?? TONE.neutral;
  const btn = "rounded-full px-[18px] py-[10px] text-[14px] font-semibold";
  switch (item.kind) {
    case "compact":
      return (
        <div className="flex items-center gap-2.5 rounded-2xl bg-white p-2.5" style={{ boxShadow: EDGE }}>
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px]" style={{ background: tone.soft, color: tone.fg === INK ? "#3A3A3E" : tone.fg }}>
            <Icon name={item.icon} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-[14px] font-semibold">{ph(copy.title, "Title")}</span>
            {copy.subtitle && <span className="line-clamp-2 text-[12px] text-[#6E6E73]">{copy.subtitle}</span>}
          </span>
          {item.behavior.dismissible && <Close />}
        </div>
      );
    case "hero":
      return (
        <div className="relative overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: EDGE }}>
          <Media item={item} height={150} />
          {item.behavior.dismissible && (
            <span className="absolute right-2 top-2 rounded-full bg-white/85">
              <Close />
            </span>
          )}
          <div className="flex flex-col gap-1.5 px-4 pb-4 pt-3.5">
            {copy.eyebrow && <span className="font-mono text-[10px] uppercase tracking-[0.06em]" style={{ color: tone.fg }}>{copy.eyebrow}</span>}
            <span className="text-[17px] font-semibold leading-snug">{ph(copy.title, "Title")}</span>
            {copy.subtitle && <span className="text-[13px] leading-snug text-[#6E6E73]">{copy.subtitle}</span>}
            {copy.cta && <span className={`${btn} mt-2 self-start bg-[#141414] text-white`}>{copy.cta}</span>}
          </div>
        </div>
      );
    case "offer": {
      const left = item.behavior.countdown ? daysLeft(item.schedule.until) : null;
      return (
        <div className="relative flex flex-col gap-2.5 rounded-[20px] p-4" style={{ background: "linear-gradient(180deg,#FBEFD9,#F6E6C8)" }}>
          {item.behavior.dismissible && <span className="absolute right-2 top-2"><Close color="#8A6A30" /></span>}
          <span className="self-start rounded-md bg-[#C8902E] px-[7px] py-[3px] font-mono text-[10px] font-bold text-white">PRO</span>
          <span className="pr-6 text-[26px] font-extrabold leading-tight tracking-[-0.5px] [font-variant-numeric:tabular-nums]">{ph(copy.title, "−20% for the first year")}</span>
          {(copy.subtitle || copy.code) && (
            <span className="text-[13px] text-[#5E4A24]">{[copy.code && `Code ${copy.code}`, copy.subtitle].filter(Boolean).join(" · ")}</span>
          )}
          <span className="mt-1 flex items-center gap-3">
            {copy.cta && <span className={`${btn} bg-[#141414] text-white`}>{copy.cta}</span>}
            {left !== null && <span className="font-mono text-[11px] uppercase text-[#5E4A24]">{left} days left</span>}
          </span>
        </div>
      );
    }
    case "steps": {
      const steps = copy.steps ?? [];
      const first = steps[0];
      return (
        <div className="flex flex-col gap-3 rounded-[20px] bg-white p-4" style={{ boxShadow: EDGE }}>
          <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6E73]">
            <span>Step 1 of {Math.max(steps.length, 1)}</span>
            <span className="normal-case tracking-normal">{ph(copy.title, "")}</span>
          </span>
          <span className="flex gap-1">
            {(steps.length ? steps : [{}]).map((_, i) => (
              <span key={i} className="h-1 flex-1 rounded-full" style={{ background: i === 0 ? INK : "#E4E4E7" }} />
            ))}
          </span>
          <span className="text-[16px] font-semibold leading-snug">{ph(first?.title, "Step title")}</span>
          {first?.body && <span className="text-[13px] leading-snug text-[#6E6E73]">{first.body}</span>}
          <span className="flex gap-2">
            <span className={`${btn} bg-[#141414] text-white`}>{ph(first?.cta ?? copy.cta, "Next")}</span>
            <span className={`${btn} bg-[#F2F2F3]`}>{ph(copy.secondaryCta, "Later")}</span>
          </span>
        </div>
      );
    }
    case "poll":
      return (
        <div className="relative flex flex-col gap-3 rounded-[20px] bg-white p-4" style={{ boxShadow: EDGE }}>
          {item.behavior.dismissible && <span className="absolute right-2 top-2"><Close /></span>}
          <span className="pr-7 text-[16px] font-semibold leading-snug">{ph(copy.title, "Question")}</span>
          <span className="flex flex-col gap-1.5">
            {(copy.options ?? []).map((o) => (
              <span key={o.id} className="rounded-xl border border-[#E4E4E7] px-3 py-2.5 text-[14px]">{ph(o.label, "Option")}</span>
            ))}
          </span>
          {copy.subtitle && <span className="text-[12px] text-[#6E6E73]">{copy.subtitle}</span>}
        </div>
      );
    case "alert":
      return (
        <div className="flex gap-3 rounded-[20px] px-4 py-3.5" style={{ background: tone.bg }}>
          <span className="flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-[10px]" style={{ background: tone.soft, color: tone.fg }}>
            <Icon name={item.icon ?? "warning"} />
          </span>
          <span className="flex flex-1 flex-col gap-1">
            <span className="text-[15px] font-semibold leading-snug">{ph(copy.title, "Title")}</span>
            {copy.subtitle && <span className="text-[13px] leading-snug" style={{ color: tone.fg }}>{copy.subtitle}</span>}
            <span className="mt-1.5 flex gap-4 text-[14px] font-semibold">
              {copy.cta && <span style={{ color: tone.fg }}>{copy.cta}</span>}
              <span>{ph(copy.secondaryCta, "Done")}</span>
            </span>
          </span>
        </div>
      );
    default:
      return <ReadingCard item={item} copy={copy} />;
  }
}

export function ReadingCard({ item, copy }: { item: Draft; copy: Copy }) {
  const tone = TONE[item.tone] ?? TONE.neutral;
  if (item.kind === "tip" && !item.media) {
    return (
      <div className="flex h-[176px] w-[240px] flex-col justify-between rounded-[20px] p-4" style={{ background: tone.bg === "#FFFFFF" ? "#FFFFFF" : tone.bg, boxShadow: EDGE }}>
        <span className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.06em]" style={{ color: tone.fg === INK ? MUTED : tone.fg }}>
          <Icon name={item.icon ?? "lightbulb"} size={14} /> {ph(copy.eyebrow, "Tip")}
        </span>
        <span className="line-clamp-4 text-[16px] font-semibold leading-snug">{ph(copy.title, "Tip title")}</span>
        <span className="text-[12px] text-[#6E6E73]">♡ 0</span>
      </div>
    );
  }
  return (
    <div className="flex w-[240px] flex-col overflow-hidden rounded-[20px] bg-white" style={{ boxShadow: EDGE }}>
      <Media item={item} height={120} />
      <div className="flex flex-col gap-1 p-3.5">
        <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#6E6E73]">
          {ph(copy.eyebrow, item.kind === "tip" ? "Tip" : "Article")}
          {item.readMinutes ? ` · ${item.readMinutes} min` : ""}
        </span>
        <span className="line-clamp-2 text-[15px] font-semibold leading-snug">{ph(copy.title, "Title")}</span>
      </div>
    </div>
  );
}

function Paragraphs({ text }: { text?: string }) {
  if (!text?.trim()) return <p className="text-[16px] leading-[1.55] text-[#8A8A90]">Body text</p>;
  return (
    <>
      {text.split(/\n\s*\n/).map((p, i) => (
        <p key={i} className="whitespace-pre-line text-[16px] leading-[1.55] text-[#2A2A2E]">
          {p.split(/(\*\*[^*]+\*\*)/).map((part, j) =>
            part.startsWith("**") && part.endsWith("**") ? <b key={j} className="font-semibold text-[#141414]">{part.slice(2, -2)}</b> : part,
          )}
        </p>
      ))}
    </>
  );
}

export function ReadingScreen({ item, copy }: { item: Draft; copy: Copy }) {
  return (
    <div className="flex flex-col">
      {item.media && <Media item={item} height={item.media.width && item.media.height ? Math.min(340, Math.round((375 * item.media.height) / item.media.width)) : 220} />}
      <div className="flex flex-col gap-3 px-5 pb-6 pt-5">
        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#6E6E73]">
          {ph(copy.eyebrow, item.kind === "tip" ? "Tip" : "Article")}
          {item.readMinutes ? ` · ${item.readMinutes} min` : ""}
        </span>
        <h2 className="text-[26px] font-bold leading-tight tracking-[-0.4px]">{ph(copy.title, "Title")}</h2>
        {copy.subtitle && <p className="text-[17px] leading-snug text-[#55555A]">{copy.subtitle}</p>}
        <Paragraphs text={copy.body} />
        <div className="mt-2 flex items-center gap-2">
          {item.behavior.likes !== false && <span className="rounded-full border border-[#E4E4E7] px-4 py-2.5 text-[14px] font-semibold">♡ Like</span>}
          {item.behavior.shareable && <span className="rounded-full bg-[#141414] px-4 py-2.5 text-[14px] font-semibold text-white">Share</span>}
        </div>
      </div>
    </div>
  );
}

/** Same layout as the app's ShareTipScreen: dark screen, 4:5 card, Share button. */
export function ShareCardPreview({ item, copy }: { item: Draft; copy: Copy }) {
  const bg = item.shareBackground ?? (item.media?.type === "image" ? item.media.url : item.media?.posterUrl);
  const text = ph(copy.title, "Tip title");
  // App sizes 30 / 25 / 21 on a 353pt card; this card is 315px wide.
  const size = Math.round((text.length < 70 ? 30 : text.length < 140 ? 25 : 21) * 0.9);
  return (
    <div className="flex h-[700px] flex-col bg-[#141414] px-5 pb-5 pt-10">
      <div className="flex justify-end">
        <span className="flex h-11 w-11 items-center justify-center text-[#F2F2F2]" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </span>
      </div>
      <div className="flex flex-1 items-center justify-center">
        <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[22px] bg-[#2A2A28]">
          {bg ? <img src={bg} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,#3B3A36,#1E1E1C)" }} />}
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg,rgba(0,0,0,.38) 0%,rgba(0,0,0,0) 22%,rgba(0,0,0,.05) 40%,rgba(0,0,0,.62) 100%)" }} />
          <div className="absolute inset-0 flex flex-col justify-between p-6 text-white">
            <span className="text-[10px] font-medium uppercase tracking-[0.18em] opacity-80">{ph(copy.eyebrow, "Tip")}</span>
            <div className="flex flex-col gap-4">
              <span style={{ fontFamily: "'Iowan Old Style', 'New York', Georgia, serif", fontSize: size, lineHeight: 1.22 }}>{text}</span>
              <span className="flex items-center gap-2.5 text-[12px] font-semibold tracking-[0.12em] opacity-90">
                <span className="h-px w-6 bg-white/70" />Lumi
              </span>
            </div>
          </div>
        </div>
      </div>
      <span className="flex min-h-[50px] items-center justify-center gap-2 rounded-full bg-[#F2F2F2] text-[15px] font-semibold text-[#141414]">Share</span>
    </div>
  );
}

/** The phone: banner kinds on a Home stub; reading kinds as card + screen. */
export function PhonePreview({ item, locale, view }: { item: Draft; locale: string; view: "home" | "screen" | "share" }) {
  const copy = (item.copy as Record<string, Copy | undefined>)[locale] ?? (item.copy.en as Copy | undefined) ?? { title: "" };
  const reading = item.kind === "article" || item.kind === "tip";
  return (
    <div className="mx-auto w-[375px] max-w-full overflow-hidden rounded-[44px] border-[10px] border-[#141414] bg-[#F2F2F3] text-[#141414]" style={{ fontFamily: "-apple-system, 'SF Pro Text', Inter, system-ui, sans-serif" }}>
      <div className="h-[700px] overflow-y-auto">
        {view === "share" ? (
          <ShareCardPreview item={item} copy={copy} />
        ) : view === "screen" ? (
          <div className="bg-white pt-10"><ReadingScreen item={item} copy={copy} /></div>
        ) : (
          <div className="flex flex-col gap-3.5 px-4 pb-6 pt-12">
            <div className="flex flex-col items-center gap-1 py-1">
              <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#7A7A80]">Balance</span>
              <span className="text-[38px] font-bold tracking-[-1px] [font-variant-numeric:tabular-nums]">€2 480</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {["Income", "Expenses"].map((t) => (
                <div key={t} className="rounded-2xl bg-white px-3.5 py-3" style={{ boxShadow: EDGE }}>
                  <div className="text-[12px] text-[#7A7A80]">{t}</div>
                  <div className="text-[17px] font-semibold">€—</div>
                </div>
              ))}
            </div>
            {reading ? (
              <div className="flex flex-col gap-2.5">
                <span className="text-[17px] font-semibold">Tips and articles</span>
                <div className="flex gap-2.5 overflow-hidden"><ReadingCard item={item} copy={copy} /><div className="w-[60px] shrink-0 rounded-[20px] bg-white" style={{ boxShadow: EDGE }} /></div>
              </div>
            ) : (
              <BannerPreview item={item} copy={copy} />
            )}
            <div className="h-28 rounded-[20px] bg-white" style={{ boxShadow: EDGE }} />
          </div>
        )}
      </div>
    </div>
  );
}
