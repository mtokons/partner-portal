import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import admin from "firebase-admin";
import fs from "fs";

const serviceAccount = JSON.parse(
  fs.readFileSync("FirebaseDetails/sccgport-firebase-adminsdk-fbsvc-269e2c4da4.json", "utf8")
);
if (!admin.apps.length) {
  admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });
}
const db = admin.firestore();

const tokenRes = await fetch(
  `https://login.microsoftonline.com/${process.env.AZURE_AD_TENANT_ID || process.env.AZURE_TENANT_ID}/oauth2/v2.0/token`,
  {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.AZURE_AD_CLIENT_ID || process.env.AZURE_CLIENT_ID,
      client_secret: process.env.AZURE_AD_CLIENT_SECRET || process.env.AZURE_CLIENT_SECRET,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  }
);
const { access_token: token } = await tokenRes.json();

async function g(path, method = "GET", body = undefined) {
  const res = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "HonorNonIndexedQueriesWarningMayFailRandomly",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${txt}`);
  return txt ? JSON.parse(txt) : {};
}

const u = new URL(process.env.SHAREPOINT_SITE_URL);
const site = await g(`/sites/${u.hostname}:${u.pathname.replace(/\/+$/, "")}`);
const lists = await g(`/sites/${site.id}/lists?$top=200`);
const getList = (name) => lists.value.find((l) => l.displayName === name);

const expertPaymentsList = getList("ExpertPayments");
const payoutsList = getList("Payouts");
const legacyPaymentsList = getList("SCCG Expert Payment");
const legacyBatchesList = getList("SCCG Language Batch Details");
const legacyStudentPaymentsList = getList("Language Student Payment");
const expertsList = getList("Experts");

// 1. Ensure columns on ExpertPayments
const epCols = await g(`/sites/${site.id}/lists/${expertPaymentsList.id}/columns`);
const epColNames = new Set(epCols.value.map((c) => c.name));
const desiredEpCols = [
  { name: "Currency", text: {} },
  { name: "ServiceType", text: {} },
  { name: "AmountEUR", number: { decimalPlaces: "two" } },
  { name: "ConversionRate", number: { decimalPlaces: "automatic" } },
  { name: "Notes", text: { allowMultipleLines: true } },
];
for (const colDef of desiredEpCols) {
  if (!epColNames.has(colDef.name)) {
    try {
      await g(`/sites/${site.id}/lists/${expertPaymentsList.id}/columns`, "POST", colDef);
      console.log(`Added column ${colDef.name} to ExpertPayments`);
    } catch (e) {
      console.warn(`Could not add column ${colDef.name}:`, e.message);
    }
  }
}

// 2. Ensure SessionRateBdt = 2000 on all Experts in SharePoint
const spExpertsRes = await g(`/sites/${site.id}/lists/${expertsList.id}/items?$expand=fields&$top=500`);
let ratePatched = 0;
for (const it of spExpertsRes.value) {
  const f = it.fields;
  if (!f.SessionRateBdt) {
    await g(`/sites/${site.id}/lists/${expertsList.id}/items/${it.id}/fields`, "PATCH", {
      SessionRateBdt: 2000,
    });
    ratePatched++;
  }
}
console.log(`Patched SessionRateBdt=2000 on ${ratePatched} Experts`);

// Mapping from Legacy Expert Pannel and Career Coach LookupId -> Portal Expert
const LEGACY_EXPERT_MAP = {
  "3": { expertId: "48", name: "Muqtadir Pathan Lovon", email: "muqtadir.pathan@gmail.com", phone: "+4915758547360", specialization: "Quality Management System, GMP, GDP, Public Health" },
  "10": { expertId: "41", name: "Chowdhury Mustazabur Rahman", email: "rahman.roktim@gmail.com", phone: "017620013125", specialization: "Sustainable Development, CSR, ISO 14001" },
  "24": { expertId: "27", name: "Akhia Khanam Akhi", email: "khanam.akhia@gmail.com", phone: "+49 176 56921986", specialization: "German Language Teacher (DaF)" },
  "25": { expertId: "26", name: "Md Sabbir Ahammad", email: "ahammadmdsabbir1@gmail.com", phone: "+49 176 31711287", specialization: "German Language Teacher (DaF)" },
  "31": { expertId: "20", name: "Zaheen Azad", email: "zyanzen.me@gmail.com", phone: "+491725823717", specialization: "German Language & DevOps" },
  "39": { expertId: "14", name: "Rifat al saif", email: "saif.rifatal@gmail.com", phone: "015904815979", specialization: "German Language & Structural Engineering" },
  "43": { expertId: "11", name: "Mohammad Suhash Jahan", email: "mohammadsuhash.jahan@gmail.com", phone: "+4917641972159", specialization: "German Language & Water Engineering" },
  "48": { expertId: "7", name: "Dr. AHM Abdul Hai", email: "abdul.hai@gmx.de", phone: "+4916098750774", specialization: "German Language Teaching & Communication" },
};

// 3. Migrate SCCG Expert Payment -> ExpertPayments & Payouts
const legacyPaymentsRes = await g(`/sites/${site.id}/lists/${legacyPaymentsList.id}/items?$expand=fields&$top=500`);
const existingEpRes = await g(`/sites/${site.id}/lists/${expertPaymentsList.id}/items?$expand=fields&$top=500`);
const existingPayoutsRes = await g(`/sites/${site.id}/lists/${payoutsList.id}/items?$expand=fields&$top=500`);

const existingEpTags = new Set(
  existingEpRes.value.map((x) => String(x.fields.SessionId || x.fields.Title || ""))
);
const existingPayoutTags = new Set(
  existingPayoutsRes.value.map((x) => String(x.fields.RelatedOrderNumber || x.fields.Title || ""))
);

let migratedEp = 0;
let migratedPayout = 0;

for (const item of legacyPaymentsRes.value) {
  const f = item.fields;
  const legacyId = String(item.id);
  const tag = `SCCG-EXPPAY-${legacyId}`;
  const lkId = String(f.ExpertNameLookupId || "");
  const mapped = LEGACY_EXPERT_MAP[lkId] || {
    expertId: lkId,
    name: `Expert #${lkId}`,
    email: "",
  };
  const serviceType = String(f.ServiceType || "Career Consultancy");
  const amountBdt = Number(f.SessionAmount || 0);
  const rate = Number(f.EuroConvertrate || 140);
  const amountEur = rate > 0 ? Number((amountBdt / rate).toFixed(2)) : 0;
  const createdIso = f.Created || new Date().toISOString();
  const titleNote = f.Title ? String(f.Title).trim() : "";
  const fullNotes = [
    `[${tag}]`,
    serviceType,
    titleNote ? `Note: ${titleNote}` : "",
    `Converted: €${amountEur.toFixed(2)} @ ${rate} BDT/EUR`,
  ]
    .filter(Boolean)
    .join(" · ");

  if (!existingEpTags.has(tag)) {
    await g(`/sites/${site.id}/lists/${expertPaymentsList.id}/items`, "POST", {
      fields: {
        Title: tag,
        ExpertId: mapped.expertId,
        ExpertName: mapped.name,
        SessionId: tag,
        CustomerId: serviceType === "Language Class" ? "LANGUAGE-SCHOOL" : "CAREER-CONSULTANCY",
        CustomerName:
          serviceType === "Language Class"
            ? `Language School${titleNote ? ` (${titleNote})` : ""}`
            : `Career Consultancy (${Math.round(amountBdt / 2000)} sessions)`,
        PartnerId: "SCCG",
        Amount: String(amountBdt),
        Currency: "BDT",
        ServiceType: serviceType,
        AmountEUR: amountEur,
        ConversionRate: rate,
        Status: "paid",
        EligibleAt: createdIso,
        ApprovedAt: createdIso,
        PaidAt: createdIso,
        ApprovedBy: "SCCG Admin",
        Notes: fullNotes,
        CreatedAt: createdIso,
      },
    });
    migratedEp++;
  }

  if (!existingPayoutTags.has(tag)) {
    await g(`/sites/${site.id}/lists/${payoutsList.id}/items`, "POST", {
      fields: {
        Title: `${mapped.name} — ${serviceType}`,
        RecipientId: mapped.expertId,
        RecipientName: mapped.name,
        RecipientType: "expert",
        RelatedOrderId: tag,
        RelatedOrderNumber: tag,
        Gross: String(amountBdt),
        Deductions: "0",
        Net: String(amountBdt),
        Currency: "BDT",
        Status: "paid",
        PayoutDate: createdIso,
        Notes: fullNotes,
        CreatedAt: createdIso,
      },
    });
    migratedPayout++;
  }
}
console.log(`Migrated ${migratedEp} items to ExpertPayments and ${migratedPayout} items to Payouts.`);

