/**
 * Creates the SharePoint list "SessionTemplates" (session header + agenda per candidate type and
 * session number) and seeds it with the official SCCG session plan. Existing rows are never
 * overwritten, so edits made in SharePoint are preserved. Safe to re-run.
 * Usage: node scripts/add-session-templates-list.mjs
 */
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync } from "fs";
import ts from "typescript";

for (const line of readFileSync(".env.local", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^=#]+)=(.*)$/);
  if (!m) continue;
  let v = m[2].trim();
  if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
  process.env[m[1].trim()] ??= v;
}

// Seed from the same defaults the app uses, so there is a single source for the content.
const src = ts.transpileModule(readFileSync("src/lib/session-templates-shared.ts", "utf-8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { DEFAULT_SESSION_TEMPLATES, SESSION_TEMPLATES_LIST } = await import(`data:text/javascript;base64,${Buffer.from(src).toString("base64")}`);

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
  if (method === "GET" && res.status === 404) return null;
  if (!res.ok) throw new Error(`${method} ${url} -> ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const site = await g("GET", `/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "")}`);
const listPath = `/sites/${site.id}/lists/${SESSION_TEMPLATES_LIST}`;

let list = await g("GET", listPath);
if (!list) {
  list = await g("POST", `/sites/${site.id}/lists`, {
    displayName: SESSION_TEMPLATES_LIST,
    description: "SCCG session header and agenda per candidate type and session number (used by Assign Expert).",
    list: { template: "genericList" },
    columns: [
      { name: "CandidateType", text: {} },
      { name: "SessionNumber", number: { decimalPlaces: "none", minimum: 1, maximum: 50 } },
      { name: "Details", text: { allowMultipleLines: true, linesForEditing: 8 } },
      { name: "IsActive", boolean: {}, defaultValue: { value: "1" } },
    ],
  });
  console.log(`Created list ${SESSION_TEMPLATES_LIST} (${list.id})`);
} else {
  console.log(`List ${SESSION_TEMPLATES_LIST} already exists (${list.id})`);
}

const existing = [];
for (let next = `${listPath}/items?$expand=fields&$top=500`; next; ) {
  const r = await g("GET", next.replace("https://graph.microsoft.com/v1.0", ""));
  existing.push(...r.value);
  next = r["@odata.nextLink"];
}
const have = new Set(existing.map((i) => `${i.fields.CandidateType}|${Number(i.fields.SessionNumber)}`));

let added = 0;
for (const t of DEFAULT_SESSION_TEMPLATES) {
  if (have.has(`${t.candidateType}|${t.sessionNumber}`)) continue;
  await g("POST", `${listPath}/items`, {
    fields: {
      Title: t.title,
      CandidateType: t.candidateType,
      SessionNumber: t.sessionNumber,
      Details: t.details.join("\n"),
      IsActive: true,
    },
  });
  added++;
}
console.log(`Seeded ${added} template(s); ${DEFAULT_SESSION_TEMPLATES.length - added} already present.`);
