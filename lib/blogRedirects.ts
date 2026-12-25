// Posts merged into a stronger one in December 2026, or replaced by a calculator.
// Resolved into redirects by next.config.ts. When you merge a post: delete its
// files, add its slug here, and point internal links at the new post.
import type { Locale } from "./i18n";

interface MergedPosts {
  from: string[];
  /** Path that took over the topic. */
  to: string;
  /** Better same-language target where `to` has no translation. */
  localeTo?: Partial<Record<Locale, string>>;
}

export const MERGED_POSTS: MergedPosts[] = [
  {
    from: ["bank-notification-expense-tracker-android-no-bank-login", "track-expenses-across-multiple-banks-android"],
    to: "/blog/automate-expenses-from-bank-notifications-android",
  },
  {
    from: ["single-person-monthly-budget"],
    to: "/blog/average-monthly-expenses-2026",
  },
  {
    from: ["how-much-savings-by-50", "money-milestones-by-age"],
    to: "/blog/average-savings-by-age",
  },
  {
    from: ["best-buddy-alternatives-2026", "best-everydollar-alternatives-2026", "best-wallet-app-alternatives-2026", "lumi-vs-bread", "lumi-vs-budget-bestie"],
    to: "/blog/best-budget-app-alternatives-2026",
  },
  {
    from: ["best-budget-apps-for-families-2026", "lumi-vs-buddy"],
    to: "/blog/best-budget-apps-for-couples-2026",
  },
  {
    from: ["how-to-budget-with-variable-income", "how-to-track-expenses-for-taxes"],
    to: "/blog/best-budget-apps-for-freelancers-2026",
  },
  {
    from: ["lumi-vs-monefy", "lumi-vs-money-manager"],
    to: "/blog/best-money-manager-alternatives-2026",
    localeTo: { ro: "/blog/best-budget-apps-2026" },
  },
  {
    from: ["how-to-track-multiple-currencies", "lumi-vs-toshl"],
    to: "/blog/best-multi-currency-expense-tracker-2026",
  },
  {
    from: ["lumi-vs-spendee"],
    to: "/blog/best-spendee-alternatives-2026",
    localeTo: { ro: "/blog/best-budget-apps-2026" },
  },
  {
    from: ["what-is-cash-stuffing", "what-is-the-50-30-20-rule", "what-is-the-70-20-10-rule", "what-is-the-envelope-method", "what-is-zero-based-budgeting"],
    to: "/blog/budgeting-methods-compared",
    localeTo: { ro: "/blog/how-to-budget" },
  },
  {
    from: ["does-paying-with-a-card-make-you-spend-more"],
    to: "/blog/does-apple-pay-make-you-spend-more",
    localeTo: { ru: "/blog/how-to-stop-overspending", uk: "/blog/how-to-stop-overspending", ro: "/blog/how-to-stop-overspending" },
  },
  {
    from: ["budgeting-for-large-families"],
    to: "/blog/family-of-4-monthly-budget",
  },
  {
    from: ["grocery-budget-family-of-4", "grocery-budget-family-of-6"],
    to: "/blog/how-much-to-spend-on-groceries",
  },
  {
    from: ["52-week-money-saving-challenge", "budgeting-for-beginners", "budgeting-mistakes-beginners-make", "budgeting-statistics-2026", "how-to-budget-in-your-20s", "how-to-budget-in-your-30s", "how-to-budget-in-your-40s", "how-to-budget-in-your-50s", "how-to-make-a-monthly-budget", "how-to-save-money-on-a-low-income", "how-to-stick-to-a-budget", "how-to-stop-living-paycheck-to-paycheck", "what-is-a-budget", "what-is-pay-yourself-first"],
    to: "/blog/how-to-budget",
  },
  {
    from: ["how-to-track-subscriptions"],
    to: "/blog/how-to-find-forgotten-subscriptions",
  },
  {
    from: ["is-the-latte-factor-real", "psychology-of-overspending", "what-is-a-no-spend-challenge", "what-is-a-spending-trigger", "what-is-conscious-spending", "what-is-doom-spending", "what-is-lifestyle-creep", "what-is-loud-budgeting", "what-is-money-dysmorphia", "what-is-the-30-day-rule", "what-quitting-smoking-taught-me-about-impulse-spending"],
    to: "/blog/how-to-stop-overspending",
  },
  {
    from: ["do-budgeting-apps-actually-work", "how-to-track-spending-with-adhd", "why-track-your-spending"],
    to: "/blog/how-to-track-spending-that-actually-sticks",
  },
  {
    from: ["what-is-mcp"],
    to: "/blog/lumi-mcp-connect-budget-to-ai",
  },
  {
    from: ["what-is-a-financial-goal", "what-is-a-fixed-expense", "what-is-a-sinking-fund", "what-is-a-variable-expense", "what-is-an-emergency-fund", "what-is-net-worth"],
    to: "/blog/personal-finance-glossary",
    localeTo: { ru: "/blog/how-to-budget", uk: "/blog/how-to-budget", ro: "/blog/how-to-budget" },
  },
  {
    from: ["what-is-open-banking"],
    to: "/blog/what-your-budgeting-app-knows-about-you",
  },
  { from: ["how-to-split-expenses-with-roommates"], to: "/tools/couple-expense-split-calculator" },
];