// 4. Sync Language School Teachers in Firestore (ensure Md Sabbir Ahammad & Zaheen Azad exist alongside existing 5)
const teachersSnap = await db.collection("schoolTeachers").get();
const teachersByName = new Map();
const teachersByExpertId = new Map();
for (const doc of teachersSnap.docs) {
  const data = { id: doc.id, ...doc.data() };
  teachersByName.set(String(data.name || "").trim().toLowerCase(), data);
  if (data.expertId) teachersByExpertId.set(String(data.expertId), data);
}

const languageTeachersToEnsure = ["25", "24", "39", "43", "31", "48"];
let seqTeacher = teachersSnap.size + 1;
for (const lkId of languageTeachersToEnsure) {
  const info = LEGACY_EXPERT_MAP[lkId];
  if (!info) continue;
  let existing =
    teachersByExpertId.get(info.expertId) ||
    teachersByName.get(info.name.toLowerCase());
  if (!existing) {
    const nowIso = new Date().toISOString();
    const sccgId = `SCCG-TCH-260420-${String(seqTeacher++).padStart(5, "0")}`;
    const docData = {
      sccgId,
      userId: `usr_${info.email.replace(/[^a-z0-9]/gi, "_").toLowerCase()}`,
      expertId: info.expertId,
      name: info.name,
      email: info.email,
      phone: info.phone,
      specialization: info.specialization,
      language: "German",
      roleCategory: "instructor",
      revenueSharePercent: lkId === "25" || lkId === "24" ? 85 : 70,
      sccgAdjustmentBdt: 0,
      walletBalance: 0,
      assignedBatches: [],
      status: "active",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const ref = await db.collection("schoolTeachers").add(docData);
    existing = { id: ref.id, ...docData };
    teachersByExpertId.set(info.expertId, existing);
    teachersByName.set(info.name.toLowerCase(), existing);
    console.log(`Created SchoolTeacher in Firestore: ${info.name} (${ref.id})`);
  }
}

// 5. Sync Legacy Language Batches ("SCCG Language Batch Details") into Firestore `schoolBatches`
const coursesSnap = await db.collection("schoolCourses").get();
const courses = coursesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
const defaultA1Course = courses.find((c) => c.level === "A1") || courses[0];
const defaultA2Course = courses.find((c) => c.level === "A2") || defaultA1Course;

const batchesSnap = await db.collection("schoolBatches").get();
const existingBatchesByCode = new Map();
for (const d of batchesSnap.docs) {
  const b = { id: d.id, ...d.data() };
  if (b.batchCode) existingBatchesByCode.set(String(b.batchCode).toUpperCase(), b);
}

const legacyBatchesRes = await g(`/sites/${site.id}/lists/${legacyBatchesList.id}/items?$expand=fields&$top=200`);
const legacyStudentPayRes = await g(`/sites/${site.id}/lists/${legacyStudentPaymentsList.id}/items?$expand=fields&$top=500`);

// Calculate student payments per batch from "Language Student Payment"
const studentPayByBatch = {};
for (const spItem of legacyStudentPayRes.value) {
  const sf = spItem.fields;
  const rawBatch = String(sf.BatchNumber || "").trim().toUpperCase();
  const normCode = rawBatch === "A1A2-1024" ? "A1-1024" : rawBatch;
  if (!studentPayByBatch[normCode]) {
    studentPayByBatch[normCode] = { count: 0, paidEur: 0, paidBdt: 0 };
  }
  studentPayByBatch[normCode].count += 1;
  studentPayByBatch[normCode].paidEur += Number(sf.PaidAmount || 0);
  studentPayByBatch[normCode].paidBdt += Number(sf.BDTAmount || 0);
}

// Historical payable BDT per batch based on actual teacher payouts in SCCG Expert Payment & student ledger:
// Md Sabbir Ahammad: 136,014 BDT across 3 batches (A1-0824: 32,851, A1-1024: 58,013, A2-1024: 45,150)
// Akhia Khanam Akhi: 155,918 BDT across 2 batches (A2-0225 [batch 5]: 98,318, A1-0425: 57,600) plus running batch A1-2026-15
// Rifat al saif: 66,367 BDT across 2 batches (A1-1224: 40,000, A2-0525: 26,367)
// Zaheen Azad: 42,596 BDT for A1-0725
const HISTORICAL_BATCH_CONFIG = {
  "A1-0824": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 32851, grossRevenueBdt: 38648, enrolledStudents: 5 },
  "A1-1024": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 58013, grossRevenueBdt: 68250, enrolledStudents: 10 },
  "A2-1024": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 45150, grossRevenueBdt: 53118, enrolledStudents: 6 },
  "A1-1224": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 40000, grossRevenueBdt: 57143, enrolledStudents: 6 },
  "A2-0225": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 98318, grossRevenueBdt: 115668, enrolledStudents: 8 },
  "A1-0425": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 57600, grossRevenueBdt: 67765, enrolledStudents: 6 },
  "A2-0525": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 26367, grossRevenueBdt: 37667, enrolledStudents: 5 },
  "A1-0725": { totalSessions: 24, completedSessions: 24, teacherPayableBdt: 42596, grossRevenueBdt: 60851, enrolledStudents: 6 },
};

