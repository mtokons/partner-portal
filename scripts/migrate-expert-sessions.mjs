/**
 * One-time & idempotent migration of `Expert_Session.xlsx` into SharePoint:
 * 1. Ensures `UpdatedByRabiulCount` and `HistoricalLoggedCount` columns exist on `Experts`.
 * 2. Ensures all 43 experts from the Excel sheet exist in `Experts` (creates missing ones:
 *    Faisal Shahed, Md Masud Rana, Mohsin Morad, External).
 * 3. Updates `UpdatedByRabiulCount`, `HistoricalLoggedCount`, and `TotalSessionsCompleted` on `Experts`.
 * 4. Migrates all 57 historical session log rows (rows 7–63, cols B–F) into `Sessions`
 *    with idempotent reference marker `[HIST-XLSX-R{row}]` in Notes, status `completed`,
 *    linked to the matched ExpertId & Client/Candidate where available.
 */
import { ConfidentialClientApplication } from "@azure/msal-node";
import { readFileSync } from "fs";
import zlib from "zlib";

for (const line of readFileSync(".env.local", "utf-8").split(/\r?\n/)) {
  const m = line.match(/^([^=#]+)=(.*)$/);
  if (m) {
    let v = m[2].trim();
    if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
    process.env[m[1].trim()] ??= v;
  }
}

const EXCEL_PATH = process.argv[2] || "c:\\Users\\md.hasnain\\Downloads\\Expert_Session.xlsx";

function readZip(buffer) {
  const files = {};
  let eocd = buffer.length - 22;
  while (eocd >= 0 && buffer.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const cdCount = buffer.readUInt16LE(eocd + 10);
  let cdOffset = buffer.readUInt32LE(eocd + 16);
  for (let i = 0; i < cdCount; i++) {
    const method = buffer.readUInt16LE(cdOffset + 10);
    const compSize = buffer.readUInt32LE(cdOffset + 20);
    const nameLen = buffer.readUInt16LE(cdOffset + 28);
    const extraLen = buffer.readUInt16LE(cdOffset + 30);
    const commentLen = buffer.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = buffer.readUInt32LE(cdOffset + 42);
    const name = buffer.slice(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf8");
    const lNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const lExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const compData = buffer.slice(dataStart, dataStart + compSize);
    files[name] = method === 0 ? compData : zlib.inflateRawSync(compData);
    cdOffset += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const decodeXml = (s) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));

function colToIdx(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

function parseExcelRows(filePath) {
  const buf = readFileSync(filePath);
  const files = readZip(buf);
  const sharedStrings = [];
  if (files["xl/sharedStrings.xml"]) {
    const ssXml = files["xl/sharedStrings.xml"].toString("utf8");
    for (const si of ssXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
      const texts = [...si[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1]));
      sharedStrings.push(texts.join(""));
    }
  }
  const xml = files["xl/worksheets/sheet1.xml"].toString("utf8");
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const rNum = Number(rm[1]);
    const rowCells = [];
    for (const cm of rm[2].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cm[1];
      const inner = cm[2];
      const ref = attrs.match(/\br="([A-Z]+)\d+"/)?.[1] || "A";
      const t = attrs.match(/\bt="([^"]+)"/)?.[1] || "";
      const cIdx = colToIdx(ref);
      let val = "";
      if (t === "s") {
        const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        val = v !== undefined ? sharedStrings[Number(v)] : "";
      } else if (t === "inlineStr") {
        val = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXml(x[1])).join("");
      } else {
        const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        val = v !== undefined ? decodeXml(v) : "";
      }
      rowCells[cIdx] = val;
    }
    rows.push({ row: rNum, cells: rowCells });
  }
  return rows;
}

function excelSerialToIso(serial) {
  const n = Number(serial);
  if (!Number.isFinite(n) || n < 30000) return new Date().toISOString();
  // Excel epoch: 1899-12-30 UTC
  const ms = Date.UTC(1899, 11, 30) + Math.round(n * 86400 * 1000);
  // Set 12:00 UTC so timezone shifts never move the calendar date
  const d = new Date(ms);
  d.setUTCHours(12, 0, 0, 0);
  return d.toISOString();
}

function parseSessionNumber(ord) {
  const m = String(ord || "").match(/(\d+)/);
  return m ? Number(m[1]) : 1;
}

const normName = (s) =>
  String(s || "")
    .replace(/\u00a0/g, " ")
    .replace(/^dr\.?\s+/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const cca = new ConfidentialClientApplication({
  auth: {
    clientId: process.env.AZURE_AD_CLIENT_ID,
    authority: `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID}`,
    clientSecret: process.env.AZURE_AD_CLIENT_SECRET,
  },
});

async function g(method, url, body) {
  const { accessToken } = await cca.acquireTokenByClientCredential({
    scopes: ["https://graph.microsoft.com/.default"],
  });
  const res = await fetch(url.startsWith("http") ? url : `https://graph.microsoft.com/v1.0${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`${method} ${url} -> ${res.status}: ${txt}`);
  }
  return res.status === 204 ? null : res.json();
}

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const site = await g("GET", `/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "")}`);
const siteId = site.id;

// 1. Ensure columns on Experts list
const expCols = (await g("GET", `/sites/${siteId}/lists/Experts/columns`)).value;
const colNames = new Set(expCols.map((c) => c.name));
for (const colDef of [
  { name: "UpdatedByRabiulCount", number: { decimalPlaces: "none" } },
  { name: "HistoricalLoggedCount", number: { decimalPlaces: "none" } },
]) {
  if (!colNames.has(colDef.name)) {
    await g("POST", `/sites/${siteId}/lists/Experts/columns`, colDef);
    console.log(`Added column ${colDef.name} to Experts list`);
  }
}

// 2. Parse Excel rows
const rows = parseExcelRows(EXCEL_PATH);
const logRows = [];
const summaryRows = [];

for (const r of rows) {
  if (r.row < 7) continue;
  const dateSerial = r.cells[1];
  const sessionOrd = r.cells[2];
  const sessionTypeRaw = r.cells[3];
  const candidateName = String(r.cells[4] || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  const expertName = String(r.cells[5] || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (dateSerial && candidateName && expertName) {
    logRows.push({
      excelRow: r.row,
      dateIso: excelSerialToIso(dateSerial),
      sessionOrd: String(sessionOrd || "1st").trim(),
      sessionNumber: parseSessionNumber(sessionOrd),
      sessionType: String(sessionTypeRaw || "").trim() || "Professional",
      candidateName,
      expertName,
    });
  }

  const sumExpert = String(r.cells[9] || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (sumExpert && sumExpert.toLowerCase() !== "grand total") {
    summaryRows.push({
      expertName: sumExpert,
      loggedCount: Number(r.cells[10] || 0),
      updatedByRabiul: Number(r.cells[11] || 0),
      totalSessions: Number(r.cells[12] || 0),
    });
  }
}

console.log(`Parsed ${logRows.length} session log rows and ${summaryRows.length} expert summary rows from Excel.`);

// 3. Load current Experts & ensure all 43 exist
let spExperts = (await g("GET", `/sites/${siteId}/lists/Experts/items?$expand=fields&$top=500`)).value;

function findMatchingExpert(name) {
  const n = normName(name);
  // Prefer exact normalized match first (choosing earliest/primary ID when duplicates exist)
  const exact = spExperts.find((e) => normName(e.fields.Name || e.fields.Title) === n);
  if (exact) return exact;
  // Special aliases
  if (n === "md hasnain") return spExperts.find((e) => String(e.id) === "17") || spExperts.find((e) => String(e.id) === "5");
  if (n === "iqbal kaiser") return spExperts.find((e) => normName(e.fields.Name || e.fields.Title).includes("iqbal kaiser"));
  if (n === "salman farshi") return spExperts.find((e) => normName(e.fields.Name || e.fields.Title).includes("salman farshi"));
  return spExperts.find((e) => {
    const en = normName(e.fields.Name || e.fields.Title);
    return en && (en.includes(n) || n.includes(en));
  });
}

const MISSING_DEFAULTS = {
  "faisal shahed": {
    Name: "Faisal Shahed",
    Title: "Faisal Shahed",
    Email: "shahed.faisal@yahoo.com",
    Phone: "+4917666151086",
    Specialization: "Project Management, Industrial Engineering, Manufacturing Engineering, Lean Management, Production Management",
    Status: "active",
    Rating: 5,
    RatePerSession: 20,
    SessionRateBdt: 2000,
  },
  "md masud rana": {
    Name: "Md Masud Rana",
    Title: "Md Masud Rana",
    Email: "masud.rana@mysccg.de",
    Phone: "",
    Specialization: "Academic & Career Consultation",
    Status: "active",
    Rating: 5,
    RatePerSession: 20,
    SessionRateBdt: 2000,
  },
  "mohsin morad": {
    Name: "Mohsin Morad",
    Title: "Mohsin Morad",
    Email: "mohsin.morad@mysccg.de",
    Phone: "",
    Specialization: "Academic & Higher Education Consultation",
    Status: "active",
    Rating: 5,
    RatePerSession: 20,
    SessionRateBdt: 2000,
  },
  external: {
    Name: "External",
    Title: "External",
    Email: "external.expert@mysccg.de",
    Phone: "",
    Specialization: "External Guest Expert",
    Status: "active",
    Rating: 5,
    RatePerSession: 20,
    SessionRateBdt: 2000,
  },
};

for (const sRow of summaryRows) {
  let match = findMatchingExpert(sRow.expertName);
  if (!match) {
    const key = normName(sRow.expertName);
    const def = MISSING_DEFAULTS[key] || {
      Name: sRow.expertName,
      Title: sRow.expertName,
      Email: "",
      Specialization: "Career Consultation",
      Status: "active",
      Rating: 5,
      RatePerSession: 20,
      SessionRateBdt: 2000,
    };
    const created = await g("POST", `/sites/${siteId}/lists/Experts/items`, {
      fields: {
        ...def,
        CreatedAt: new Date().toISOString(),
      },
    });
    console.log(`Created missing expert in SharePoint: #${created.id} ${sRow.expertName}`);
    spExperts = (await g("GET", `/sites/${siteId}/lists/Experts/items?$expand=fields&$top=500`)).value;
    match = findMatchingExpert(sRow.expertName);
  }
}

// 4. Migrate the 57 session log rows into SharePoint Sessions list (idempotent by [HIST-XLSX-R{row}])
const existingSessions = (await g("GET", `/sites/${siteId}/lists/Sessions/items?$expand=fields&$top=999`)).value;
const clients = (await g("GET", `/sites/${siteId}/lists/Clients/items?$expand=fields&$top=500`)).value;
const candidates = (await g("GET", `/sites/${siteId}/lists/Candidates/items?$expand=fields&$top=500`)).value;

function findClientOrCandidateId(name) {
  const n = normName(name);
  const cMatch = candidates.find((c) => normName(c.fields.FullName || c.fields.Title) === n);
  if (cMatch) return String(cMatch.id);
  const clMatch = clients.find((c) => normName(c.fields.Name || c.fields.Title) === n);
  if (clMatch) return String(clMatch.id);
  return `hist-client-${n.replace(/[^a-z0-9]+/g, "-")}`;
}

let createdSessions = 0;
let updatedSessions = 0;

for (const row of logRows) {
  const tag = `[HIST-XLSX-R${row.excelRow}]`;
  const expMatch = findMatchingExpert(row.expertName);
  const expertId = expMatch ? String(expMatch.id) : "";
  const canonicalExpertName = expMatch ? String(expMatch.fields.Name || expMatch.fields.Title || row.expertName) : row.expertName;
  const customerId = findClientOrCandidateId(row.candidateName);
  const isAcademic = /academic/i.test(row.sessionType);
  const candidateType = isAcademic ? "Student Visa" : "Ausbildung / Opportunity Card";
  const typeLabel = row.sessionType && row.sessionType !== "" ? row.sessionType : "Professional";
  const sessionTitle = `${row.sessionOrd} ${typeLabel} Session — ${row.candidateName}`;
  const notesPayload = `Historical session imported from Expert_Session.xlsx (${row.sessionOrd} ${typeLabel} Session) ${tag}\n\n---SCCG_META---${JSON.stringify({
    candidateType,
    sessionTitle,
  })}`;

  const existing = existingSessions.find((s) => String(s.fields?.Notes || "").includes(tag));
  const fields = {
    Title: sessionTitle,
    CustomerPackageId: customerId,
    CustomerId: customerId,
    CustomerName: row.candidateName,
    ExpertId: expertId,
    ExpertName: canonicalExpertName,
    PartnerId: "SCCG",
    SessionNumber: row.sessionNumber,
    TotalSessions: 5,
    ScheduledAt: row.dateIso,
    CompletedAt: row.dateIso,
    DurationMinutes: 60,
    Status: "completed",
    Notes: notesPayload,
    CreatedAt: row.dateIso,
  };

  if (existing) {
    await g("PATCH", `/sites/${siteId}/lists/Sessions/items/${existing.id}/fields`, fields);
    updatedSessions++;
  } else {
    await g("POST", `/sites/${siteId}/lists/Sessions/items`, { fields });
    createdSessions++;
  }
}

console.log(`Sessions migration complete: ${createdSessions} created, ${updatedSessions} updated.`);

// 5. Update Experts list with HistoricalLoggedCount, UpdatedByRabiulCount, and TotalSessionsCompleted
const allSessionsNow = (await g("GET", `/sites/${siteId}/lists/Sessions/items?$expand=fields&$top=999`)).value;

for (const sRow of summaryRows) {
  const expMatch = findMatchingExpert(sRow.expertName);
  if (!expMatch) continue;
  const eid = String(expMatch.id);
  const enameNorm = normName(expMatch.fields.Name || expMatch.fields.Title);
  const portalCompletedCount = allSessionsNow.filter((s) => {
    const st = String(s.fields?.Status || "").toLowerCase();
    if (st !== "completed") return false;
    return String(s.fields?.ExpertId || "") === eid || normName(s.fields?.ExpertName) === enameNorm;
  }).length;

  const totalCombined = portalCompletedCount + sRow.updatedByRabiul;
  await g("PATCH", `/sites/${siteId}/lists/Experts/items/${eid}/fields`, {
    HistoricalLoggedCount: sRow.loggedCount,
    UpdatedByRabiulCount: sRow.updatedByRabiul,
    TotalSessionsCompleted: totalCombined,
  });
  console.log(
    `Updated Expert #${eid} (${expMatch.fields.Name || expMatch.fields.Title}): portalCompleted=${portalCompletedCount} (xlsxLogged=${sRow.loggedCount}) + rabiul=${sRow.updatedByRabiul} => total=${totalCombined}`
  );
}

console.log("All expert session data migrated successfully!");
