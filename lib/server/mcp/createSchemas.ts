// Input schemas of the create tools. Strict objects on purpose: a misspelled or
// unknown field is an error, not silently dropped, so the agent never reports
// something as saved that was ignored. Rules that need the user's data
// (accounts, categories, limits per currency, dates) are in create.ts.
import { z } from "zod";

// Icons the app can draw. Copy of money-tracker/src/constants/categoryIconSections.ts.
const CATEGORY_ICONS = [
  "🍽️ ☕ 🍕 🍔 🍰 🧋 🍺 🍷 🥤 🥛 🍜 🍣 🌮 🥗 🍦 🍩 🥐 🍞 🥩 🍗 🐟 🍒 🥕 🧀",
  "🛍️ 🛒 🧺 👕 🧥 👗 👟 🧢 👜 🎒 ⌚ 👓 🕶️ 📿 💎 📦 🔖 💻 📱 🎧 ⌨️ 🔌 🧦 🎁",
  "🚗 🚕 🚌 🚆 🚇 🚊 🚲 🛴 🏍️ ⛽ 🔋 🅿️ 🔧 🛞 🚙 🚚 🚐 🚦 🛣️ 🚘 🪪 🚍 🛵 🚁",
  "🏠 🏡 🏘️ 🔑 🛋️ 🛏️ 🚿 🛁 🚽 🧹 ⚡ 💧 🔥 🌡️ 📡 📺 🚪 🪑 🔨 🧰 🌿 🌱 🪴 🛡️",
  "🏥 💊 🩺 🦷 💉 🩹 🚑 🧪 🧬 🧠 👁️ 🩸 🌡 👨‍⚕️ ❤️ 🫀 🧴 💅 💇 🪞 🧼 ♿ 💆 😴",
  "🏋️ 💪 ⚽ 🏀 🎾 🏐 🏈 ⚾ 🛼 🏸 🥊 🤸 ⛳ 🏊 🚴 🏃 🧘 🎿 ⛸️ 🏒 🏄 🪢 🏆 🥇",
  "🎬 🎭 🎵 🎸 🎮 🎨 📷 🎤 🎟️ 🍿 🎪 🎲 🧩 ♟️ 🎯 🎳 💿 🥁 🎂 🎣 🖌️ 🌟 💫 🔮",
  "✈️ 🛫 🧳 🏨 🏖️ 🌴 🗺️ 🧭 🏝️ ⛰️ 🏕️ 🚢 ⚓ 🛂 🌍 🏰 🗼 🌅 ☀️ ⛱️ 🚠 📸 🎫 🗽",
  "👶 🍼 🧒 👪 🐕 🐈 🐦 🐠 🦴 🎓 📚 ✏️ 🏫 🎈 🍭 🧱 💐 💒 👵 👧 🚂 👚 🛌 🤝",
  "💼 🏢 🖥️ 🖨️ 📄 🗂️ 📎 📌 🖊️ 📝 📊 📈 📉 ☎️ ✉️ 📢 🧮 🏭 👔 🌐 🚀 💡 🧑‍💻 🗓️",
  "💰 💳 💵 🪙 🏦 🐷 👛 💸 📥 ↩️ 💱 💲 💶 💷 💴 ₿ 🧾 📜 ⚖️ 🔐 🏧 💹 🎰 🏛",
].flatMap((row) => row.split(" "));
const ACCOUNT_ICONS = ["💳", "🏦", "💰", "💵", "📈", "💼", "🏠", "✈️", "🎯", "🔒", "💎", "🚀", "₿", "📊", "🎁", "🆘"] as const;
const CATEGORY_COLORS = [
  "#6C63FF", "#A78BFA", "#F59E0B", "#EC4899", "#F87171", "#34D399", "#06B6D4", "#F97316",
  "#84CC16", "#38BDF8", "#F43F5E", "#14B8A6", "#A855F7", "#EAB308", "#FB923C",
] as const;
const ACCOUNT_COLORS = ["#6C63FF", "#0EA5E9", "#10B981", "#F59E0B", "#EF4444", "#EC4899"] as const;

const text = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((s) => !/\p{Cc}/u.test(s), "must be one line without control characters");
const threeDecimals = (n: number) => Math.abs(n * 1000 - Math.round(n * 1000)) < 1e-3;
const money = z.number().refine(threeDecimals, "must have at most 3 decimal places");
const amount = z.number().positive().refine(threeDecimals, "must have at most 3 decimal places");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");
const currency = z.string().regex(/^[A-Za-z]{3}$/, "must be a 3-letter ISO 4217 code");
const timezone = z.string().optional().describe('The user\'s IANA timezone, e.g. "Europe/Berlin". Pass it when you know it, so dates match the user\'s day.');
const pastDay = day.optional().describe("YYYY-MM-DD, from 2020-01-01 to today. Defaults to now.");
const account = text(1, 100).optional().describe("Account id or name from get_accounts. Defaults to the user's first account.");
const accountCurrency = currency.optional().describe("ISO 4217 code. Defaults to the currency of the account.");

