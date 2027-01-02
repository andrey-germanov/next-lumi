// Write side of the MCP connector: creates records in the user's synced data.
//
// The phone never re-checks what arrives through sync, so every rule the app's
// forms and services enforce (money-tracker/src/screens, src/services) has to
// be enforced here, and every document must have the exact shape the app's
// syncService mappers read. Each create runs in one Firestore transaction:
// validate against fresh data, then write everything or nothing.
//
// Receipts and incomes are written without exchange-rate snapshots and
// balanceAfter: only the phone knows the user's main currency, and it fills
// both in itself (storageService.runFrozenBackfill, backfillBalanceSnapshots).
// Debts have no such backfill, so theirs are frozen here.
import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES } from "@/lib/categories";
import { CURRENCIES } from "@/utils/currencyUtils";
import type {
  AccountInput,
  BudgetInput,
  CategoryInput,
  ContributionInput,
  DebtInput,
  DebtPaymentInput,
  GoalInput,
  RecurringInput,
  TransactionsInput,
  TransferInput,
} from "./createSchemas";

type Doc = Record<string, unknown>;

/** The request is well-formed but breaks a rule. The message goes to the agent as is. */
export class ValidationError extends Error {}

export interface WriteEnv {
  db: Firestore;
  uid: string;
  grantId: string;
  /** Units of each currency per 1 USD. */
  rates: Record<string, number>;
  now: Date;
}

/** Stops an agent stuck in a loop from filling the user's account. */
export const MAX_RECORDS_PER_DAY = 500;

const EPS = 0.005;
const round2 = (n: number) => Math.round(n * 100) / 100;
const same = (a: unknown, b: string) => String(a ?? "").trim().toLowerCase() === b.trim().toLowerCase();
const rand = () => Math.random().toString(36).slice(2, 11).padEnd(9, "0");
// Same id formats as the app's services.
const plainId = () => `${Date.now()}${rand()}`;
const prefixedId = (prefix: string) => `${prefix}_${Date.now()}_${rand()}`;

function stripUndefined(doc: Doc): Doc {
  return Object.fromEntries(Object.entries(doc).filter(([, v]) => v !== undefined));
}

// ── Transaction wrapper ─────────────────────────────────────────────────────

interface Tx {
  read: (name: string) => Promise<Doc[]>;
  get: (name: string, id: string) => Promise<Doc | null>;
  /** Records of one collection whose `date` is in [from, to). */
  between: (name: string, from: Date, to: Date) => Promise<Doc[]>;
  create: (name: string, id: string, doc: Doc) => void;
  update: (name: string, id: string, doc: Doc) => void;
}

/**
 * Runs `fn` in a transaction. Writes are collected and applied after all reads
 * (a Firestore requirement), together with the daily counter on the grant.
 */
async function write<T>(env: WriteEnv, records: number, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const user = env.db.collection("users").doc(env.uid);
  const grantRef = env.db.collection("mcpGrants").doc(env.grantId);
  return env.db.runTransaction(async (t: Transaction) => {
    const writes: (() => void)[] = [];
    const grant = (await t.get(grantRef)).data() ?? {};
    const today = env.now.toISOString().slice(0, 10);
    const used = grant.writeDay === today ? Number(grant.writeCount) || 0 : 0;
    if (used + records > MAX_RECORDS_PER_DAY) {
      throw new ValidationError(`Daily limit reached: this assistant can create ${MAX_RECORDS_PER_DAY} records per day, ${used} are used.`);
    }

    const stamp = { updatedAt: FieldValue.serverTimestamp() };
    const result = await fn({
      read: async (name) => (await t.get(user.collection(name))).docs.map((d) => ({ ...d.data(), id: d.id })),
      get: async (name, id) => {
        const snap = await t.get(user.collection(name).doc(id));
        return snap.exists ? { ...snap.data(), id: snap.id } : null;
      },
      between: async (name, from, to) =>
        (
          await t.get(
            user.collection(name).where("date", ">=", Timestamp.fromDate(from)).where("date", "<", Timestamp.fromDate(to)),
          )
        ).docs.map((d) => ({ ...d.data(), id: d.id })),
      create: (name, id, doc) =>
        writes.push(() =>
          t.create(user.collection(name).doc(id), {
            ...stripUndefined(doc),
            id,
            createdAt: Timestamp.fromDate(env.now),
            ...stamp,
          }),
        ),
      update: (name, id, doc) => writes.push(() => t.update(user.collection(name).doc(id), { ...stripUndefined(doc), ...stamp })),
    });
    for (const w of writes) w();
    t.set(
      grantRef,
      { writeDay: today, writeCount: used + records, lastWriteAt: Timestamp.now() },
      { merge: true },
    );
    return result;
  });
}

