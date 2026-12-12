export type RedeemLocale = "ru" | "uk" | "en";

export function pickRedeemLocale(acceptLanguage: string | null): RedeemLocale {
  for (const part of (acceptLanguage ?? "").toLowerCase().split(",")) {
    const lang = part.trim().slice(0, 2);
    if (lang === "ru" || lang === "uk" || lang === "en") return lang;
  }
  return "en";
}

const COPY = {
  ru: {
    title: "Ваша скидка",
    caption: "Ваш код",
    lead: "Нажмите кнопку. Откроется App Store, и код уже будет введён. Останется подтвердить.",
    redeem: "Ввести код в App Store",
    copy: "Скопировать код",
    copied: "Код скопирован",
    fallbackTitle: "App Store не открылся?",
    fallback: "Скопируйте код. Откройте App Store → ваш профиль (вверху справа) → «Погасить подарочную карту или код» → «Ввести код вручную».",
    openWeb: "Открыть ссылку App Store",
    notIos: "Код работает только на iPhone и iPad. Откройте это письмо на iPhone.",
  },
  uk: {
    title: "Ваша знижка",
    caption: "Ваш код",
    lead: "Натисніть кнопку. Відкриється App Store, і код уже буде введено. Залишиться підтвердити.",
    redeem: "Ввести код в App Store",
    copy: "Скопіювати код",
    copied: "Код скопійовано",
    fallbackTitle: "App Store не відкрився?",
    fallback: "Скопіюйте код. Відкрийте App Store → ваш профіль (угорі праворуч) → «Активувати подарункову картку або код» → «Ввести код вручну».",
    openWeb: "Відкрити посилання App Store",
    notIos: "Код працює лише на iPhone та iPad. Відкрийте цей лист на iPhone.",
  },
  en: {
    title: "Your discount",
    caption: "Your code",
    lead: "Tap the button. The App Store opens with the code already filled in. Then confirm.",
    redeem: "Enter code in the App Store",
    copy: "Copy code",
    copied: "Code copied",
    fallbackTitle: "The App Store did not open?",
    fallback: "Copy the code. Open the App Store → your profile (top right) → “Redeem Gift Card or Code” → “Enter Code Manually”.",
    openWeb: "Open the App Store link",
    notIos: "The code works only on iPhone and iPad. Open this email on your iPhone.",
  },
} as const;

export const redeemCopy = (locale: RedeemLocale) => COPY[locale];
