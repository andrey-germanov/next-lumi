import type { Locale } from "@/lib/i18n";

/**
 * Looping demo for the "any bank" post: bank notifications in different
 * languages and formats arrive on the left, the matching expenses appear in
 * Lumi on the right, and a promo message is skipped. CSS only, no client JS;
 * with reduced motion it is a still picture of the end state.
 */
const SCENE = 3.2; // seconds per notification
const HOLD = 3; // seconds on the final state

interface Scene {
  icon: string;
  tint: string;
  push: string;
  /** Null = not a purchase, nothing is logged. */
  expense: { merchant: string; amount: string; category: "groceries" | "coffee" | "health" | "transport"; emoji: string } | null;
}

const SCENES: Scene[] = [
  { icon: "€", tint: "#2F6FED", push: "Kartenzahlung 42,90 € · FRISCHMARKT 0421", expense: { merchant: "Frischmarkt", amount: "42,90 €", category: "groceries", emoji: "🛒" } },
  { icon: "£", tint: "#E5484D", push: "You spent £3.80 at CORNER COFFEE LTD", expense: { merchant: "Corner Coffee", amount: "£3.80", category: "coffee", emoji: "☕️" } },
  { icon: "%", tint: "#C9780A", push: "2% cashback all weekend 🎉", expense: null },
  { icon: "L", tint: "#0A8F5F", push: "Plata 185,00 MDL, FARMACIA 24, card *2605", expense: { merchant: "Farmacia 24", amount: "185,00 MDL", category: "health", emoji: "💊" } },
  { icon: "₴", tint: "#1B1A33", push: "Покупка 320.00 UAH. KYIV TAXI", expense: { merchant: "Kyiv Taxi", amount: "320,00 ₴", category: "transport", emoji: "🚕" } },
];

type Copy = {
  left: string; right: string; bank: string; now: string; skipped: string; caption: string;
  groceries: string; coffee: string; health: string; transport: string;
};

const COPY: Record<Locale, Copy> = {
  en: { left: "Your bank apps", right: "Lumi", bank: "Bank", now: "now", skipped: "Promo, not a purchase: skipped", caption: "Example notifications. Every bank writes them in its own way.", groceries: "Groceries", coffee: "Coffee", health: "Health", transport: "Transport" },
  ru: { left: "Приложения банков", right: "Lumi", bank: "Банк", now: "сейчас", skipped: "Реклама, не покупка: пропущено", caption: "Примеры уведомлений. Каждый банк пишет их по-своему.", groceries: "Продукты", coffee: "Кофе", health: "Здоровье", transport: "Транспорт" },
  uk: { left: "Застосунки банків", right: "Lumi", bank: "Банк", now: "зараз", skipped: "Реклама, не покупка: пропущено", caption: "Приклади сповіщень. Кожен банк пише їх по-своєму.", groceries: "Продукти", coffee: "Кава", health: "Здоров'я", transport: "Транспорт" },
  ro: { left: "Aplicațiile băncilor", right: "Lumi", bank: "Bancă", now: "acum", skipped: "Reclamă, nu o plată: ignorată", caption: "Exemple de notificări. Fiecare bancă le scrie în felul ei.", groceries: "Alimente", coffee: "Cafea", health: "Sănătate", transport: "Transport" },
  de: { left: "Deine Bank-Apps", right: "Lumi", bank: "Bank", now: "jetzt", skipped: "Werbung, kein Kauf: übersprungen", caption: "Beispiel-Mitteilungen. Jede Bank schreibt sie anders.", groceries: "Lebensmittel", coffee: "Kaffee", health: "Gesundheit", transport: "Transport" },
  es: { left: "Las apps de tus bancos", right: "Lumi", bank: "Banco", now: "ahora", skipped: "Promoción, no es una compra: omitida", caption: "Notificaciones de ejemplo. Cada banco las escribe a su manera.", groceries: "Supermercado", coffee: "Café", health: "Salud", transport: "Transporte" },
  it: { left: "Le app delle tue banche", right: "Lumi", bank: "Banca", now: "ora", skipped: "Promozione, non un acquisto: ignorata", caption: "Notifiche di esempio. Ogni banca le scrive a modo suo.", groceries: "Spesa", coffee: "Caffè", health: "Salute", transport: "Trasporti" },
};

