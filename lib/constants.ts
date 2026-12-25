export const SITE_URL = "https://lumi.herman-apps.com";
export const SITE_NAME = "Lumi";
/** One canonical product name for schema, llms.txt and brand copy — keep it identical everywhere the app is named. */
export const BRAND_ENTITY_NAME = "Lumi: Budget & Expense Tracker";
export const SITE_TITLE = "Lumi — Expense Tracker & Spending Forecast";
export const SITE_DESCRIPTION =
  "Lumi logs every card purchase from your bank notifications on iOS 27 (or from Apple Wallet on earlier iOS). Add as many banks as you have, and no expense gets lost. AI forecasts your month-end balance before you overspend. No bank login. Privacy-first.";

export const APP_STORE_URL =
  "https://apps.apple.com/app/lumi-bills-spending-log/id6754805457";

export const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.andrey5454germanov.moneytracker";

export const SOCIAL_LINKS = {
  threads: "https://www.threads.com/@andrey.germanov",
  telegram: "https://t.me/lumi_app",
};

/** The person behind Lumi — author entity for Article schema (E-E-A-T) and the /about page. */
export const FOUNDER = {
  name: "Andrew",
  jobTitle: "Founder of Lumi",
  url: `${SITE_URL}/about`,
  sameAs: [SOCIAL_LINKS.threads],
};

/** Byline used in blog frontmatter for posts the founder wrote personally. */
export const FOUNDER_BYLINE = "Andrew, Founder of Lumi";

export const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "Pricing", href: "#pricing" },
  { label: "Calculators", href: "/tools" },
  { label: "FAQ", href: "/faq" },
  { label: "Blog", href: "/blog" },
] as const;

export const FEATURES = [
  {
    id: "back-tap",
    title: "Back Tap — zero friction logging",
    description:
      "Double-tap the back of your iPhone. Lumi opens instantly in recording mode — no unlocking, no searching, no scrolling. Expense logged in under 3 seconds.",
    icon: "tap" as const,
    size: "large" as const,
    accent: "#6C63FF",
  },
  {
    id: "apple-pay",
    title: "Apple Pay auto-import",
    description:
      "Pay contactless. The expense appears in Lumi automatically — amount, merchant, time. No manual entry, ever.",
    icon: "pay" as const,
    size: "medium" as const,
    accent: "#34D399",
  },
  {
    id: "forecast",
    title: "AI Spending Forecast",
    description:
      "Lumi compares your current daily spend rate against the last 3 months and shows where you'll land by month-end — with a warning 7–10 days before you overspend.",
    icon: "chart" as const,
    size: "medium" as const,
    accent: "#A78BFA",
  },
  {
    id: "receipt",
    title: "Receipt Scanner",
    description:
      "Point your camera at any receipt. AI reads amount, merchant, date, and category in seconds — in any language.",
    icon: "scan" as const,
    size: "small" as const,
    accent: "#F59E0B",
  },
  {
    id: "budgets",
    title: "Category Budgets",
    description:
      "Set monthly limits by category. Live progress bars show the real picture. Alerts before you hit the ceiling.",
    icon: "budget" as const,
    size: "small" as const,
    accent: "#F87171",
  },
  {
    id: "savings",
    title: "Savings Goals",
    description:
      "Set a target, track progress, get milestones. See exactly how your spending habits shift the timeline.",
    icon: "goal" as const,
    size: "small" as const,
    accent: "#34D399",
  },
] as const;

export const COMPARISON_DATA = [
  {
    feature: "Back Tap logging",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "—",
    wally: "—",
  },
  {
    feature: "Apple Pay auto-import",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "—",
    wally: "—",
  },
  {
    feature: "AI Spending Forecast",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "Basic",
    wally: "—",
  },
  {
    feature: "AI Receipt Scanning",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "—",
    wally: "Basic OCR",
  },
  {
    feature: "Voice input logging",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "—",
    wally: "—",
  },
  {
    feature: "Bank login required",
    lumi: "Never",
    ynab: "Required",
    monarch: "Required",
    copilot: "Required",
    wally: "Required",
  },
  {
    feature: "Works offline",
    lumi: "✓",
    ynab: "—",
    monarch: "—",
    copilot: "—",
    wally: "—",
  },
  {
    feature: "Data stored on device",
    lumi: "✓",
    ynab: "Cloud",
    monarch: "Cloud",
    copilot: "Cloud",
    wally: "Cloud",
  },
  {
    feature: "Price",
    lumi: "Free / $4.99/mo",
    ynab: "$109/yr",
    monarch: "$100/yr",
    copilot: "$96/yr",
    wally: "$40/yr",
  },
] as const;

export const FREE_FEATURES = [
  "10 AI receipt scans / month",
  "3 budgets",
  "Basic analytics",
  "Unlimited manual entries",
  "30 auto-logged expenses (Apple Pay, bank notifications, Back Tap)",
  "4 voice entries",
  "1 primary + 1 additional currency",
];

