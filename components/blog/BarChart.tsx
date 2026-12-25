/**
 * Uses divs, not lists or paragraphs: `.prose` in globals.css styles those tags.
 *
 * Horizontal bar chart for MDX posts. All props are strings, because the MDX
 * renderer does not evaluate expressions:
 *   <BarChart title="…" unit="%" data="Cards:45|Cash:44" highlight="Cards" note="…" />
 * Bars grow when they scroll into view (CSS only). lib/markdown.ts turns the
 * same tag into a list for the Markdown version of the post.
 */
interface BarChartProps {
  title: string;
  data: string;
  unit?: string;
  /** Label of the bar to draw in the brand color; the others are gray. */
  highlight?: string;
  note?: string;
}

export function parseBars(data: string): { label: string; value: number; text: string }[] {
  return data.split("|").map((part) => {
    const i = part.lastIndexOf(":");
    const text = part.slice(i + 1).trim();
    return { label: part.slice(0, i).trim(), value: Number(text.replace(",", ".")), text };
  });
}

const CSS = `
@keyframes bar-grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
.bar-fill{transform-origin:left;animation:bar-grow .9s cubic-bezier(.2,.8,.2,1) both}
@supports (animation-timeline:view()){.bar-fill{animation-duration:auto;animation-timing-function:linear;animation-timeline:view();animation-range:entry 10% cover 30%}}
@media (prefers-reduced-motion:reduce){.bar-fill{animation:none}}`;

export default function BarChart({ title, data, unit = "", highlight, note }: BarChartProps) {
  const bars = parseBars(data);
  const max = Math.max(...bars.map((b) => b.value));
  return (
    <figure className="not-prose my-8 rounded-2xl border border-black/5 bg-white p-5 sm:p-6">
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <figcaption className="mb-4 font-semibold text-text">{title}</figcaption>
      <div role="list" className="flex flex-col gap-3">
        {bars.map((b) => (
          <div role="listitem" key={b.label}>
            <div className="mb-1 flex justify-between gap-4 text-sm">
              <span className="text-text">{b.label}</span>
              <span className="font-semibold text-text" style={{ fontVariantNumeric: "tabular-nums" }}>{b.text}{unit}</span>
            </div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
              <div className="bar-fill h-full rounded-full" style={{ width: `${(b.value / max) * 100}%`, background: !highlight || b.label === highlight ? "#6C63FF" : "#C9C9D1" }} />
            </div>
          </div>
        ))}
      </div>
      {note && <div className="mt-4 text-xs text-text-muted">{note}</div>}
    </figure>
  );
}
