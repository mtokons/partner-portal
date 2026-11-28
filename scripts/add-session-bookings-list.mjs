/**
 * Creates the `SessionBookings` SharePoint list used by the 1-on-1 Session Booking system.
 * SlotKey is indexed + unique so SharePoint itself rejects a double booking.
 * Run: node scripts/add-session-bookings-list.mjs   (reads .env.local)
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
} catch (_) {}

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

async function resolveSiteId() {
  const { hostname, pathname } = new URL(process.env.SHAREPOINT_SITE_URL);
  let sitePath = pathname.replace(/\/+$/, "");
  if (!sitePath.startsWith("/")) sitePath = "/" + sitePath;
  return (await graphRequest("GET", `/sites/${hostname}:${sitePath}`)).id;
}

const COLUMNS = [
  { name: "SlotKey", text: {}, indexed: true, enforceUniqueValues: true },
  { name: "BookingDate", text: {}, indexed: true },
  { name: "BookingTime", text: {} },
  { name: "FullName", text: {} },
  { name: "Whatsapp", text: {} },
  { name: "Email", text: {} },
  { name: "Residence", text: {} },
  { name: "Profession", text: {} },
  { name: "Qualification", text: {} },
  { name: "Reason", text: { allowMultipleLines: true } },
  { name: "HeardFrom", text: {} },
  { name: "ReferencePerson", text: {} },
  { name: "BookingStatus", text: {} },
  { name: "AdminNotes", text: { allowMultipleLines: true } },
  { name: "MeetingUrl", text: {} },
  { name: "AssignedStaffId", text: {} },
  { name: "AssignedStaffName", text: {} },
  { name: "AssignedStaffEmail", text: {} },
  { name: "CreatedAt", dateTime: {} },
];

async function run() {
  const siteId = await resolveSiteId();
  console.log(`Site ID: ${siteId}\n`);

  const lists = await graphRequest("GET", `/sites/${siteId}/lists?$select=id,displayName`);
  let list = lists.value.find((l) => l.displayName === "SessionBookings");
  if (!list) {
    console.log("Creating 'SessionBookings' list...");
    list = await graphRequest("POST", `/sites/${siteId}/lists`, {
      displayName: "SessionBookings",
      list: { template: "genericList" },
      columns: COLUMNS,
    });
    console.log(`Created (${list.id}).`);
  } else {
    console.log(`List exists (${list.id}); adding any missing columns...`);
    const existing = await graphRequest("GET", `/sites/${siteId}/lists/${list.id}/columns?$select=name`);
    const have = new Set(existing.value.map((c) => c.name));
    for (const col of COLUMNS) {
      if (have.has(col.name)) continue;
      await graphRequest("POST", `/sites/${siteId}/lists/${list.id}/columns`, col);
      console.log(`  + ${col.name}`);
    }
  }

  const cols = await graphRequest("GET", `/sites/${siteId}/lists/${list.id}/columns?$select=name,indexed,enforceUniqueValues`);
  const slot = cols.value.find((c) => c.name === "SlotKey");
  console.log(`\nSlotKey indexed=${slot?.indexed} unique=${slot?.enforceUniqueValues}`);
  console.log("\nDone.");
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