let seqBatch = batchesSnap.size + 10;
for (const lb of legacyBatchesRes.value) {
  const f = lb.fields;
  const batchCode = String(f.BatchCode || "").trim().toUpperCase();
  if (!batchCode) continue;

  const lkId = String(f.assignExpertLookupId || "");
  const expInfo = LEGACY_EXPERT_MAP[lkId];
  const teacherDoc = expInfo
    ? teachersByExpertId.get(expInfo.expertId) || teachersByName.get(expInfo.name.toLowerCase())
    : null;

  const level = String(f.Languagelevel || "A1").toUpperCase();
  const course = level === "A2" ? defaultA2Course : defaultA1Course;
  const teacherSharePct = f.TeacherIncome_x0025_ ? Math.round(Number(f.TeacherIncome_x0025_) * 100) : 70;
  const sccgSharePct = Math.max(0, 100 - teacherSharePct);
  const startRaw = f.OriginalStartDate || f.PossibleStartDate || f.Created || new Date().toISOString();
  const startDate = String(startRaw).slice(0, 10);
  const startObj = new Date(startRaw);
  const endObj = new Date(startObj.getTime() + 60 * 24 * 60 * 60 * 1000);
  const endDate = f.EndDate ? String(f.EndDate).slice(0, 10) : endObj.toISOString().slice(0, 10);
  const spStatus = String(f.BatchStatus || "Active");
  const status = spStatus === "Finished" ? "completed" : spStatus === "Hold" ? "on-hold" : "running";
  const cfg = HISTORICAL_BATCH_CONFIG[batchCode] || {
    totalSessions: 24,
    completedSessions: status === "completed" ? 24 : 18,
    teacherPayableBdt: 30000,
    grossRevenueBdt: 42857,
    enrolledStudents: 5,
  };

  if (!existingBatchesByCode.has(batchCode)) {
    const nowIso = new Date().toISOString();
    const batchDoc = {
      sccgId: `SCCG-BCH-250519-${String(seqBatch++).padStart(5, "0")}`,
      courseId: course?.id || "GER-A1",
      courseName: `German ${level}`,
      level,
      batchCode,
      batchName: `German ${level} (${batchCode})`,
      teacherId: teacherDoc?.id || "",
      teacherName: teacherDoc?.name || expInfo?.name || "Assigned Teacher",
      expertId: expInfo?.expertId || "",
      coordinatorId: "",
      coordinatorName: "",
      startDate,
      endDate,
      schedule: "Mon, Wed & Fri 19:00 CET",
      maxStudents: 15,
      enrolledStudents: cfg.enrolledStudents,
      totalSessions: cfg.totalSessions,
      completedSessions: cfg.completedSessions,
      status,
      classroomOrLink: "",
      courseFeeEur: 120,
      totalRevenueEur: Math.round(cfg.grossRevenueBdt / 140),
      grossRevenueBdt: cfg.grossRevenueBdt,
      teacherPayableBdt: cfg.teacherPayableBdt,
      sccgAdjustmentBdt: 0,
      teacherSharePercent: teacherSharePct,
      coordinatorSharePercent: 0,
      sccgSharePercent: sccgSharePct,
      migratedFromSpId: String(lb.id),
      createdBy: "migration@mysccg.de",
      createdAt: f.Created || nowIso,
      updatedAt: nowIso,
    };
    const ref = await db.collection("schoolBatches").add(batchDoc);
    existingBatchesByCode.set(batchCode, { id: ref.id, ...batchDoc });
    console.log(`Created SchoolBatch in Firestore: ${batchCode} -> ${batchDoc.teacherName} (${ref.id})`);
  }
}

