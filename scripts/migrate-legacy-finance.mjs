/**
 * One-time migration of the legacy SharePoint lists into the portal finance module:
 *   "SCCG Client"   -> Clients        (only clients referenced by income; matched by email/name, else created)
 *   "SCCG Income"   -> Transactions   (BDT amount kept, AmountEUR = Amount / ConversionRate, Reference SCCG-INC-<id>)
 *   "SCCG Expenses" -> Expenses       (EUR amount, Description tagged [SCCG-EXP-<id>])
 *
 * Idempotent: rows already migrated (by reference/tag) and clients already present are skipped.
 * The legacy lists are only read, never modified.
 *
 * Usage:  node scripts/migrate-legacy-finance.mjs            (dry run, prints the plan)
 *         node scripts/migrate-legacy-finance.mjs --apply    (writes to SharePoint)
 */
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

const APPLY = process.argv.includes("--apply");
const PARTNER_ID = "SCCG-DIRECT";

for (const line of readFileSync(".env.local", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^=#]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  process.env[m[1].trim()] ??= v;
}

const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
  },
});
let token = "";
let tokenAt = 0;
async function getToken() {
  if (!token || Date.now() - tokenAt > 30 * 60_000) {
    token = (await cca.acquireTokenByClientCredential({ scopes: ["https://graph.microsoft.com/.default"] })).accessToken;
    tokenAt = Date.now();
  }
  return token;
}