export const transactionsSchema = z.strictObject({
  transactions: z
    .array(
      z.strictObject({
        type: z.enum(["expense", "income"]),
        amount: amount.describe("Always positive. The type sets the direction."),
        currency: accountCurrency,
        category: text(1, 100).describe("Category id or name from list_categories."),
        title: text(2, 100).optional().describe("Merchant for an expense, source for income. Required for income."),
        date: pastDay,
        account,
        note: text(1, 200).optional().describe("Income only."),
        tags: z.array(text(1, 30)).max(10).optional(),
      }),
    )
    .min(1)
    .max(50),
  timezone,
  allowDuplicates: z
    .boolean()
    .default(false)
    .describe("Set to true only after the user confirms that a reported duplicate is a separate transaction."),
});

export const recurringSchema = z.strictObject({
  type: z.enum(["expense", "income"]),
  name: text(2, 100).describe('For example "Rent" or "Salary".'),
  amount,
  currency: accountCurrency,
  category: text(1, 100).describe("Category id or name from list_categories."),
  frequency: z.enum(["monthly", "yearly"]),
  day: z.number().int().min(1).max(31).describe("Day of the month. A shorter month uses its last day."),
  month: z.number().int().min(1).max(12).optional().describe("1-12. Required for yearly, not allowed for monthly."),
  account,
  timezone,
});

export const accountSchema = z.strictObject({
  name: text(1, 40),
  currency: currency.describe("ISO 4217 code."),
  initialBalance: money.default(0).describe("Money on the account now. Negative for a card with debt."),
  icon: z.enum(ACCOUNT_ICONS).default("💳"),
  color: z.enum(ACCOUNT_COLORS).default("#6C63FF"),
});

export const transferSchema = z.strictObject({
  fromAccount: text(1, 100).describe("Account id or name from get_accounts."),
  toAccount: text(1, 100).describe("Account id or name from get_accounts."),
  amount: amount.describe("Amount sent, in the currency of fromAccount."),
  toAmount: amount.optional().describe("Amount received, when the accounts have different currencies. Defaults to today's exchange rate."),
  date: pastDay,
  note: text(1, 200).optional(),
  timezone,
});

export const categorySchema = z.strictObject({
  name: text(2, 30),
  icon: z.string().refine((i) => CATEGORY_ICONS.includes(i), "is not an icon that Lumi can draw. Try a common emoji, e.g. 🐕 🎸 🧘 🍕 🚲 🌱 📷 💼").default("📦").describe("One emoji."),
  color: z.enum(CATEGORY_COLORS).default("#6C63FF"),
});

export const budgetSchema = z.strictObject({
  category: text(1, 100).describe("Expense category id or name from list_categories."),
  amount: amount.describe("Limit per month."),
  currency: accountCurrency,
});

export const goalSchema = z.strictObject({
  name: text(2, 50),
  targetAmount: amount.optional().describe("Leave out for a goal with no target."),
  currency: accountCurrency,
  deadline: day.optional().describe("YYYY-MM-DD, today or later."),
  category: z.enum(["emergency", "vacation", "purchase", "investment", "education", "home", "retirement", "gift", "custom"]).default("custom"),
  priority: z.enum(["high", "medium", "low"]).default("medium"),
  description: text(1, 200).optional(),
  timezone,
});

export const contributionSchema = z.strictObject({
  goal: text(1, 100).describe("Goal id or name from get_budgets_and_goals."),
  type: z.enum(["deposit", "withdrawal"]),
  amount,
  currency: currency.optional().describe("ISO 4217 code. Defaults to the currency of the goal."),
  account,
  note: text(1, 100).optional(),
  timezone,
});

export const debtSchema = z.strictObject({
  direction: z.enum(["owe", "owed"]).describe('"owe": the user owes this person. "owed": this person owes the user.'),
  person: text(1, 40),
  amount,
  currency: accountCurrency,
  date: pastDay,
  dueDate: day.optional().describe("YYYY-MM-DD, today or later."),
  changeBalance: z
    .boolean()
    .describe("true: the money moved now, so the account balance changes. false: an old debt that the balance already includes. Ask the user if it is not clear."),
  account,
  note: text(1, 200).optional(),
  timezone,
  allowDuplicates: z.boolean().default(false).describe("Set to true only after the user confirms that this is another debt."),
});

export const debtPaymentSchema = z.strictObject({
  debtId: z.string().regex(/^[\w-]{1,100}$/).describe("Debt id from get_debts."),
  amount: amount.describe("In the currency of the debt. Not more than its open part."),
  date: pastDay,
  account,
  note: text(1, 200).optional(),
  timezone,
});

export type TransactionsInput = z.output<typeof transactionsSchema>;
export type RecurringInput = z.output<typeof recurringSchema>;
export type AccountInput = z.output<typeof accountSchema>;
export type TransferInput = z.output<typeof transferSchema>;
export type CategoryInput = z.output<typeof categorySchema>;
export type BudgetInput = z.output<typeof budgetSchema>;
export type GoalInput = z.output<typeof goalSchema>;
export type ContributionInput = z.output<typeof contributionSchema>;
export type DebtInput = z.output<typeof debtSchema>;
export type DebtPaymentInput = z.output<typeof debtPaymentSchema>;