function css(): string {
  const total = SCENES.length * SCENE + HOLD;
  const pct = (s: number) => `${((s / total) * 100).toFixed(2)}%`;
  const frames = SCENES.map((_, i) => {
    const start = i * SCENE;
    const last = i === SCENES.length - 1;
    const end = last ? total - 0.4 : start + SCENE - 0.35;
    return `
@keyframes bpd-push-${i}{0%,${pct(start)}{opacity:0;transform:translateY(-14px) scale(.97)}${pct(start + 0.35)},${pct(end)}{opacity:1;transform:none}${pct(end + 0.35)},100%{opacity:0;transform:translateY(8px) scale(.98)}}
@keyframes bpd-row-${i}{0%,${pct(start + 1.1)}{opacity:0;transform:translateX(-10px);background-color:#EEEDFF}${pct(start + 1.5)}{opacity:1;transform:none;background-color:#EEEDFF}${pct(start + 2.6)},${pct(total - 0.4)}{opacity:1;transform:none;background-color:#fff}100%{opacity:0;background-color:#fff}}
.bpd-push-${i}{animation:bpd-push-${i} ${total}s infinite both}
.bpd-row-${i}{animation:bpd-row-${i} ${total}s infinite both}`;
  }).join("");
  return `${frames}
@media (prefers-reduced-motion:reduce){[class*="bpd-row-"]{animation:none}[class*="bpd-push-"]{animation:none;opacity:0}.bpd-push-${SCENES.length - 1}{opacity:1}}`;
}

export default function BankPushDemo({ locale }: { locale: Locale }) {
  const c = COPY[locale];
  return (
    <figure className="not-prose my-8">
      <style dangerouslySetInnerHTML={{ __html: css() }} />
      <div className="grid gap-3 rounded-3xl bg-surface-2 p-4 sm:grid-cols-2 sm:gap-5 sm:p-6" role="img" aria-label={c.caption}>
        <div aria-hidden="true">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-muted">{c.left}</div>
          <div className="relative h-[84px] sm:h-[264px]">
            {SCENES.map((s, i) => (
              <div key={i} className={`bpd-push-${i} absolute inset-x-0 top-0 rounded-2xl bg-white p-3 sm:top-16`} style={{ boxShadow: "0 10px 30px rgba(0,0,0,.10)" }}>
                <div className="flex items-start gap-3">
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-[10px] text-base font-bold text-white" style={{ background: s.tint }}>{s.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between text-xs text-text-muted"><span className="font-semibold text-text">{c.bank} {i + 1}</span><span>{c.now}</span></div>
                    <div className="mt-0.5 text-sm leading-snug text-text">{s.push}</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div aria-hidden="true">
          <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary">{c.right}</div>
          <div className="flex h-[264px] flex-col gap-1.5">
            {SCENES.map((s, i) =>
              s.expense ? (
                <div key={i} className={`bpd-row-${i} flex items-center gap-3 rounded-xl bg-white px-3 py-2`}>
                  <span className="text-lg">{s.expense.emoji}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-text">{s.expense.merchant}</span>
                    <span className="block text-xs text-text-muted">{c[s.expense.category]}</span>
                  </span>
                  <span className="whitespace-nowrap text-sm font-semibold text-text">{s.expense.amount}</span>
                </div>
              ) : (
                <div key={i} className={`bpd-row-${i} rounded-xl px-3 py-1.5 text-xs text-text-muted`}>{c.skipped}</div>
              )
            )}
          </div>
        </div>
      </div>
      <figcaption className="mt-2 text-center text-xs text-text-muted sm:text-sm">{c.caption}</figcaption>
    </figure>
  );
}