export const PREMIUM_FEATURES = [
  "Unlimited AI receipt scans",
  "Unlimited budgets",
  "Unlimited auto-logging and voice",
  "Full multi-currency (150+ currencies)",
  "AI Spending Forecast",
  "Advanced analytics + period comparison",
  "PDF / CSV / JSON export",
  "Priority support",
];

export const FAQ = [
  {
    question: "Does Lumi require access to my bank account?",
    answer:
      "No. Lumi never asks for bank credentials, card numbers, or financial institution access. Apple Pay transactions are imported via iOS Shortcuts — a one-time setup that requires no third-party access.",
  },
  {
    question: "How does Back Tap logging work?",
    answer:
      "Back Tap is a built-in iOS accessibility gesture — double-tap the back of your iPhone to trigger any action. In Lumi, it opens the app directly in expense-recording mode. No unlocking, no searching for the app, no extra taps. You can log an expense in under 3 seconds from any situation.",
  },
  {
    question: "How does Apple Pay auto-import work?",
    answer:
      "Set up a one-time iOS Shortcut that triggers when Apple Pay is used. Every contactless payment automatically creates an expense entry in Lumi with the correct amount, merchant name, and timestamp. No manual input required after setup.",
  },
  {
    question: "Can I log expenses with my voice?",
    answer:
      "Yes. Tap the mic icon and say something like \"coffee 5 euros\" or \"metro 2 euros\" — Lumi's AI parses the amount, merchant, and category straight from natural speech and logs the expense instantly. No typing, no menus, works in multiple languages.",
  },
  {
    question: "How accurate is the AI spending forecast?",
    answer:
      "Lumi calculates your average daily spend rate from the last 3 months (excluding statistical outliers like one-off large purchases), then projects it to month-end. If you have income data entered, it also shows your projected balance. Confidence scores are shown so you always know how reliable the forecast is.",
  },
  {
    question: "Is Lumi available on Android?",
    answer:
      "Yes. Lumi is available on iPhone and Android — get the Android app on [Google Play](https://play.google.com/store/apps/details?id=com.andrey5454germanov.moneytracker). It is built natively for Android with the same design and features; Back Tap and Apple Pay auto-import are iOS features, so they work differently or are not available there.",
  },
  {
    question: "What currencies does Lumi support?",
    answer:
      "The free plan includes 2 currencies with real-time conversion. Premium includes 150+ currencies with automatic exchange rate updates. Useful for travel, expat life, or managing income in multiple currencies.",
  },
  {
    question: "Is my financial data private and secure?",
    answer:
      "You can use Lumi without an account. In that case your records stay on your device. Cloud sync is a Premium feature: when you sign in and use it, a copy is stored in Google Firebase so you can sync devices and restore your data. Receipt photos go to OpenAI and voice text goes to Anthropic only when you use those features. We do not sell your data. You can export or delete it at any time. Details are in the [Privacy Policy](/privacy).",
  },
  {
    question: "How does the receipt scanner work?",
    answer:
      "Point your iPhone camera at any paper or digital receipt. Lumi's AI Vision reads the total amount, date, merchant name, and assigns a spending category — even for receipts in foreign languages. The scan takes 2–3 seconds.",
  },
  {
    question: "How do category budgets work in Lumi?",
    answer:
      "Set a monthly spending limit for any category — groceries, dining, transport, subscriptions, anything. Lumi tracks your spend against the limit in real time with a live progress bar and warns you as you approach it, instead of only telling you after you've overspent. Free plan includes 3 budgets; Premium is unlimited.",
  },
  {
    question: "How do savings goals work in Lumi?",
    answer:
      "Create a savings goal with a target amount and, optionally, a deadline — a trip, an emergency fund, a big purchase. Log contributions and Lumi tracks your progress with a percentage bar, milestones, and a running total of how much is left to save. You can run multiple goals at once.",
  },
  {
    question: "Is Lumi free to use?",
    answer:
      "Yes. The free plan includes 10 AI receipt scans per month, 3 budgets, 4 voice entries, basic analytics, and unlimited manual entries. Your first 30 auto-logged expenses are also free: Apple Pay, bank notifications, and Back Tap count together. Lumi Premium ($4.99/month or $39.99/year) unlocks unlimited auto-logging, voice, scans, and budgets, cloud sync, AI forecasting, advanced analytics, and full multi-currency support.",
  },
  {
    question: "What makes Lumi different from YNAB, Copilot, or Monarch?",
    answer:
      "Lumi combines three things: (1) Back Tap instant logging — log without opening the app. (2) Apple Pay auto-import — zero-effort automatic logging. (3) Privacy — no bank login and no required account. Monarch and Copilot are built around linked bank accounts. YNAB can link a bank or work with manual entry, and it needs an account.",
  },
] as const;