// ── Shared rules ────────────────────────────────────────────────────────────

// Caps are sized for USD/EUR-like currencies and scaled for low-value ones.
// Copy of AMOUNT_LIMIT_MULTIPLIER in money-tracker/src/utils/currencyUtils.ts.
const LIMIT_MULTIPLIER: Record<string, number> = {
  IRR: 10_000, LBP: 10_000,
  VND: 100, IDR: 100, UZS: 100, KRW: 100, COP: 100, UGX: 100, TZS: 100, NGN: 100, ARS: 100, IQD: 100,
  JPY: 10, INR: 10, RUB: 10, PKR: 10, BDT: 10, LKR: 10, KES: 10, CLP: 10, HUF: 10, KZT: 10, AMD: 10, ISK: 10, RSD: 10, KGS: 10, ETB: 10,
};
const LIMIT_EXPENSE = 1_000_000;
const LIMIT_INCOME = 10_000_000;
const LIMIT_OTHER = 999_999_999;

function checkAmount(amount: number, currency: string, base: number, label = "amount"): void {
  const max = base * (LIMIT_MULTIPLIER[currency] ?? 1);
  if (Math.abs(amount) > max) throw new ValidationError(`${label} ${amount} ${currency} is too large. The maximum is ${max} ${currency}.`);
}

function checkCurrency(code: string): string {
  const c = code.toUpperCase();
  if (!(c in CURRENCIES)) throw new ValidationError(`Lumi does not support the currency "${code}".`);
  return c;
}

/** Unlike the read side, a missing rate is an error: a wrong amount must not be stored. */
function convert(env: WriteEnv, amount: number, from: string, to: string): number {
  if (from === to) return amount;
  const a = env.rates[from];
  const b = env.rates[to];
  if (!a || !b) throw new ValidationError(`No exchange rate for ${from} to ${to}. Use one currency.`);
  return (amount * b) / a;
}

const partsOf = (d: Date, tz: string) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { day: `${p.year}-${p.month}-${p.day}`, asUtc: Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) };
};
const dayIn = (d: Date, tz = "UTC") => partsOf(d, tz).day;

function checkTimezone(tz: string | undefined): void {
  if (!tz) return;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  } catch {
    throw new ValidationError(`Unknown timezone "${tz}". Use an IANA name, for example "Europe/Berlin".`);
  }
}

function checkCalendarDay(day: string): void {
  const d = new Date(`${day}T00:00:00Z`);
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== day) throw new ValidationError(`The date ${day} does not exist.`);
}

/** Noon of a calendar day: with no timezone, noon UTC is the same day almost everywhere. */
function noonOf(day: string, tz = "UTC"): Date {
  const guess = new Date(`${day}T12:00:00Z`);
  return new Date(guess.getTime() - (partsOf(guess, tz).asUtc - guess.getTime()));
}

/** When something happened. No date = now. The app allows 2020-01-01 up to today. */
function pastDate(env: WriteEnv, day: string | undefined, tz: string | undefined): Date {
  checkTimezone(tz);
  if (!day) return env.now;
  checkCalendarDay(day);
  if (day < "2020-01-01") throw new ValidationError(`The date ${day} is too early. Lumi accepts dates from 2020-01-01.`);
  // Without a timezone, "today" may already be tomorrow for the user (UTC+14).
  const today = tz ? dayIn(env.now, tz) : dayIn(new Date(env.now.getTime() + 14 * 3_600_000));
  if (day > today) throw new ValidationError(`The date ${day} is in the future. Record only what has already happened.`);
  return tz && day === today ? env.now : noonOf(day, tz);
}

function futureDate(env: WriteEnv, day: string, tz: string | undefined, label: string): Date {
  checkTimezone(tz);
  checkCalendarDay(day);
  const today = tz ? dayIn(env.now, tz) : dayIn(new Date(env.now.getTime() - 12 * 3_600_000));
  if (day < today) throw new ValidationError(`${label} ${day} is in the past.`);
  if (day > "2100-01-01") throw new ValidationError(`${label} ${day} is too far in the future.`);
  return noonOf(day, tz);
}

// ── Looking things up ───────────────────────────────────────────────────────