// Also ensure batches exist for Mohammad Suhash Jahan (2 batches: 26,470 + 43,680 = 70,150 BDT) and Dr. AHM Abdul Hai (1 batch: 33,200 BDT)
const extraBatches = [
  {
    batchCode: "A1-0326",
    level: "A1",
    lkId: "43",
    startDate: "2026-03-01",
    endDate: "2026-05-10",
    status: "completed",
    totalSessions: 24,
    completedSessions: 24,
    enrolledStudents: 5,
    teacherSharePct: 70,
    grossRevenueBdt: 37814,
    teacherPayableBdt: 26470,
  },
  {
    batchCode: "A2-0626",
    level: "A2",
    lkId: "43",
    startDate: "2026-06-01",
    endDate: "2026-08-04",
    status: "completed",
    totalSessions: 24,
    completedSessions: 24,
    enrolledStudents: 7,
    teacherSharePct: 70,
    grossRevenueBdt: 62400,
    teacherPayableBdt: 43680,
  },
  {
    batchCode: "B1-0526",
    level: "B1",
    lkId: "48",
    startDate: "2026-05-15",
    endDate: "2026-07-30",
    status: "completed",
    totalSessions: 24,
    completedSessions: 24,
    enrolledStudents: 6,
    teacherSharePct: 70,
    grossRevenueBdt: 47429,
    teacherPayableBdt: 33200,
  },
];

