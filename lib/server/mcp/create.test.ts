// Run: npm run test:mcp
// A real MCP client talks to the real server and OAuth code; only Firestore is
// replaced by an in-memory copy that keeps the rules that matter here (reads
// before writes, no undefined values, create() fails on an existing document).
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { beforeEach, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { adminDb } from "../firebaseAdmin";
import { MAX_RECORDS_PER_DAY, nextPayment } from "./create";
import { dropStaleUserData } from "./data";
import * as oauth from "./oauth";
import { createLumiMcpServer } from "./server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

// ── In-memory Firestore ─────────────────────────────────────────────────────

const docs = new Map<string, Doc>();
const isPlain = (v: unknown): v is Doc => !!v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype;

function clean(value: unknown, path = ""): unknown {
  if (value === undefined) throw new Error(`Firestore: undefined at ${path}`);
  if (value instanceof FieldValue) return Timestamp.now();
  if (Array.isArray(value)) return value.map((v, i) => clean(v, `${path}[${i}]`));
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, `${path}.${k}`)]));
  return value;
}
const put = (path: string, data: Doc, merge = false) => void docs.set(path, { ...(merge ? docs.get(path) : {}), ...(clean(data) as Doc) });
const snap = (path: string) => ({ id: path.split("/").pop()!, exists: docs.has(path), data: () => docs.get(path) });

const docRef = (path: string): Doc => ({
  path,
  collection: (name: string) => collRef(`${path}/${name}`),
  get: async () => snap(path),
  set: async (d: Doc, o?: Doc) => put(path, d, o?.merge),
  delete: async () => void docs.delete(path),
});
const collRef = (path: string, filters: [string, string, Timestamp][] = []): Doc => ({
  doc: (id: string) => docRef(`${path}/${id}`),
  where: (f: string, op: string, v: Timestamp) => collRef(path, [...filters, [f, op, v]]),
  get: async () => ({
    docs: [...docs.keys()]
      .filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes("/"))
      .filter((k) => filters.every(([f, op, v]) => {
        const at = docs.get(k)![f].toMillis();
        return op === ">=" ? at >= v.toMillis() : at < v.toMillis();
      }))
      .map(snap),
  }),
});
const writer = (writes: (() => void)[]) => ({
  create: (r: Doc, d: Doc) => {
    const data = clean(d) as Doc;
    writes.push(() => {
      if (docs.has(r.path)) throw new Error(`ALREADY_EXISTS ${r.path}`);
      docs.set(r.path, data);
    });
  },
  set: (r: Doc, d: Doc, o?: Doc) => void writes.push(() => put(r.path, d, o?.merge)),
  update: (r: Doc, d: Doc) => void writes.push(() => {
    if (!docs.has(r.path)) throw new Error(`NOT_FOUND ${r.path}`);
    put(r.path, d, true);
  }),
  delete: (r: Doc) => void writes.push(() => docs.delete(r.path)),
});

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: "test", client_email: "t@test.iam.gserviceaccount.com", private_key: privateKey });
Object.assign(adminDb(), {
  collection: (name: string) => collRef(name),
  batch: () => {
    const writes: (() => void)[] = [];
    return { ...writer(writes), commit: async () => writes.forEach((w) => w()) };
  },
  runTransaction: async (fn: (t: Doc) => Promise<unknown>) => {
    const writes: (() => void)[] = [];
    const result = await fn({
      get: async (r: Doc) => {
        if (writes.length) throw new Error("Firestore: all reads must come before writes");
        return r.get();
      },
      ...writer(writes),
    });
    writes.forEach((w) => w());
    return result;
  },
});
globalThis.fetch = async () => { throw new Error("offline"); }; // static exchange rates

// ── Helpers ─────────────────────────────────────────────────────────────────

const U = "users/u1";
const under = (name: string) => [...docs.entries()].filter(([k]) => k.startsWith(`${U}/${name}/`)).map(([, d]) => d);
const only = (name: string) => {
  const list = under(name);
  assert.equal(list.length, 1, `${name}: ${list.length} documents`);
  return list[0];
};
const day = (shift = 0) => new Date(Date.now() + shift * 86_400_000).toISOString().slice(0, 10);

