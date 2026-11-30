// Updates German language course prices in the SharePoint "Products" list.
// Matches rows by Sku; creates missing rows. Dry-run by default — pass --apply to write.
//   node scripts/update-language-prices.mjs          (preview)
//   node scripts/update-language-prices.mjs --apply  (write)
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync } from "fs";

readFileSync(".env.local", "utf-8").split("\n").forEach((line) => {
  const match = line.match(/^([^=#]+)=(.*)$/);
  if (match) {
    let val = match[2].trim();
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    process.env[match[1].trim()] = val;
  }
});

const APPLY = process.argv.includes("--apply");

const LANGUAGE_PRODUCTS = [
  { Sku: "SCCG-LAN-A1", Title: "German A1", RetailPriceEur: 140, RetailPriceBdt: 19800, SortOrder: 4 },
  { Sku: "SCCG-LAN-A2", Title: "German A2", RetailPriceEur: 150, RetailPriceBdt: 21200, SortOrder: 5 },
  { Sku: "SCCG-LAN-B1", Title: "German B1", RetailPriceEur: 180, RetailPriceBdt: 25400, SortOrder: 6 },
  { Sku: "SCCG-LAN-B2", Title: "German B2", RetailPriceEur: 200, RetailPriceBdt: 28300, SortOrder: 6.1 },
  { Sku: "SCCG-LAN-C1", Title: "German C1", RetailPriceEur: 250, RetailPriceBdt: 35300, SortOrder: 6.2 },
  {
    Sku: "SCCG-LAN-IB1",
    Title: "Intensive A1-B1",
    RetailPriceEur: 430,
    RetailPriceBdt: 60700,
    SortOrder: 8,
    Description: "Intensive German language program from A1 through B1. Save €40 compared with booking the three levels separately.",
  },
];

const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
  },
});

let token;
async function graph(method, path, body) {
  token ??= (await cca.acquireTokenByClientCredential({ scopes: ["https://graph.microsoft.com/.default"] })).accessToken;
  const url = path.startsWith("http") ? path : `https://graph.microsoft.com/v1.0${path}`;
  const res = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`Graph ${method} ${path} failed: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

async function run() {
  const { hostname, pathname } = new URL(process.env.SHAREPOINT_SITE_URL);
  const site = await graph("GET", `/sites/${hostname}:${pathname.replace(/\/+$/, "")}`);
  const lists = await graph("GET", `/sites/${site.id}/lists?$top=200`);
  const list = lists.value.find((l) => l.displayName === "Products");
  if (!list) throw new Error("SharePoint list 'Products' not found");
  const base = `/sites/${site.id}/lists/${list.id}/items`;

  const items = [];
  let next = `${base}?$expand=fields&$top=500`;
  while (next) {
    const page = await graph("GET", next);
    items.push(...page.value);
    next = page["@odata.nextLink"] || null;
  }

  console.log(APPLY ? "Applying changes…" : "Dry run (pass --apply to write):");
  for (const target of LANGUAGE_PRODUCTS) {
    const { Sku, ...fields } = target;
    const matches = items.filter((i) => String(i.fields?.Sku || "").toUpperCase() === Sku);

    if (!matches.length) {
      const level = Sku.replace("SCCG-LAN-", "");
      const createFields = {
        Sku,
        Description: `Standard ${level} level German language course led by a language teacher.`,
        Unit: "Course",
        SessionsCount: 1,
        Category: "Training & Language",
        IsAvailable: true,
        SalesTags: `include:${level} course material,include:Live classes,include:Certificate`,
        ...fields,
      };
      console.log(`  CREATE ${Sku}: €${fields.RetailPriceEur} / ৳${fields.RetailPriceBdt}`);
      if (APPLY) await graph("POST", base, { fields: createFields });
      continue;
    }

    for (const item of matches) {
      const before = `€${item.fields.RetailPriceEur ?? "-"} / ৳${item.fields.RetailPriceBdt ?? "-"}`;
      console.log(`  UPDATE ${Sku} (item ${item.id}): ${before} → €${fields.RetailPriceEur} / ৳${fields.RetailPriceBdt}`);
      if (APPLY) await graph("PATCH", `${base}/${item.id}/fields`, { ...fields, IsAvailable: true });
    }
  }
  console.log(APPLY ? "✅ Language prices updated." : "No changes written.");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
