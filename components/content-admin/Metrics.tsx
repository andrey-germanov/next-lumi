"use client";

// Metrics of one item: totals, 30-day chart, poll answers, step funnel.
import { useEffect, useState } from "react";
import type { ContentStats } from "@/lib/server/content/model";
import { api, pct, type Copy, type Draft } from "./shared";

type Day = { day: string } & Partial<ContentStats>;

function Kpi({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl bg-[#F7F7F8] px-4 py-3">
      <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#6E6E73]">{label}</span>
      <span className="text-[24px] font-bold tracking-[-0.5px] [font-variant-numeric:tabular-nums]">{value}</span>
      {sub && <span className="text-[12px] text-[#6E6E73]">{sub}</span>}
    </div>
  );
}

function DaysChart({ days }: { days: Day[] }) {
  if (!days.length) return <p className="text-[13px] text-[#6E6E73]">No data yet. Numbers appear after the first view in the app.</p>;
  const max = Math.max(1, ...days.map((d) => d.impressions ?? 0));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex h-[120px] items-end gap-[3px]" role="img" aria-label="Views and opens per day, last 30 days">
        {days.map((d) => {
          const v = d.impressions ?? 0;
          const o = (d.opens ?? 0) + (d.ctas ?? 0);
          return (
            <div key={d.day} className="group relative flex h-full flex-1 flex-col justify-end" title={`${d.day}: ${v} views, ${o} taps`}>
              <div className="flex w-full flex-col justify-end overflow-hidden rounded-t-[3px] bg-[#D8D8DC]" style={{ height: `${(v / max) * 100}%` }}>
                <div className="w-full bg-[#141414]" style={{ height: `${v ? Math.min(100, (o / v) * 100) : 0}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex justify-between font-mono text-[10px] text-[#8A8A90]">
        <span>{days[0].day}</span>
        <span className="flex gap-3">
          <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#D8D8DC]" />views</span>
          <span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-[#141414]" />taps</span>
        </span>
        <span>{days[days.length - 1].day}</span>
      </div>
    </div>
  );
}

export function Metrics({ adminKey, item, stats }: { adminKey: string; item: Draft; stats: ContentStats }) {
  const [days, setDays] = useState<Day[] | null>(null);
  useEffect(() => {
    if (!adminKey || !item.id) return;
    let off = false;
    api<{ days: Day[] }>(adminKey, `/api/content/admin/stats?id=${encodeURIComponent(item.id)}`)
      .then((r) => !off && setDays(r.days))
      .catch(() => !off && setDays([]));
    return () => {
      off = true;
    };
  }, [adminKey, item.id]);

  const taps = stats.opens + stats.ctas;
  const copy = (item.copy.ru ?? item.copy.en ?? Object.values(item.copy)[0]) as Copy | undefined;
  const votesTotal = Object.values(stats.votes ?? {}).reduce((a, b) => a + b, 0);
  const reading = item.kind === "article" || item.kind === "tip";

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Kpi label="Users saw" value={stats.viewers} sub={`${stats.impressions} views`} />
        {item.kind === "poll" ? (
          <Kpi label="Users voted" value={votesTotal} sub={`${pct(votesTotal, stats.viewers)} of those who saw`} />
        ) : (
          <Kpi label={reading ? "Users opened" : "Users tapped"} value={stats.tappers} sub={`${pct(stats.tappers, stats.viewers)} of those who saw · ${taps} taps`} />
        )}
        {reading ? <Kpi label="Likes" value={stats.likes} sub={`${pct(stats.likes, stats.tappers)} of readers`} /> : <Kpi label="Closed ✕" value={stats.dismisses} sub={pct(stats.dismisses, stats.viewers)} />}
        {item.kind === "tip" || item.behavior.shareable ? (
          <Kpi label="Shared" value={stats.shares} sub={`${stats.shareOpens} opened share`} />
        ) : item.kind === "steps" ? (
          <Kpi label="Later" value={stats.snoozes} sub={`${stats.dones} finished`} />
        ) : item.kind === "alert" ? (
          <Kpi label="Done" value={stats.dones} sub={pct(stats.dones, stats.viewers)} />
        ) : item.kind === "poll" ? null : (
          <Kpi label="Button" value={stats.ctas} sub={pct(stats.ctas, stats.viewers)} />
        )}
        {item.media?.type === "video" && (
          <>
            <Kpi label="Video plays" value={stats.videoPlays} />
            <Kpi label="Watched to end" value={stats.videoCompletes} sub={pct(stats.videoCompletes, stats.videoPlays)} />
          </>
        )}
      </div>

      {item.kind === "poll" && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Answers</span>
          {(copy?.options ?? []).map((o) => {
            const n = stats.votes?.[o.id] ?? 0;
            return (
              <div key={o.id} className="flex flex-col gap-1">
                <div className="flex justify-between text-[13px]">
                  <span>{o.label || o.id}</span>
                  <span className="font-mono [font-variant-numeric:tabular-nums]">{n} · {pct(n, votesTotal)}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[#ECECEE]">
                  <div className="h-full rounded-full bg-[#141414]" style={{ width: votesTotal ? `${(n / votesTotal) * 100}%` : 0 }} />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {item.kind === "steps" && (
        <div className="flex flex-col gap-2">
          <span className="text-[13px] font-semibold">Users per step</span>
          {(copy?.steps ?? []).map((s, i) => {
            const n = stats.steps?.[String(i + 1)] ?? 0;
            return (
              <div key={i} className="flex items-center gap-3 text-[13px]">
                <span className="w-5 font-mono text-[#6E6E73]">{i + 1}</span>
                <span className="flex-1 truncate">{s.title}</span>
                <span className="font-mono [font-variant-numeric:tabular-nums]">{n} · {pct(n, stats.viewers)}</span>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-semibold">Last 30 days</span>
        {days === null ? <div className="h-[120px] animate-pulse rounded-xl bg-[#F2F2F3]" /> : <DaysChart days={days} />}
      </div>
      <p className="text-[12px] leading-snug text-[#6E6E73]">
        A view counts once per app session. “Users saw” counts each user once (guests included). Likes and votes count once per user.
      </p>
    </div>
  );
}