beforeEach(() => {
  docs.clear();
  dropStaleUserData("u1");
  const at = Timestamp.now();
  put("mcpGrants/g1", { uid: "u1", scopes: ["finance.read", "finance.write"] });
  const account = (id: string, name: string, currency: string, order: number, extra = {}) =>
    put(`${U}/accounts/${id}`, { id, name, currency, order, initialBalance: 1000, isArchived: false, createdAt: at, updatedAt: at, ...extra });
  account("account_main", "Main", "EUR", 0);
  account("a_usd", "Dollar card", "USD", 1);
  account("a_old", "Old card", "EUR", 2, { isArchived: true });
  put(`${U}/categories/custom_1`, { id: "custom_1", name: "Кофе с собой", icon: "☕", color: "#F59E0B", isCustom: true });
});

async function connect(scopes = ["finance.read", "finance.write"], premium = true) {
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createLumiMcpServer({ uid: "u1", grantId: "g1", scopes }, premium).connect(a);
  await client.connect(b);
  return client;
}
async function call(name: string, args: Doc, client?: Client): Promise<{ error?: string; body: Doc; raw: Doc }> {
  const raw = (await (client ?? (await connect())).callTool({ name, arguments: args })) as Doc;
  const text = raw.content[0].text as string;
  return raw.isError ? { error: text, body: {}, raw } : { body: JSON.parse(text), raw };
}
async function rejects(name: string, args: Doc, pattern: RegExp) {
  const before = JSON.stringify([...docs]);
  const { error } = await call(name, args);
  assert.ok(error, `${name} accepted ${JSON.stringify(args)}`);
  assert.match(error, pattern);
  assert.equal(JSON.stringify([...docs]), before, "a rejected request must not write");
}
const expense = (over: Doc = {}) => ({ type: "expense", amount: 12.5, category: "groceries", title: "Corner shop", ...over });

// ── Access ──────────────────────────────────────────────────────────────────

test("the tool list is valid and marks the create tools", async () => {
  const { tools } = await (await connect()).listTools();
  assert.equal(tools.length, 20);
  const writes = tools.filter((t) => !t.annotations?.readOnlyHint);
  assert.equal(writes.length, 10);
  for (const t of writes) {
    assert.equal(t.inputSchema.additionalProperties, false, t.name);
    assert.ok(Object.keys(t.inputSchema.properties ?? {}).length > 0, t.name);
  }
});

test("read-only and free connections cannot write", async () => {
  const readOnly = await call("create_transactions", { transactions: [expense()] }, await connect(["finance.read"]));
  assert.match(readOnly.error!, /read access only/);
  assert.match(readOnly.raw._meta["mcp/www_authenticate"][0], /insufficient_scope.*finance\.write/);
  assert.match((await call("create_transactions", { transactions: [expense()] }, await connect(undefined, false))).error!, /Premium accounts only/);
  assert.equal(under("receipts").length, 0);
});