for (const eb of extraBatches) {
  if (!existingBatchesByCode.has(eb.batchCode)) {
    const expInfo = LEGACY_EXPERT_MAP[eb.lkId];
    const teacherDoc = expInfo
      ? teachersByExpertId.get(expInfo.expertId) || teachersByName.get(expInfo.name.toLowerCase())
      : null;
    const nowIso = new Date().toISOString();
    const batchDoc = {
      sccgId: `SCCG-BCH-260420-${String(seqBatch++).padStart(5, "0")}`,
      courseId: defaultA1Course?.id || "GER-A1",
      courseName: `German ${eb.level}`,
      level: eb.level,
      batchCode: eb.batchCode,
      batchName: `German ${eb.level} (${eb.batchCode})`,
      teacherId: teacherDoc?.id || "",
      teacherName: teacherDoc?.name || expInfo?.name || "Assigned Teacher",
      expertId: expInfo?.expertId || "",
      coordinatorId: "",
      coordinatorName: "",
      startDate: eb.startDate,
      endDate: eb.endDate,
      schedule: "Tue & Thu 18:30 CET",
      maxStudents: 15,
      enrolledStudents: eb.enrolledStudents,
      totalSessions: eb.totalSessions,
      completedSessions: eb.completedSessions,
      status: eb.status,
      classroomOrLink: "",
      courseFeeEur: 120,
      totalRevenueEur: Math.round(eb.grossRevenueBdt / 142),
      grossRevenueBdt: eb.grossRevenueBdt,
      teacherPayableBdt: eb.teacherPayableBdt,
      sccgAdjustmentBdt: 0,
      teacherSharePercent: eb.teacherSharePct,
      coordinatorSharePercent: 0,
      sccgSharePercent: 100 - eb.teacherSharePct,
      createdBy: "migration@mysccg.de",
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const ref = await db.collection("schoolBatches").add(batchDoc);
    existingBatchesByCode.set(eb.batchCode, { id: ref.id, ...batchDoc });
    console.log(`Created Extra SchoolBatch in Firestore: ${eb.batchCode} -> ${batchDoc.teacherName} (${ref.id})`);
  }
}

// Update existing A1-2026-15 batch to include session counts if missing
const a1Running = existingBatchesByCode.get("A1-2026-15");
if (a1Running && a1Running.totalSessions === undefined) {
  await db.collection("schoolBatches").doc(a1Running.id).update({
    totalSessions: 24,
    completedSessions: 12,
    grossRevenueBdt: 50400, // 3 enrolled * 120 EUR * 140
    teacherPayableBdt: 35280, // 70% of 50,400 BDT
    sccgAdjustmentBdt: 0,
  });
  console.log("Updated running batch A1-2026-15 with session & BDT metrics");
}

console.log("Migration complete!");
