// Issues real €25 quiz-winner gift cards into live SharePoint and writes PDFs locally (no deploy needed).
// Usage: node scratch/issue-quiz-gift-cards.mjs ["Name 1|email1"] ["Name 2|email2"]
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import ts from "typescript";
import path from "path";
import crypto from "crypto";
import { pathToFileURL } from "url";

for (const line of readFileSync("import.env", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^#=]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  process.env[m[1].trim()] ??= v;
}

const tmpDir = path.resolve("scratch/.e2e-tmp");
mkdirSync(tmpDir, { recursive: true });
async function loadTs(rel) {
  const out = ts.transpileModule(readFileSync(rel, "utf-8"), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const file = path.join(tmpDir, path.basename(rel).replace(/\.ts$/, ".mjs"));
  // Node ESM resolves jspdf's CJS build; mimic the bundler's default-export interop.
  writeFileSync(file, 'import { createRequire } from "module"; const require = createRequire(import.meta.url);\n' + out.outputText.replace(
    /import jsPDF from "jspdf";/,
    'import * as _j from "jspdf"; const jsPDF = _j.jsPDF || _j.default?.jsPDF || _j.default;'
  ));
  return import(pathToFileURL(file).href);
}
const { generateGiftCardPdf } = await loadTs("src/lib/pdf.ts");
const { generateGiftCardPinWithHash } = await loadTs("src/lib/pin.ts");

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
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.json();
}

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const sitePath = u.pathname.slice(u.pathname.indexOf("/sites/")).replace(/\/(SitePages|Lists|_layouts|Pages).*$/, "").replace(/\/+$/, "");
const siteId = process.env.SHAREPOINT_SITE_ID || (await g("GET", `/sites/${u.hostname}:${sitePath}`)).id;

const args = process.argv.slice(2);

// --regen: extend already-issued cards to 2-year validity and rebuild their PDFs (same number + PIN).
if (args[0] === "--regen") {
  const outDir = path.resolve("scratch/gift-cards-issued");
  const issued = JSON.parse(readFileSync(path.join(outDir, "issued-cards.json"), "utf-8"));
  for (const c of issued) {
    const f = (await g("GET", `/sites/${siteId}/lists/GiftCards/items/${c.spId}?$expand=fields`)).fields;
    const meta = JSON.parse(f.Title || "{}");
    const issuedAt = f.IssuedAt || new Date().toISOString();
    const expiresAt = new Date(new Date(issuedAt).getTime() + 730 * 864e5).toISOString();
    await g("PATCH", `/sites/${siteId}/lists/GiftCards/items/${c.spId}/fields`, { ExpiresAt: expiresAt });
    const pdf = Buffer.from(generateGiftCardPdf({
      sccgId: f.SccgId, cardNumber: f.CardNumber, pin: meta.plainPin, recipientName: f.IssuedToName,
      recipientEmail: f.IssuedToEmail || undefined, amount: Number(meta.initialBalance || f.Balance), currency: "EUR",
      tier: "premium", issuedAt, expiresAt, notes: meta.notes, issuedBy: "SCCG Career Lab",
    }));
    writeFileSync(path.join(outDir, c.pdf), pdf);
    c.expires = expiresAt.slice(0, 10);
    console.log(`${f.CardNumber}: valid until ${c.expires}, PDF rebuilt (${pdf.length} bytes)`);
  }
  writeFileSync(path.join(outDir, "issued-cards.json"), JSON.stringify(issued, null, 2));
  process.exit(0);
}
const winners = [0, 1].map((i) => {
  const [name, email] = (args[i] || "").split("|").map((s) => (s || "").trim());
  return { name: name || `SCCG Quiz Winner #${i + 1}`, email: (email || "").toLowerCase() };
});

const AMOUNT = 25;
const NOTE = "SCCG Quiz Winner Award — €25 Gift Card";
const outDir = path.resolve("scratch/gift-cards-issued");
mkdirSync(outDir, { recursive: true });
const year = new Date().getFullYear();
const summary = [];

for (const w of winners) {
  const seg = () => crypto.randomInt(0, 10000).toString().padStart(4, "0");
  const cardNumber = `SCCG-GC-${year}-${seg()}-${seg()}`;
  const sccgId = `GC-${year}-${crypto.randomInt(10000, 100000)}`;
  const { plain, hash } = generateGiftCardPinWithHash(4);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 730 * 864e5).toISOString();

  const created = await g("POST", `/sites/${siteId}/lists/GiftCards/items`, {
    fields: {
      Title: JSON.stringify({ initialBalance: AMOUNT, currency: "EUR", tier: "premium", notes: NOTE, issuedBy: "SCCG Career Lab", plainPin: plain }),
      SccgId: sccgId, CardNumber: cardNumber, PinHash: hash, PinAttempts: 0, Status: "active", Balance: AMOUNT, Design: "premium",
      ClientId: "open", ClientName: w.name, ClientEmail: w.email, IssuedToUserId: "open", IssuedToName: w.name, IssuedToEmail: w.email,
      IssuedByUserId: "admin", IssuedAt: now, ExpiresAt: expiresAt,
    },
  });

  await g("POST", `/sites/${siteId}/lists/GiftCardTransactions/items`, {
    fields: {
      GiftCardId: created.id, TransactionType: "issue", Type: "activation", Amount: AMOUNT, RunningBalance: AMOUNT, BalanceAfter: AMOUNT,
      Description: `Issued €${AMOUNT} Gift Card to ${w.name} (${NOTE})`, CreatedAt: now, CreatedBy: "admin",
    },
  });

  const pdf = Buffer.from(generateGiftCardPdf({
    sccgId, cardNumber, pin: plain, recipientName: w.name, recipientEmail: w.email || undefined, amount: AMOUNT, currency: "EUR",
    tier: "premium", issuedAt: now, expiresAt, notes: NOTE, issuedBy: "SCCG Career Lab Germany",
  }));
  const pdfFile = path.join(outDir, `SCCG-GiftCard-${w.name.replace(/[^a-zA-Z0-9_-]+/g, "_")}-${cardNumber}.pdf`);
  writeFileSync(pdfFile, pdf);

  summary.push({ name: w.name, email: w.email || "-", cardNumber, pin: plain, amount: `€${AMOUNT}`, spId: created.id, expires: expiresAt.slice(0, 10), pdf: path.basename(pdfFile) });
}

console.table(summary);
writeFileSync(path.join(outDir, "issued-cards.json"), JSON.stringify(summary, null, 2));
console.log(`PDFs saved to ${outDir}`);