test("OAuth: the user's choice sets the scope, old tokens stay read-only", async () => {
  const verifier = "v".repeat(50);
  const reg = await oauth.registerClient({ redirect_uris: ["https://claude.ai/cb"], client_name: "Claude" });
  const params = (scope?: string) => ({
    clientId: reg.client_id as string, redirectUri: "https://claude.ai/cb", codeChallengeMethod: "S256", scope,
    codeChallenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const login = async (allowWrite: boolean, scope?: string) => {
    const client = await oauth.validateAuthorizeRequest(params(scope));
    const code = await oauth.createAuthorizationCode("u1", params(scope), client, allowWrite);
    return oauth.exchangeToken(new URLSearchParams({
      grant_type: "authorization_code", code, code_verifier: verifier, client_id: params().clientId, redirect_uri: params().redirectUri,
    }));
  };
  const scopes = async (t: string) => (await oauth.verifyAccessToken(t))?.scopes;

  const full = await login(true, "finance.read finance.write");
  assert.deepEqual(await scopes(full.access_token), ["finance.read", "finance.write"]);
  const refreshed = await oauth.exchangeToken(new URLSearchParams({ grant_type: "refresh_token", refresh_token: full.refresh_token }));
  assert.equal(refreshed.scope, "finance.read finance.write");

  const narrow = await login(false, "finance.read finance.write");
  assert.equal(narrow.scope, "finance.read");
  assert.deepEqual(await scopes(refreshed.access_token), ["finance.read"], "a newer read-only approval limits older tokens");
  assert.equal((await login(true, "finance.read")).scope, "finance.read", "never more than the client asked for");
  await assert.rejects(oauth.validateAuthorizeRequest(params("finance.admin")));

  // A token issued before this release has no scopes field.
  const upgraded = await login(true);
  for (const [k, d] of docs) if (k.startsWith("mcpOAuthTokens/")) delete d.scopes;
  assert.deepEqual(await scopes(upgraded.access_token), ["finance.read"]);
});

test("the daily limit stops a loop", async () => {
  put("mcpGrants/g1", { writeDay: day(), writeCount: MAX_RECORDS_PER_DAY - 1 }, true);
  await rejects("create_transactions", { transactions: [expense(), expense({ amount: 3 })] }, /Daily limit/);
  assert.equal((await call("create_transactions", { transactions: [expense()] })).error, undefined);
  put("mcpGrants/g1", { writeDay: day(-1) }, true);
  assert.equal((await call("create_transactions", { transactions: [expense({ amount: 4 })] })).error, undefined);
  assert.equal(docs.get("mcpGrants/g1")!.writeCount, 1);
});

// ── Transactions ────────────────────────────────────────────────────────────

test("an expense gets the shape the app reads, and shows up in the read tools", async () => {
  const client = await connect();
  const { body, error } = await call("create_transactions", { transactions: [expense({ date: day(), tags: ["food"] })] }, client);
  assert.equal(error, undefined);
  assert.equal(body.created[0].account, "Main");
  const r = only("receipts");
  assert.equal(r.id, body.created[0].id);
  assert.equal(r.total, 12.5);
  assert.equal(r.currency, "EUR");
  assert.equal(r.accountId, "account_main");
  assert.deepEqual(r.category, { id: "groceries", name: "Groceries", icon: "🛒", color: "#84CC16" });
  assert.ok(r.date instanceof Timestamp && r.updatedAt instanceof Timestamp && r.createdAt instanceof Timestamp);
  assert.equal(r.date.toDate().toISOString().slice(0, 10), day());
  const accounts = (await call("get_accounts", {}, client)).body.accounts;
  assert.equal(accounts.find((a: Doc) => a.id === "account_main").balance, 987.5);
});

test("income, custom category by name, account by name", async () => {
  await call("create_transactions", { transactions: [
    { type: "income", amount: 3000, category: "salary", title: "ACME", note: "December", account: "dollar CARD" },
    expense({ category: "кофе с собой" }),
  ] });
  const i = only("incomes");
  assert.equal(i.source, "ACME");
  assert.equal(i.amount, 3000);
  assert.equal(i.currency, "USD");
  assert.equal(i.accountId, "a_usd");
  assert.equal(only("receipts").category.id, "custom_1");
});

test("transactions: bad input is rejected and nothing is saved", async () => {
  const one = (over: Doc) => ({ transactions: [expense(over)] });
  const cases: [Doc, RegExp][] = [
    [one({ amount: 0 }), /amount/], [one({ amount: -5 }), /amount/], [one({ amount: "12" }), /amount/],
    [one({ amount: 1.23456 }), /decimal/], [one({ amount: 1_000_001 }), /too large/],
    [one({ currency: "XXX" }), /does not support/], [one({ currency: "EURO" }), /ISO 4217/],
    [one({ date: "2026-02-30" }), /does not exist/], [one({ date: day(3) }), /future/], [one({ date: "2019-12-31" }), /too early/],
    [one({ date: "28.12.2026" }), /YYYY-MM-DD/],
    [one({ category: "nope" }), /Available: Food & Dining \(id: food\)/], [one({ category: "savings_deposit" }), /no expense category/],
    [one({ category: "salary" }), /no expense category/],
    [one({ account: "Old card" }), /is deleted/], [one({ account: "Nope" }), /Available: Main/],
    [one({ title: "x" }), /title/], [one({ title: "a\nb" }), /control/], [one({ title: "y".repeat(101) }), /title/],
    [one({ note: "hi" }), /no notes on expenses/], [one({ merchant: "Typo" }), /merchant/],
    [{ transactions: [{ type: "income", amount: 5, category: "salary" }] }, /needs a "title"/],
    [{ transactions: [] }, /transactions/], [{ transactions: Array.from({ length: 51 }, () => expense()) }, /transactions/],
    [{ transactions: [expense({ date: day() })], timezone: "Mars/Base" }, /Unknown timezone/],
    [{ transactions: [expense(), expense({ amount: 7, category: "nope" })] }, /#2: There is no expense category/],
  ];
  for (const [args, pattern] of cases) await rejects("create_transactions", args, pattern);
});

test("duplicates are reported, and allowed after confirmation", async () => {
  await call("create_transactions", { transactions: [expense({ date: day(-2) })] });
  await rejects("create_transactions", { transactions: [expense({ date: day(-2), title: "corner SHOP" })] }, /#1: possible duplicate/);
  await rejects("create_transactions", { transactions: [expense(), expense()] }, /#2: possible duplicate/);
  assert.equal((await call("create_transactions", { transactions: [expense({ date: day(-3) })] })).error, undefined);
  assert.equal((await call("create_transactions", { transactions: [expense({ date: day(-2) })], allowDuplicates: true })).error, undefined);
  assert.equal(under("receipts").length, 3);
});

test("the date stays on the user's calendar day", async () => {
  for (const timezone of ["Asia/Tokyo", "America/Los_Angeles", "Pacific/Kiritimati", undefined]) {
    docs.forEach((_, k) => k.includes("/receipts/") && docs.delete(k));
    const { body } = await call("create_transactions", { transactions: [expense({ date: "2026-03-08" })], timezone });
    const local = new Intl.DateTimeFormat("en-CA", { timeZone: timezone ?? "UTC" }).format(only("receipts").date.toDate());
    assert.equal(local, "2026-03-08", timezone);
    assert.equal(body.created[0].date, "2026-03-08");
  }
});

test("a user with no synced account must name the currency", async () => {
  for (const k of [...docs.keys()]) if (k.includes("/accounts/")) docs.delete(k);
  await rejects("create_transactions", { transactions: [expense()] }, /Pass "currency"/);
  assert.equal((await call("create_transactions", { transactions: [expense({ currency: "pln" })] })).error, undefined);
  assert.equal(only("receipts").currency, "PLN");
  assert.equal("accountId" in only("receipts"), false); // the phone puts it on Main
});

// ── The other tools ─────────────────────────────────────────────────────────

test("recurring payment", async () => {
  const rent = { type: "expense", name: "Rent", amount: 700, category: "rent", frequency: "monthly", day: 31 };
  assert.equal((await call("create_recurring_payment", rent)).error, undefined);
  const t = only("recurringTemplates");
  assert.equal(t.isActive, true);
  assert.equal(t.kind, "expense");
  assert.ok(t.anchorCreatedAt instanceof Timestamp);
  await rejects("create_recurring_payment", { ...rent, name: "rent" }, /already exists/);
  await rejects("create_recurring_payment", { ...rent, name: "A1", frequency: "yearly" }, /needs "month"/);
  await rejects("create_recurring_payment", { ...rent, name: "A1", month: 3 }, /only for yearly/);
  await rejects("create_recurring_payment", { ...rent, name: "A1", frequency: "yearly", month: 2, day: 30 }, /does not have a day/);
  await rejects("create_recurring_payment", { ...rent, name: "A1", frequency: "weekly" }, /frequency/);
  assert.equal(nextPayment("monthly", 31, undefined, "2026-01-31"), "2026-02-28");
  assert.equal(nextPayment("monthly", 5, undefined, "2026-12-28"), "2027-01-05");
  assert.equal(nextPayment("yearly", 29, 2, "2026-12-28"), "2027-02-28");
});

test("account and transfer", async () => {
  const client = await connect();
  await call("create_account", { name: "Cash", currency: "eur", initialBalance: -20 }, client);
  const cash = under("accounts").find((a) => a.name === "Cash")!;
  assert.equal(cash.order, 3);
  assert.match(cash.id, /^account_/);
  await rejects("create_account", { name: "main", currency: "EUR" }, /already exists/);
  await rejects("create_account", { name: "X", currency: "EUR", icon: "🦄" }, /icon/);

  await call("create_transfer", { fromAccount: "Main", toAccount: "Cash", amount: 100 }, client);
  assert.equal("toAmount" in only("transfers"), false);
  await call("create_transfer", { fromAccount: "a_usd", toAccount: "Main", amount: 100 }, client);
  assert.equal(under("transfers")[1].toAmount, 91);
  assert.equal(under("transfers")[1].toCurrency, "EUR");
  const balance = (await call("get_accounts", {}, client)).body.accounts.map((a: Doc) => [a.account, a.balance]);
  assert.deepEqual(balance, [["Main", 991], ["Dollar card", 900], ["Old card", 1000], ["Cash", 80]]);
  await rejects("create_transfer", { fromAccount: "Main", toAccount: "main", amount: 1 }, /must be different/);
  await rejects("create_transfer", { fromAccount: "Main", toAccount: "Cash", amount: 10, toAmount: 9 }, /must be equal/);
  await rejects("create_transfer", { fromAccount: "Main", toAccount: "Old card", amount: 10 }, /is deleted/);
});

test("category and budget", async () => {
  await call("create_category", { name: "Board games", icon: "🎲" });
  const c = under("categories").find((x) => x.name === "Board games")!;
  assert.match(c.id, /^custom_\d+_/);
  await rejects("create_category", { name: "groceries" }, /already exists/);
  await rejects("create_category", { name: "Zoo", icon: "zoo" }, /icon/);

  await call("create_budget", { category: "Board games", amount: 50 });
  const b = only("budgets");
  assert.equal(b.categoryId, c.id);
  assert.equal(b.period, "monthly");
  await rejects("create_budget", { category: c.id, amount: 60 }, /already has a monthly budget: 50 EUR/);
  put(`${U}/budgets/old`, { categoryId: "food", amount: 9, currency: "EUR", period: "monthly", month: 0, year: 2025 });
  assert.equal((await call("create_budget", { category: "food", amount: 60 })).error, undefined, "an expired budget does not block");
  const { body } = await call("get_budgets_and_goals", {});
  assert.deepEqual(body.budgets.map((x: Doc) => x.category).sort(), ["Board games", "Food & Dining"]);
});

test("savings goal, contributions and their records", async () => {
  put(`${U}/pushTokens/d1`, { token: "t", locale: "ru-RU" });
  await call("create_savings_goal", { name: "Vacation", targetAmount: 1000, category: "vacation", deadline: day(200) });
  const goal = () => only("savingsGoals");
  await rejects("create_savings_goal", { name: "vacation" }, /already exists/);
  await rejects("create_savings_goal", { name: "Past", deadline: day(-5) }, /in the past/);

  const put500 = { goal: "Vacation", type: "deposit", amount: 500 };
  assert.equal((await call("add_savings_contribution", put500)).error, undefined);
  assert.equal(goal().currentAmount, 500);
  assert.deepEqual(goal().milestonesReached, [25, 50]);
  assert.equal(goal().currentStreak, 1);
  const r = only("receipts");
  assert.equal(r.merchant, "Накопления: Vacation");
  assert.equal(r.category.id, "savings_deposit");
  assert.equal(r.savingsContributionId, goal().contributions[0].id);

  await rejects("add_savings_contribution", { ...put500, type: "withdrawal", amount: 501 }, /holds only 500 EUR/);
  await call("add_savings_contribution", { ...put500, type: "withdrawal", amount: 100, currency: "USD" });
  assert.equal(goal().currentAmount, 409);
  assert.equal(only("incomes").category.id, "savings_withdrawal");
  const done = await call("add_savings_contribution", { ...put500, amount: 591 });
  assert.equal(done.body.created.goalCompleted, true);
  assert.ok(goal().completedAt instanceof Timestamp);
});

test("debt and payments move the account balance", async () => {
  const client = await connect();
  const main = async () => (await call("get_accounts", {}, client)).body.accounts[0].balance;
  const lent = { direction: "owed", person: "Pete", amount: 100, currency: "USD", changeBalance: true };
  const { body } = await call("create_debt", lent, client);
  assert.equal(await main(), 909);
  const d = only("debts");
  assert.equal(d.entries[0].accountAmount, 91);
  assert.equal(d.entries[0].snapshotBasis, "91|EUR");
  assert.equal(d.entries[0].convertedAmounts.USD, 100);
  assert.equal(d.amountConverted.EUR, 91);
  await rejects("create_debt", lent, /already exists/);
  await rejects("create_debt", { ...lent, changeBalance: undefined, person: "Ann" }, /changeBalance/);
  await rejects("create_debt", { ...lent, person: "Ann", changeBalance: false, account: "Main" }, /no effect/);

  const debtId = body.created.id;
  await rejects("add_debt_payment", { debtId, amount: 101 }, /Only 100 USD/);
  await rejects("add_debt_payment", { debtId: "nope", amount: 1 }, /no debt/);
  await call("add_debt_payment", { debtId, amount: 40 }, client);
  assert.equal((await call("get_debts", {}, client)).body.debts[0].remaining, 60);
  const last = await call("add_debt_payment", { debtId, amount: 60 }, client);
  assert.equal(last.body.created.debtStatus, "closed");
  assert.equal(await main(), 1000);
  await rejects("add_debt_payment", { debtId, amount: 1 }, /already closed/);

  await call("create_debt", { direction: "owe", person: "Mom", amount: 50, changeBalance: false }, client);
  assert.equal(await main(), 1000);
  assert.equal((await call("get_debts", {}, client)).body.userOwesTotal, 50);
});