/** By id, then by name. Never guesses: no match or several matches is an error that lists the options. */
function pick(list: Doc[], ref: string, what: string): Doc {
  const byId = list.find((d) => d.id === ref);
  if (byId) return byId;
  const named = list.filter((d) => same(d.name, ref));
  if (named.length === 1) return named[0];
  const show = (items: Doc[]) => items.map((d) => `${d.name} (id: ${d.id})`).join(", ") || "none";
  if (named.length > 1) throw new ValidationError(`More than one ${what} is named "${ref}". Use the id: ${show(named)}.`);
  throw new ValidationError(`There is no ${what} "${ref}". Available: ${show(list)}.`);
}

interface AccountRef {
  id: string;
  name: string;
  currency: string;
}

function pickAccount(accounts: Doc[], ref: string): AccountRef {
  const active = accounts.filter((a) => !a.isArchived);
  const gone = accounts.find((a) => a.isArchived && (a.id === ref || same(a.name, ref)));
  if (gone && !active.some((a) => same(a.name, ref))) {
    throw new ValidationError(`The account "${gone.name}" is deleted. The user can restore it in the Lumi app: Settings, Archive.`);
  }
  const a = pick(active, ref, "account");
  return { id: String(a.id), name: String(a.name), currency: String(a.currency || "USD") };
}

/**
 * The given account, else the default one: first in the user's order, ties by
 * id (the app's pickDefaultAccountId). Undefined when none is synced yet; the
 * phone then puts the record on the Main account.
 */
function accountOrDefault(accounts: Doc[], ref: string | undefined): AccountRef | undefined {
  if (ref) return pickAccount(accounts, ref);
  const active = accounts.filter((a) => !a.isArchived);
  if (active.length === 0) return undefined;
  const first = active.reduce((b, a) => {
    const d = (Number(a.order) || 0) - (Number(b.order) || 0);
    return d < 0 || (d === 0 && String(a.id) < String(b.id)) ? a : b;
  });
  return { id: String(first.id), name: String(first.name), currency: String(first.currency || "USD") };
}

function currencyOr(given: string | undefined, account: AccountRef | undefined): string {
  if (given) return checkCurrency(given);
  if (account) return account.currency;
  throw new ValidationError('No account is synced yet, so the currency is unknown. Pass "currency".');
}

/** System categories: the app writes them itself, the user cannot select them. */
const SYSTEM_CATEGORIES = new Set(["savings_deposit", "savings_withdrawal", "balance_adjustment"]);
export const EXPENSE_CATEGORIES = DEFAULT_EXPENSE_CATEGORIES.filter((c) => !SYSTEM_CATEGORIES.has(c.id));
export const INCOME_CATEGORIES = DEFAULT_INCOME_CATEGORIES.filter((c) => !SYSTEM_CATEGORIES.has(c.id));

