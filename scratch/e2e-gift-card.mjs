// E2E check of the gift card flow against live SharePoint (creates + deletes one test card).
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import ts from "typescript";
import path from "path";
import { pathToFileURL } from "url";

for (const line of readFileSync("import.env", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  process.env[m[1].trim()] ??= v;
}

// Transpile the real pdf.ts / pin.ts so we test production code, not a copy.
const tmpDir = path.resolve("scratch/.e2e-tmp");
mkdirSync(tmpDir, { recursive: true });
async function loadTs(rel) {
  const src = readFileSync(rel, "utf-8");
  const out = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, esModuleInterop: true } });
  const file = path.join(tmpDir, path.basename(rel).replace(/\.ts$/, ".mjs"));
  // Node ESM resolves jspdf's CJS build; mimic the bundler's default-export interop.
  const code = out.outputText.replace(
    /import jsPDF from "jspdf";/,
    'import * as _j from "jspdf"; const jsPDF = _j.jsPDF || _j.default?.jsPDF || _j.default;'
  );
  writeFileSync(file, code);
  return import(pathToFileURL(file).href);
}
const { generateGiftCardPdf } = await loadTs("src/lib/pdf.ts");
const { generateGiftCardPinWithHash, verifyPin } = await loadTs("src/lib/pin.ts");

const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
  },
});
const token = (await cca.acquireTokenByClientCredential({ scopes: ["https://graph.microsoft.com/.default"] })).accessToken;
async function g(method, url, body) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${url}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok }); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); };

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const sitePath = u.pathname.slice(u.pathname.indexOf("/sites/")).replace(/\/(SitePages|Lists|_layouts|Pages).*$/, "").replace(/\/+$/, "");
const siteId = process.env.SHAREPOINT_SITE_ID || (await g("GET", `/sites/${u.hostname}:${sitePath}`)).id;
const cardsUrl = `/sites/${siteId}/lists/GiftCards`;
const txUrl = `/sites/${siteId}/lists/GiftCardTransactions`;

// 1. Schema
for (const [label, url, needed] of [
  ["GiftCards", cardsUrl, ["SccgId", "CardNumber", "PinHash", "PinAttempts", "Status", "Balance", "Design", "ClientId", "ClientName", "ClientEmail", "IssuedToUserId", "IssuedToName", "IssuedToEmail", "IssuedByUserId", "IssuedAt", "ExpiresAt", "LastUsedAt"]],
  ["GiftCardTransactions", txUrl, ["GiftCardId", "TransactionType", "Type", "Amount", "RunningBalance", "BalanceAfter", "Description", "CreatedAt", "CreatedBy"]],
]) {
  const cols = (await g("GET", `${url}/columns`)).value;
  const names = new Set(cols.map((c) => c.name));
  const missing = needed.filter((n) => !names.has(n));
  check(`${label} columns present`, missing.length === 0, missing.length ? `missing: ${missing.join(", ")}` : "");
  for (const c of cols.filter((c) => c.choice && needed.includes(c.name))) {
    console.log(`      ${label}.${c.name} choices: ${c.choice.choices.join(" | ")}`);
  }
}