async function g(method, url, body, attempt = 0) {
  const res = await fetch(url.startsWith("http") ? url : `https://graph.microsoft.com/v1.0${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${await getToken()}`,
      "Content-Type": "application/json",
      Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    const wait = Number(res.headers.get("Retry-After")) * 1000 || 2000 * (attempt + 1);
    await new Promise((r) => setTimeout(r, wait));
    return g(method, url, body, attempt + 1);
  }
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
async function all(url) {
  const out = [];
  for (let next = url; next; ) {
    const r = await g("GET", next);
    out.push(...r.value);
    next = r["@odata.nextLink"];
  }
  return out;
}

const round2 = (n) => Math.round(n * 100) / 100;
const norm = (s) => String(s ?? "").trim().toLowerCase();
/** Legacy dates are stored as UTC midnight of the Berlin day, e.g. 2026-10-14T22:00:00Z = 15 Oct. */
const berlinDate = (iso) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
const join = (...parts) => parts.map((p) => String(p ?? "").trim()).filter(Boolean).join(" · ");

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const site = await g("GET", `/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "")}`);
const L = (name) => `/sites/${site.id}/lists/${encodeURIComponent(name)}`;

console.log(`${APPLY ? "APPLY" : "DRY RUN"} — site ${site.webUrl}\n`);

const [legacyClients, legacyIncome, legacyExpenses, clients, transactions, expenses] = await Promise.all([
  all(`${L("SCCG Client")}/items?$expand=fields&$top=500`),
  all(`${L("SCCG Income")}/items?$expand=fields&$top=500`),
  all(`${L("SCCG Expenses")}/items?$expand=fields&$top=500`),
  all(`${L("Clients")}/items?$expand=fields&$top=500`),
  all(`${L("Transactions")}/items?$expand=fields&$top=500`),
  all(`${L("Expenses")}/items?$expand=fields&$top=500`),
]);

const report = { mode: APPLY ? "apply" : "dry-run", at: new Date().toISOString(), clients: {}, income: {}, expenses: {}, warnings: [] };

// ── 1. Clients ──
const legacyById = new Map(legacyClients.map((c) => [String(c.id), c.fields]));
const portalByEmail = new Map(clients.filter((c) => c.fields.Email).map((c) => [norm(c.fields.Email), c]));
const portalByName = new Map(clients.map((c) => [norm(c.fields.Name || c.fields.Title), c]));
const neededLegacyIds = [...new Set(legacyIncome.map((i) => String(i.fields.ClientNameLookupId || "")).filter(Boolean))];
const clientMap = new Map(); // legacy id -> { id, name }
let clientsMatched = 0;
let clientsCreated = 0;

for (const lid of neededLegacyIds) {
  const lc = legacyById.get(lid);
  if (!lc) {
    report.warnings.push(`Income references unknown legacy client #${lid}`);
    continue;
  }
  const name = String(lc.Title || "").trim() || `Legacy client #${lid}`;
  const email = norm(lc.field_4);
  const existing = (email && portalByEmail.get(email)) || portalByName.get(norm(name));
  if (existing) {
    clientMap.set(lid, { id: String(existing.id), name });
    clientsMatched++;
    continue;
  }
  clientsCreated++;
  if (!APPLY) {
    clientMap.set(lid, { id: `(new:${lid})`, name });
    continue;
  }
  const created = await g("POST", `${L("Clients")}/items`, {
    fields: {
      Title: name,
      Name: name,
      Email: email,
      Phone: String(lc.field_3 || ""),
      Address: String(lc.field_2 || ""),
      Company: "",
      PartnerId: PARTNER_ID,
      CreatedAt: new Date().toISOString(),
    },
  });
  clientMap.set(lid, { id: String(created.id), name });
  if (email) portalByEmail.set(email, created);
  portalByName.set(norm(name), created);
}
report.clients = { referenced: neededLegacyIds.length, matchedExisting: clientsMatched, created: clientsCreated };
console.log(`Clients:  ${neededLegacyIds.length} referenced | ${clientsMatched} already in portal | ${clientsCreated} ${APPLY ? "created" : "to create"}`);

// ── 2. Income -> Transactions ──
const existingRefs = new Set(transactions.map((t) => String(t.fields.Reference || "")));
let incCreated = 0;
let incSkipped = 0;
let incEur = 0;
let incBdt = 0;
for (const item of legacyIncome) {
  const f = item.fields;
  const ref = `SCCG-INC-${item.id}`;
  const amountBdt = Number(f.Amount) || 0;
  let rate = Number(f.ConversionRate) || 0;
  if (rate <= 0) {
    report.warnings.push(`${ref}: missing conversion rate, assumed 1`);
    rate = 1;
  }
  const amountEur = round2(amountBdt / rate);
  incBdt += amountBdt;
  incEur += amountEur;
  if (existingRefs.has(ref)) {
    incSkipped++;
    continue;
  }
  const client = clientMap.get(String(f.ClientNameLookupId || "")) || { id: "LEGACY-UNKNOWN", name: "Unknown client" };
  const fields = {
    Title: client.name,
    ClientId: client.id,
    PartnerId: PARTNER_ID,
    Type: "payment",
    Amount: amountBdt,
    AmountEUR: amountEur,
    ConversionRate: rate,
    Reference: ref,
    Description: join(
      f.IncomeType || "Income",
      f.Details,
      `BDT ${amountBdt.toLocaleString("en-IN")} @ ${rate}`,
      f.Getway && `via ${f.Getway}`,
      f.Comments,
      "(migrated from SCCG Income)"
    ).slice(0, 255),
    Date: berlinDate(f.IncomeDate || item.createdDateTime),
  };
  incCreated++;
  if (APPLY) await g("POST", `${L("Transactions")}/items`, { fields });
}
report.income = { source: legacyIncome.length, created: incCreated, alreadyMigrated: incSkipped, totalBdt: incBdt, totalEur: round2(incEur) };
console.log(`Income:   ${legacyIncome.length} rows | ${incCreated} ${APPLY ? "created" : "to create"} | ${incSkipped} already migrated | BDT ${incBdt.toLocaleString("en-IN")} = EUR ${round2(incEur).toLocaleString("de-DE")}`);

// ── 3. Expenses ──
const existingTags = new Set(
  expenses.map((e) => (String(e.fields.Description || "").match(/\[SCCG-EXP-(\d+)\]/) || [])[1]).filter(Boolean)
);
let expCreated = 0;
let expSkipped = 0;
let expEur = 0;
for (const item of legacyExpenses) {
  const f = item.fields;
  const amountEur = round2(Number(f.Amount) || 0);
  const rate = Number(f.ConversionRate) || undefined;
  expEur += amountEur;
  if (existingTags.has(String(item.id))) {
    expSkipped++;
    continue;
  }
  const title = String(f.Title || f.Details || f.ExpensesSubCategory || f.ExpenseType || "Expense").trim();
  const description = join(
    title,
    f.Title && f.Details && f.Details !== f.Title ? f.Details : "",
    f.ExpensesSubCategory,
    f.Paidby && `Paid by ${f.Paidby}`,
    f.Comments
  );
  const tag = ` [SCCG-EXP-${item.id}]`;
  const fields = {
    Title: title.slice(0, 255),
    PartnerId: PARTNER_ID,
    Category: f.ExpenseType || "Others",
    Amount: amountEur,
    AmountEUR: amountEur,
    ...(rate && { ConversionRate: rate }),
    Description: description.slice(0, 255 - tag.length) + tag,
    Date: berlinDate(f.ExpenseDate || item.createdDateTime),
  };
  expCreated++;
  if (APPLY) await g("POST", `${L("Expenses")}/items`, { fields });
}
report.expenses = { source: legacyExpenses.length, created: expCreated, alreadyMigrated: expSkipped, totalEur: round2(expEur) };
console.log(`Expenses: ${legacyExpenses.length} rows | ${expCreated} ${APPLY ? "created" : "to create"} | ${expSkipped} already migrated | EUR ${round2(expEur).toLocaleString("de-DE")}`);

if (report.warnings.length) console.log(`\nWarnings (${report.warnings.length}):\n  ${report.warnings.join("\n  ")}`);
mkdirSync("scratch", { recursive: true });
const file = `scratch/finance-migration-${report.mode}-${Date.now()}.json`;
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nReport: ${file}`);