/** The category object the app embeds in a record. Custom categories exist for expenses only. */
function pickCategory(kind: "expense" | "income", custom: Doc[], ref: string): Doc {
  const builtIn: Doc[] = (kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((c) => ({ ...c }));
  const own = custom
    .filter((c) => !builtIn.some((b) => b.id === c.id))
    .map((c) => ({ id: c.id, name: c.name, icon: c.icon ?? "📦", color: c.color ?? "#808080", isCustom: true }));
  return pick(kind === "expense" ? [...builtIn, ...own] : builtIn, ref, `${kind} category`);
}

// ── Expenses and income ─────────────────────────────────────────────────────

export async function createTransactions(env: WriteEnv, input: TransactionsInput) {
  return write(env, input.transactions.length, async (tx) => {
    const accounts = await tx.read("accounts");
    const custom = await tx.read("categories");
    const problems: string[] = [];
    const ready = input.transactions.flatMap((t, i) => {
      try {
        const account = accountOrDefault(accounts, t.account);
        const currency = currencyOr(t.currency, account);
        checkAmount(t.amount, currency, t.type === "expense" ? LIMIT_EXPENSE : LIMIT_INCOME);
        const category = pickCategory(t.type, custom, t.category);
        const date = pastDate(env, t.date, input.timezone);
        if (t.type === "income" && !t.title) throw new ValidationError('Income needs a "title" (the source, for example the employer).');
        if (t.type === "expense" && t.note) throw new ValidationError('Lumi has no notes on expenses. Use "title" or "tags".');
        return [{ ...t, index: i, account, currency, category, date, day: dayIn(date, input.timezone) }];
      } catch (error) {
        if (!(error instanceof ValidationError)) throw error;
        problems.push(`#${i + 1}: ${error.message}`);
        return [];
      }
    });
    if (problems.length) throw new ValidationError(problems.join("\n"));

    if (!input.allowDuplicates) {
      const key = (type: string, day: string, amount: unknown, currency: unknown, title: unknown) =>
        [type, day, round2(Number(amount)), currency, String(title ?? "").trim().toLowerCase()].join("|");
      const seen = new Set<string>();
      const loaded = new Set<string>();
      for (const t of ready) {
        const slot = `${t.type}|${t.day}`;
        if (loaded.has(slot)) continue;
        loaded.add(slot);
        const start = Date.parse(`${t.day}T00:00:00Z`);
        const docs = await tx.between(
          t.type === "expense" ? "receipts" : "incomes",
          new Date(start - 14 * 3_600_000),
          new Date(start + 38 * 3_600_000),
        );
        for (const d of docs) {
          const day = dayIn((d.date as Timestamp).toDate(), input.timezone);
          seen.add(key(t.type, day, d.total ?? d.amount, d.currency, d.merchant ?? d.source));
        }
      }
      for (const t of ready) {
        const k = key(t.type, t.day, t.amount, t.currency, t.title);
        if (seen.has(k)) {
          problems.push(`#${t.index + 1}: possible duplicate: ${t.day}, ${t.title ?? t.category.name}, ${t.amount} ${t.currency}`);
        }
        seen.add(k);
      }
      if (problems.length) {
        throw new ValidationError(
          `${problems.join("\n")}\nAsk the user. If these are separate transactions, send the request again with allowDuplicates: true.`,
        );
      }
    }

    return {
      created: ready.map((t) => {
        const id = plainId();
        const common = {
          date: Timestamp.fromDate(t.date),
          currency: t.currency,
          category: t.category,
          accountId: t.account?.id,
          tags: t.tags?.length ? [...new Set(t.tags)] : undefined,
          isImpulsive: false,
        };
        if (t.type === "expense") {
          tx.create("receipts", id, {
            ...common, merchant: t.title ?? "", total: t.amount, items: [], createdVia: "mcp", categorySource: "ai",
          });
        } else {
          tx.create("incomes", id, { ...common, source: t.title, amount: t.amount, description: t.note });
        }
        return {
          id, type: t.type, date: t.day, title: t.title, category: t.category.name, amount: t.amount, currency: t.currency,
          account: t.account?.name ?? "Main",
        };
      }),
    };
  });
}

// ── Recurring payments ──────────────────────────────────────────────────────

const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

/** First payment strictly after today; a short month uses its last day (the app's nextRecurringDate). */
export function nextPayment(frequency: "monthly" | "yearly", day: number, month: number | undefined, today: string): string {
  const [y, m] = today.split("-").map(Number);
  const at = (year: number, month0: number) => {
    const first = new Date(Date.UTC(year, month0, 1));
    const yy = first.getUTCFullYear();
    const mm = first.getUTCMonth();
    return new Date(Date.UTC(yy, mm, Math.min(day, daysInMonth(yy, mm)))).toISOString().slice(0, 10);
  };
  const month0 = frequency === "monthly" ? m - 1 : (month ?? m) - 1;
  const candidate = at(y, month0);
  if (candidate > today) return candidate;
  return frequency === "monthly" ? at(y, month0 + 1) : at(y + 1, month0);
}

export async function createRecurringPayment(env: WriteEnv, input: RecurringInput) {
  checkTimezone(input.timezone);
  if (input.frequency === "yearly" && !input.month) throw new ValidationError('A yearly payment needs "month" (1-12).');
  if (input.frequency === "monthly" && input.month) throw new ValidationError('"month" is only for yearly payments.');
  if (input.month && input.day > daysInMonth(2024, input.month - 1)) {
    throw new ValidationError(`Month ${input.month} does not have a day ${input.day}.`);
  }
  return write(env, 1, async (tx) => {
    const account = accountOrDefault(await tx.read("accounts"), input.account);
    const currency = currencyOr(input.currency, account);
    checkAmount(input.amount, currency, input.type === "expense" ? LIMIT_EXPENSE : LIMIT_INCOME);
    const category = pickCategory(input.type, await tx.read("categories"), input.category);
    const existing = (await tx.read("recurringTemplates")).find(
      (r) => r.isActive !== false && (r.kind ?? "expense") === input.type && same(r.name, input.name),
    );
    if (existing) {
      throw new ValidationError(`The recurring ${input.type} "${existing.name}" already exists (${existing.amount} ${existing.currency}). The user can change it in the Lumi app.`);
    }
    const id = plainId();
    tx.create("recurringTemplates", id, {
      kind: input.type, name: input.name, amount: input.amount, currency, category, accountId: account?.id,
      frequency: input.frequency, day: input.day, month: input.month,
      anchorCreatedAt: Timestamp.fromDate(env.now), isActive: true,
    });
    return {
      created: {
        id, type: input.type, name: input.name, amount: input.amount, currency, category: category.name, account: account?.name ?? "Main",
        frequency: input.frequency, nextPayment: nextPayment(input.frequency, input.day, input.month, dayIn(env.now, input.timezone)),
      },
    };
  });
}

// ── Accounts, transfers, categories, budgets ────────────────────────────────

export async function createAccount(env: WriteEnv, input: AccountInput) {
  const currency = checkCurrency(input.currency);
  checkAmount(input.initialBalance, currency, LIMIT_OTHER, "initialBalance");
  return write(env, 1, async (tx) => {
    const accounts = await tx.read("accounts");
    if (accounts.some((a) => !a.isArchived && same(a.name, input.name))) {
      throw new ValidationError(`An account named "${input.name}" already exists.`);
    }
    const id = prefixedId("account");
    tx.create("accounts", id, {
      name: input.name, icon: input.icon, color: input.color, currency, initialBalance: input.initialBalance,
      order: accounts.reduce((m, a) => Math.max(m, Number(a.order) || 0), -1) + 1,
      isArchived: false,
    });
    return { created: { id, name: input.name, currency, initialBalance: input.initialBalance } };
  });
}

export async function createTransfer(env: WriteEnv, input: TransferInput) {
  const date = pastDate(env, input.date, input.timezone);
  return write(env, 1, async (tx) => {
    const accounts = await tx.read("accounts");
    const from = pickAccount(accounts, input.fromAccount);
    const to = pickAccount(accounts, input.toAccount);
    if (from.id === to.id) throw new ValidationError("The two accounts must be different.");
    checkAmount(input.amount, from.currency, LIMIT_OTHER);
    const foreign = from.currency !== to.currency;
    if (!foreign && input.toAmount !== undefined && input.toAmount !== input.amount) {
      throw new ValidationError(`Both accounts are in ${from.currency}, so "toAmount" must be equal to "amount". Record a fee as a separate expense.`);
    }
    const toAmount = foreign ? input.toAmount ?? round2(convert(env, input.amount, from.currency, to.currency)) : undefined;
    if (toAmount !== undefined) {
      if (toAmount <= 0) throw new ValidationError("The received amount rounds to 0. Use a larger amount.");
      checkAmount(toAmount, to.currency, LIMIT_OTHER, "toAmount");
    }
    const id = prefixedId("transfer");
    tx.create("transfers", id, {
      fromAccountId: from.id, toAccountId: to.id, amount: input.amount, currency: from.currency,
      toAmount, toCurrency: foreign ? to.currency : undefined,
      date: Timestamp.fromDate(date), note: input.note,
    });
    return {
      created: {
        id, from: from.name, to: to.name, date: dayIn(date, input.timezone),
        sent: `${input.amount} ${from.currency}`, received: `${toAmount ?? input.amount} ${to.currency}`,
      },
    };
  });
}

export async function createCategory(env: WriteEnv, input: CategoryInput) {
  return write(env, 1, async (tx) => {
    const taken = [...EXPENSE_CATEGORIES, ...(await tx.read("categories"))].find((c) => same(c.name, input.name));
    if (taken) throw new ValidationError(`The category "${taken.name}" already exists (id: ${taken.id}).`);
    const id = prefixedId("custom");
    tx.create("categories", id, { name: input.name, icon: input.icon, color: input.color, isCustom: true });
    return { created: { id, name: input.name, icon: input.icon } };
  });
}

export async function createBudget(env: WriteEnv, input: BudgetInput) {
  return write(env, 1, async (tx) => {
    const category = pickCategory("expense", await tx.read("categories"), input.category);
    const currency = currencyOr(input.currency, accountOrDefault(await tx.read("accounts"), undefined));
    checkAmount(input.amount, currency, LIMIT_OTHER);
    const thisMonth = env.now.getUTCFullYear() * 12 + env.now.getUTCMonth();
    const existing = (await tx.read("budgets")).find((b) => {
      if (b.categoryId !== category.id || (b.period ?? "monthly") !== "monthly") return false;
      const end = b.recurringEndDate as Timestamp | null | undefined;
      if (b.isRecurring) return !end || end.toDate() >= env.now;
      return typeof b.month !== "number" || typeof b.year !== "number" || b.year * 12 + b.month >= thisMonth;
    });
    if (existing) {
      throw new ValidationError(`The category "${category.name}" already has a monthly budget: ${existing.amount} ${existing.currency}. The user can change it in the Lumi app.`);
    }
    const id = plainId();
    // Same shape as the app's budget form: no month/year = every month from now on.
    tx.create("budgets", id, {
      categoryId: category.id, amount: input.amount, currency, period: "monthly", isRecurring: false, recurringEndDate: null,
    });
    return { created: { id, category: category.name, amount: input.amount, currency, period: "monthly" } };
  });
}

// ── Savings goals ───────────────────────────────────────────────────────────

// Copy of SAVINGS_CATEGORY_ICONS / _COLORS in money-tracker/src/types/savings.ts.
const GOAL_STYLE: Record<GoalInput["category"], { icon: string; color: string }> = {
  emergency: { icon: "🆘", color: "#F87171" },
  vacation: { icon: "✈️", color: "#06B6D4" },
  purchase: { icon: "🛒", color: "#A78BFA" },
  investment: { icon: "📈", color: "#34D399" },
  education: { icon: "🎓", color: "#6C63FF" },
  home: { icon: "🏠", color: "#F59E0B" },
  retirement: { icon: "🌅", color: "#A78BFA" },
  gift: { icon: "🎁", color: "#EC4899" },
  custom: { icon: "🎯", color: "#6C63FF" },
};

export async function createSavingsGoal(env: WriteEnv, input: GoalInput) {
  const deadline = input.deadline ? futureDate(env, input.deadline, input.timezone, "The deadline") : undefined;
  return write(env, 1, async (tx) => {
    const currency = currencyOr(input.currency, accountOrDefault(await tx.read("accounts"), undefined));
    if (input.targetAmount !== undefined) checkAmount(input.targetAmount, currency, LIMIT_OTHER, "targetAmount");
    if ((await tx.read("savingsGoals")).some((g) => !g.isCompleted && same(g.name, input.name))) {
      throw new ValidationError(`An active savings goal named "${input.name}" already exists.`);
    }
    const id = plainId();
    tx.create("savingsGoals", id, {
      name: input.name, description: input.description, targetAmount: input.targetAmount, currentAmount: 0, currency,
      ...GOAL_STYLE[input.category], photo: null, category: input.category, priority: input.priority,
      deadline: deadline ? Timestamp.fromDate(deadline) : null,
      contributions: [], currentStreak: 0, longestStreak: 0, lastContributionDate: null, milestonesReached: [],
      isCompleted: false, completedAt: null,
    });
    return { created: { id, name: input.name, targetAmount: input.targetAmount ?? null, currency, deadline: input.deadline ?? null } };
  });
}

// services.savings.recordTitle / withdrawalDescription in the app's locales:
// the app stores these texts in the record, in the user's language.
const GOAL_TEXT: Record<string, [title: (n: string) => string, withdrawal: (n: string) => string]> = {
  en: [(n) => `Savings: ${n}`, (n) => `Withdrawal from “${n}”`],
  ru: [(n) => `Накопления: ${n}`, (n) => `Снятие из «${n}»`],
  uk: [(n) => `Заощадження: ${n}`, (n) => `Зняття з «${n}»`],
  de: [(n) => `Sparen: ${n}`, (n) => `Entnahme aus „${n}“`],
  es: [(n) => `Ahorro: ${n}`, (n) => `Retiro de «${n}»`],
  it: [(n) => `Risparmi: ${n}`, (n) => `Prelievo da «${n}»`],
  ja: [(n) => `貯金: ${n}`, (n) => `「${n}」からの引き出し`],
  ka: [(n) => `დანაზოგი: ${n}`, (n) => `გატანა „${n}“-დან`],
  pl: [(n) => `Oszczędności: ${n}`, (n) => `Wypłata z „${n}”`],
  ro: [(n) => `Economii: ${n}`, (n) => `Retragere din „${n}”`],
  vi: [(n) => `Tiết kiệm: ${n}`, (n) => `Rút tiền từ “${n}”`],
};

/** Mirrors savingsService.addContribution + createSavingsTransaction. */
export async function addSavingsContribution(env: WriteEnv, input: ContributionInput) {
  checkTimezone(input.timezone);
  const { now } = env;
  return write(env, 1, async (tx) => {
    const goals = await tx.read("savingsGoals");
    const goal = pick(goals, input.goal, "savings goal");
    const account = accountOrDefault(await tx.read("accounts"), input.account);
    const goalCurrency = String(goal.currency || "USD");
    const currency = input.currency ? checkCurrency(input.currency) : goalCurrency;
    checkAmount(input.amount, currency, LIMIT_OTHER);
    const inGoal = convert(env, input.amount, currency, goalCurrency);
    const before = Number(goal.currentAmount) || 0;
    const deposit = input.type === "deposit";
    if (!deposit && inGoal > before + EPS) {
      throw new ValidationError(`The goal "${goal.name}" holds only ${round2(before)} ${goalCurrency}.`);
    }
    const locale = String((await tx.read("pushTokens"))[0]?.locale ?? "en").slice(0, 2);
    const [title, withdrawal] = GOAL_TEXT[locale] ?? GOAL_TEXT.en;

    const contributionId = plainId();
    const after = Math.max(0, before + (deposit ? inGoal : -inGoal));
    const date = Timestamp.fromDate(now);
    const foreign = currency !== goalCurrency;
    const target = Number(goal.targetAmount) || 0;
    const percentage = target > 0 ? (after / target) * 100 : 0;
    const reached = new Set((goal.milestonesReached as number[] | undefined) ?? []);
    for (const step of [25, 50, 75, 100]) if (percentage >= step) reached.add(step);

    const patch: Doc = {
      currentAmount: after,
      contributions: [
        ...((goal.contributions as Doc[] | undefined) ?? []),
        stripUndefined({
          id: contributionId, goalId: goal.id, type: input.type, amount: input.amount, currency, date, note: input.note,
          convertedAmount: foreign ? inGoal : undefined, conversionRate: foreign ? inGoal / input.amount : undefined, accountId: account?.id,
        }),
      ],
      milestonesReached: [...reached],
    };
    if (percentage >= 100 && !goal.isCompleted) Object.assign(patch, { isCompleted: true, completedAt: date });
    if (deposit) {
      const last = goal.lastContributionDate as Timestamp | null | undefined;
      const gap = last
        ? Math.round((Date.parse(dayIn(now, input.timezone)) - Date.parse(dayIn(last.toDate(), input.timezone))) / 86_400_000)
        : null;
      const streak = Number(goal.currentStreak) || 0;
      patch.currentStreak = gap === 0 ? streak : gap === 1 ? streak + 1 : 1;
      patch.longestStreak = Math.max(Number(goal.longestStreak) || 0, patch.currentStreak as number);
      patch.lastContributionDate = date;
    } else {
      patch.currentStreak = 0;
    }
    tx.update("savingsGoals", String(goal.id), patch);

    // The money leaves (or returns to) an account: the app keeps a record for it.
    const name = String(goal.name);
    const record = {
      date, currency, accountId: account?.id, savingsGoalId: goal.id, savingsContributionId: contributionId, isImpulsive: false,
    };
    if (deposit) {
      const category = DEFAULT_EXPENSE_CATEGORIES.find((c) => c.id === "savings_deposit")!;
      tx.create("receipts", plainId(), { ...record, merchant: title(name), total: input.amount, category: { ...category }, items: [], createdVia: "mcp" });
    } else {
      const category = DEFAULT_INCOME_CATEGORIES.find((c) => c.id === "savings_withdrawal")!;
      tx.create("incomes", plainId(), {
        ...record, source: title(name), amount: input.amount, category: { ...category }, description: input.note ?? withdrawal(name),
      });
    }
    return {
      created: {
        id: contributionId, goal: name, type: input.type, amount: input.amount, currency, account: account?.name ?? "Main",
        goalSaved: round2(after), goalCurrency, goalCompleted: !!goal.isCompleted || percentage >= 100,
      },
    };
  });
}

// ── Debts ───────────────────────────────────────────────────────────────────

/** `amount` in every currency Lumi can show, at today's rate, so the debt does not drift. */
function freeze(env: WriteEnv, amount: number, currency: string): Record<string, number> | undefined {
  if (!env.rates[currency]) return undefined;
  const map: Record<string, number> = {};
  for (const code of Object.keys(CURRENCIES)) {
    if (code !== currency && env.rates[code]) map[code] = convert(env, amount, currency, code);
  }
  return map;
}

/** One cash movement of a debt (debtService.cashEntry). No account = no balance changes. */
function cashEntry(env: WriteEnv, base: Doc & { amount: number }, currency: string, account: AccountRef | undefined): Doc {
  if (!account) return stripUndefined(base);
  const accountAmount = account.currency === currency ? base.amount : round2(convert(env, base.amount, currency, account.currency));
  const frozen = freeze(env, accountAmount, account.currency);
  return stripUndefined({
    ...base,
    accountId: account.id,
    accountAmount,
    accountCurrency: account.currency,
    convertedAmounts: frozen,
    // basisOf() in the app's rateSnapshot: a map is read only while this matches.
    snapshotBasis: frozen ? `${Math.round(accountAmount * 1e6) / 1e6}|${account.currency}` : undefined,
  });
}

function needAccount(accounts: Doc[], ref: string | undefined): AccountRef {
  const account = accountOrDefault(accounts, ref);
  if (!account) throw new ValidationError("No account is synced yet. The user must open the Lumi app first.");
  return account;
}

export async function createDebt(env: WriteEnv, input: DebtInput) {
  const date = pastDate(env, input.date, input.timezone);
  const due = input.dueDate ? futureDate(env, input.dueDate, input.timezone, "The due date") : undefined;
  if (!input.changeBalance && input.account) {
    throw new ValidationError('"account" has no effect when changeBalance is false. Remove one of them.');
  }
  return write(env, 1, async (tx) => {
    const accounts = await tx.read("accounts");
    const account = input.changeBalance ? needAccount(accounts, input.account) : undefined;
    const currency = currencyOr(input.currency, account ?? accountOrDefault(accounts, undefined));
    const amount = round2(input.amount);
    if (amount <= 0) throw new ValidationError("The amount rounds to 0.");
    checkAmount(amount, currency, LIMIT_OTHER);
    if (!input.allowDuplicates) {
      const twin = (await tx.read("debts")).find(
        (d) => d.status === "open" && d.direction === input.direction && same(d.person, input.person) && d.amount === amount && d.currency === currency,
      );
      if (twin) {
        throw new ValidationError(`An open debt with the same person and amount already exists: ${twin.person}, ${amount} ${currency}. If this is another debt, send the request again with allowDuplicates: true.`);
      }
    }
    const id = prefixedId("debt");
    tx.create("debts", id, {
      direction: input.direction, person: input.person, currency, amount, amountConverted: freeze(env, amount, currency),
      dueDate: due?.toISOString(), note: input.note,
      entries: [cashEntry(env, { id: prefixedId("debtentry"), kind: "open", amount, date: date.toISOString() }, currency, account)],
      status: "open",
    });
    return {
      created: {
        id, direction: input.direction, person: input.person, amount, currency, dueDate: input.dueDate ?? null,
        account: account?.name ?? null, balanceChanged: !!account,
      },
    };
  });
}

export async function addDebtPayment(env: WriteEnv, input: DebtPaymentInput) {
  const date = pastDate(env, input.date, input.timezone);
  return write(env, 1, async (tx) => {
    const debt = await tx.get("debts", input.debtId);
    if (!debt) throw new ValidationError(`There is no debt with the id "${input.debtId}". Get the id from get_debts.`);
    if (debt.status !== "open") throw new ValidationError(`The debt with ${debt.person} is already ${debt.status}.`);
    const entries = (debt.entries as Doc[] | undefined) ?? [];
    const paid = entries.filter((e) => e.kind !== "open").reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const remaining = Math.max(0, round2(Number(debt.amount) - paid));
    const currency = String(debt.currency || "USD");
    const amount = round2(input.amount);
    if (amount <= 0) throw new ValidationError("The amount rounds to 0.");
    if (amount > remaining + EPS) throw new ValidationError(`Only ${remaining} ${currency} of this debt is open.`);
    const account = needAccount(await tx.read("accounts"), input.account);
    const left = round2(remaining - amount);
    const id = prefixedId("debtentry");
    tx.update("debts", input.debtId, {
      entries: [...entries, cashEntry(env, { id, kind: "payment", amount, date: date.toISOString(), note: input.note }, currency, account)],
      status: left <= EPS ? "closed" : "open",
    });
    return {
      created: { id, person: debt.person, amount, currency, account: account.name, remaining: left, debtStatus: left <= EPS ? "closed" : "open" },
    };
  });
}
