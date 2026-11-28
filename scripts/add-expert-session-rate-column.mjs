/**
 * Adds the SessionRateBdt (number) column to the Experts SP list.
 * Existing experts keep the default 2,000 BDT until an admin sets a rate.
 * Usage: node scripts/add-expert-session-rate-column.mjs
 */
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync } from "fs";

try {
  const envFile = readFileSync(".env.local", "utf-8");
  envFile.split(/\r?\n/).forEach((line) => {
    const match = line.match(/^([^=]+)=(.*)$/);
    if (match) {
      let val = match[2].trim();
      if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
      process.env[match[1].trim()] = val;
    }
  });
} catch {
  // rely on process env
}

const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
  },
});

async function graphRequest(method, url, body) {
  const { accessToken } = await cca.acquireTokenByClientCredential({ scopes: ["https://graph.microsoft.com/.default"] });
  const headers = { Authorization: `Bearer ${accessToken}` };
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(`https://graph.microsoft.com/v1.0${url}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) throw new Error(`Graph ${res.status}: ${await res.text()}`);
  return res.status !== 204 ? res.json() : null;
}

async function run() {
  const { hostname, pathname } = new URL(process.env.SHAREPOINT_SITE_URL);
  const sitePath = "/" + pathname.replace(/^\/+|\/+$/g, "");
  const site = await graphRequest("GET", `/sites/${hostname}:${sitePath}`);

  const lists = await graphRequest("GET", `/sites/${site.id}/lists`);
  const experts = lists.value.find((l) => l.displayName === "Experts" || l.name === "Experts");
  if (!experts) throw new Error("Experts list not found");

  const cols = await graphRequest("GET", `/sites/${site.id}/lists/${experts.id}/columns`);
  if (cols.value.some((c) => c.name === "SessionRateBdt")) {
    console.log("Column 'SessionRateBdt' already exists. Nothing to do.");
    return;
  }

  await graphRequest("POST", `/sites/${site.id}/lists/${experts.id}/columns`, {
    name: "SessionRateBdt",
    displayName: "SessionRateBdt",
    number: { decimalPlaces: "none", minimum: 0 },
  });
  console.log("✅ Added 'SessionRateBdt' column to Experts.");
}

run().catch((err) => {
  console.error("❌", err.message);
  process.exit(1);
});
