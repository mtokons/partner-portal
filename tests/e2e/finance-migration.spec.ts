import { expect, test, type Page } from "@playwright/test";
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync } from "fs";

/**
 * E2E for the legacy finance migration (SCCG Income / SCCG Expenses -> portal) and for
 * continuing day-to-day income/expense entry in the portal. Runs against live SharePoint;
 * every record it creates is tagged E2E and deleted at the end.
 */

for (const line of readFileSync(".env.local", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^=#]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  process.env[m[1].trim()] ??= v;
}

const SCCG_EMAIL = process.env.E2E_SCCG_ADMIN_EMAIL || "rabiul@mysccg.de";
const SCCG_PASSWORD = process.env.E2E_SCCG_ADMIN_PASSWORD || "Portal1!";
const RUN = `E2E-${Date.now()}`;

type Item = { id: string; fields: Record<string, unknown>; createdDateTime?: string };
const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID!,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET!,
  },
});
async function g(method: string, url: string, body?: unknown) {
  const token = (await cca.acquireTokenByClientCredential({ scopes: ["https://graph.microsoft.com/.default"] }))!.accessToken;
  const res = await fetch(url.startsWith("http") ? url : `https://graph.microsoft.com/v1.0${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
async function all(url: string): Promise<Item[]> {
  const out: Item[] = [];
  for (let next: string | undefined = url; next; ) {
    const r = await g("GET", next);
    out.push(...r.value);
    next = r["@odata.nextLink"];
  }
  return out;
}
let siteId = "";
const L = (name: string) => `/sites/${siteId}/lists/${encodeURIComponent(name)}`;
const round2 = (n: number) => Math.round(n * 100) / 100;
const eurText = (n: number) => new Intl.NumberFormat("en-GB", { style: "currency", currency: "EUR", maximumFractionDigits: 2 }).format(n);

async function login(page: Page) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.locator('input[type="email"]').first().fill(SCCG_EMAIL);
  await page.locator('input[type="password"]').first().fill(SCCG_PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 60_000 });
}

const cleanup: string[] = [];

test.describe.serial("Finance migration + portal income/expense entry", () => {
  test.setTimeout(240_000);

  test.beforeAll(async () => {
    const u = new URL(process.env.SHAREPOINT_SITE_URL!);
    siteId = (await g("GET", `/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "")}`)).id;
  });

  test.afterAll(async () => {
    for (const path of cleanup.reverse()) await g("DELETE", path).catch(() => undefined);
  });

  test("data reconciliation: every legacy income/expense row exists exactly once with the right EUR amount", async () => {
    const [legacyIncome, legacyExpenses, tx, exp, clients] = await Promise.all([
      all(`${L("SCCG Income")}/items?$expand=fields&$top=500`),
      all(`${L("SCCG Expenses")}/items?$expand=fields&$top=500`),
      all(`${L("Transactions")}/items?$expand=fields&$top=500`),
      all(`${L("Expenses")}/items?$expand=fields&$top=500`),
      all(`${L("Clients")}/items?$expand=fields&$top=500`),
    ]);
    const clientIds = new Set(clients.map((c) => String(c.id)));

    const txByRef = new Map<string, Item[]>();
    for (const t of tx) {
      const ref = String(t.fields.Reference || "");
      if (ref.startsWith("SCCG-INC-")) txByRef.set(ref, [...(txByRef.get(ref) || []), t]);
    }
    expect(txByRef.size).toBe(legacyIncome.length);
    let srcEur = 0;
    let dstEur = 0;
    for (const li of legacyIncome) {
      const rows = txByRef.get(`SCCG-INC-${li.id}`) || [];
      expect(rows, `income ${li.id} migrated once`).toHaveLength(1);
      const t = rows[0].fields;
      const expected = round2(Number(li.fields.Amount) / Number(li.fields.ConversionRate));
      expect(Number(t.Amount)).toBe(Number(li.fields.Amount));
      expect(Number(t.AmountEUR)).toBeCloseTo(expected, 2);
      expect(clientIds.has(String(t.ClientId)), `income ${li.id} linked to a portal client`).toBe(true);
      expect(String(t.Title || "")).not.toBe("");
      srcEur += expected;
      dstEur += Number(t.AmountEUR);
    }
    expect(round2(dstEur)).toBeCloseTo(round2(srcEur), 2);

    const expByTag = new Map<string, Item[]>();
    for (const e of exp) {
      const tag = String(e.fields.Description || "").match(/\[SCCG-EXP-(\d+)\]/)?.[1];
      if (tag) expByTag.set(tag, [...(expByTag.get(tag) || []), e]);
    }
    expect(expByTag.size).toBe(legacyExpenses.length);
    let srcExp = 0;
    let dstExp = 0;
    for (const le of legacyExpenses) {
      const rows = expByTag.get(String(le.id)) || [];
      expect(rows, `expense ${le.id} migrated once`).toHaveLength(1);
      // Amounts are stored to the cent (a few legacy rows have 3 decimals, e.g. 70.175 -> 70.18)
      expect(Number(rows[0].fields.AmountEUR)).toBe(round2(Number(le.fields.Amount)));
      expect(String(rows[0].fields.Category)).toBe(String(le.fields.ExpenseType || "Others"));
      srcExp += round2(Number(le.fields.Amount));
      dstExp += Number(rows[0].fields.AmountEUR);
    }
    expect(round2(dstExp)).toBeCloseTo(round2(srcExp), 2);
  });

  test("income page shows migrated history and records a new portal income entry", async ({ page }) => {
    const client = await g("POST", `${L("Clients")}/items`, {
      fields: { Title: `${RUN} Client`, Name: `${RUN} Client`, Email: `${RUN.toLowerCase()}@example.invalid`, PartnerId: "SCCG-DIRECT", CreatedAt: new Date().toISOString() },
    });
    cleanup.push(`${L("Clients")}/items/${client.id}`);

    await login(page);
    await page.goto("/sccg/finance/income", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /Income Entry/i })).toBeVisible({ timeout: 60_000 });

    // Migrated rows are listed with their client name and legacy reference
    await expect(page.getByRole("cell", { name: "SCCG-INC-1", exact: true })).toBeVisible();
    const entries = Number((await page.getByText("Total Entries").locator("..").locator("p").nth(1).innerText()).replace(/\D/g, ""));
    expect(entries).toBeGreaterThanOrEqual(154);

    // Continue in the portal: record a new income via the real form
    const ref = `${RUN}-INC`;
    await page.locator("#income-client").selectOption(String(client.id));
    await page.locator("#income-type").selectOption("payment");
    await page.locator("#income-amount").fill("123.45");
    await page.locator("#income-ref").fill(ref);
    await page.locator("#income-desc").fill("E2E portal income entry");
    await page.getByRole("button", { name: /Save Income Entry/i }).click();

    const row = page.getByRole("row").filter({ hasText: ref });
    await expect(row).toBeVisible({ timeout: 60_000 });
    await expect(row).toContainText(`${RUN} Client`);
    await expect(row).toContainText(eurText(123.45));

    const saved = (await all(`${L("Transactions")}/items?$expand=fields&$top=500`)).find((t) => t.fields.Reference === ref);
    expect(saved, "income persisted to SharePoint").toBeTruthy();
    cleanup.push(`${L("Transactions")}/items/${saved!.id}`);
    expect(Number(saved!.fields.AmountEUR)).toBe(123.45);
    expect(String(saved!.fields.Title)).toBe(`${RUN} Client`);
  });

  test("expenses page shows migrated history and records a new portal expense", async ({ page }) => {
    await login(page);
    await page.goto("/sccg/finance/expenses", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: /^Expenses$/i })).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("[SCCG-EXP-1]", { exact: false }).first()).toBeVisible();
    const count = Number((await page.getByText(/All time · \d+ entries/).innerText()).match(/(\d+) entries/)![1]);
    expect(count).toBeGreaterThanOrEqual(136);

    const desc = `${RUN} portal expense`;
    await page.locator("#expense-category").selectOption("OPEX");
    await page.locator("#expense-desc").fill(desc);
    await page.locator("#expense-amount").fill("67.89");
    await page.getByRole("button", { name: /Record Expense/i }).click();

    const row = page.getByRole("row").filter({ hasText: desc });
    await expect(row).toBeVisible({ timeout: 60_000 });
    await expect(row).toContainText(eurText(67.89));
    await expect(row).toContainText("OPEX");

    const saved = (await all(`${L("Expenses")}/items?$expand=fields&$top=500`)).find((e) => e.fields.Description === desc);
    expect(saved, "expense persisted with its description").toBeTruthy();
    cleanup.push(`${L("Expenses")}/items/${saved!.id}`);
    expect(Number(saved!.fields.AmountEUR)).toBe(67.89);
  });
});