// 2. Issue card (same payload as createGiftCard)
const { plain, hash } = generateGiftCardPinWithHash(4);
const cardNumber = `SCCG-GC-E2E-${Date.now().toString().slice(-8)}`;
const now = new Date().toISOString();
const fields = {
  Title: JSON.stringify({ initialBalance: 25, currency: "EUR", tier: "premium", notes: "E2E TEST — auto-deleted", issuedBy: "E2E", plainPin: plain }),
  SccgId: "GC-E2E-TEST", CardNumber: cardNumber, PinHash: hash, PinAttempts: 0, Status: "active", Balance: 25, Design: "premium",
  ClientId: "open", ClientName: "E2E Test Winner", ClientEmail: "", IssuedToUserId: "open", IssuedToName: "E2E Test Winner",
  IssuedToEmail: "", IssuedByUserId: "e2e", IssuedAt: now, ExpiresAt: new Date(Date.now() + 365 * 864e5).toISOString(),
};
let cardId, txId;
try {
  const created = await g("POST", `${cardsUrl}/items`, { fields });
  cardId = created.id;
  check("Issue €25 gift card", !!cardId, `id=${cardId} number=${cardNumber} pin=${plain}`);

  // 3. Lookup by card number (checkout path)
  const found = await g("GET", `${cardsUrl}/items?$filter=fields/CardNumber eq '${cardNumber}'&$expand=fields`).catch((e) => ({ err: e.message }));
  const item = found.value?.[0];
  check("Lookup card by number", !!item, found.err || "");
  const f = item?.fields || {};
  const meta = JSON.parse(f.Title || "{}");
  check("Plain PIN preserved for admin/PDF", meta.plainPin === plain);
  check("Correct PIN verifies", verifyPin(plain, f.PinHash));
  check("Wrong PIN rejected", !verifyPin(plain === "0000" ? "1111" : "0000", f.PinHash));
  check("Balance = 25 & active", Number(f.Balance) === 25 && f.Status === "active");

  // 4. PDF
  const pdf = generateGiftCardPdf({
    sccgId: "GC-E2E-TEST", cardNumber, pin: plain, recipientName: "E2E Test Winner", amount: 25, currency: "EUR",
    tier: "premium", issuedAt: now, expiresAt: fields.ExpiresAt, notes: "SCCG Quiz Winner Award — €25 Gift Card", issuedBy: "SCCG",
  });
  const pdfPath = path.join(tmpDir, "gift-card-test.pdf");
  const pdfBuf = Buffer.from(pdf);
  writeFileSync(pdfPath, pdfBuf);
  const header = pdfBuf.subarray(0, 5).toString();
  const b64 = pdfBuf.toString("base64");
  check("PDF generated", header === "%PDF-" && pdfBuf.length > 5000, `${pdfBuf.length} bytes -> ${pdfPath}`);
  check("PDF base64 email attachment", Buffer.from(b64, "base64").subarray(0, 5).toString() === "%PDF-");

  // 5. Partial redemption at checkout (€15 order)
  await g("PATCH", `${cardsUrl}/items/${cardId}/fields`, { Balance: 10, Status: "active", PinAttempts: 0, LastUsedAt: new Date().toISOString() });
  const tx = await g("POST", `${txUrl}/items`, { fields: { GiftCardId: cardId, TransactionType: "redeem", Type: "redeem", Amount: -15, RunningBalance: 10, BalanceAfter: 10, Description: "E2E checkout test", CreatedAt: new Date().toISOString(), CreatedBy: "e2e" } });
  txId = tx.id;
  check("Redemption transaction logged", !!txId);
  let after = (await g("GET", `${cardsUrl}/items/${cardId}?$expand=fields`)).fields;
  check("Partial redeem leaves €10 active", Number(after.Balance) === 10 && after.Status === "active");

  // 6. Full redemption -> depleted
  await g("PATCH", `${cardsUrl}/items/${cardId}/fields`, { Balance: 0, Status: "depleted" });
  after = (await g("GET", `${cardsUrl}/items/${cardId}?$expand=fields`)).fields;
  check("Full redeem -> depleted", Number(after.Balance) === 0 && after.Status === "depleted");

  // 7. Admin freeze
  await g("PATCH", `${cardsUrl}/items/${cardId}/fields`, { Status: "frozen" });
  after = (await g("GET", `${cardsUrl}/items/${cardId}?$expand=fields`)).fields;
  check("Admin freeze status saved", after.Status === "frozen");
} catch (err) {
  check("Unexpected error", false, err.message);
} finally {
  if (txId) await g("DELETE", `${txUrl}/items/${txId}`).catch((e) => console.log("cleanup tx failed:", e.message));
  if (cardId) await g("DELETE", `${cardsUrl}/items/${cardId}`).catch((e) => console.log("cleanup card failed:", e.message));
  console.log(`cleanup done (card ${cardId ?? "-"}, tx ${txId ?? "-"})`);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\nRESULT: ${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
