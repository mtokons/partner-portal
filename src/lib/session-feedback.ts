import jsPDF from "jspdf";
import type { Candidate, Session, SessionUser } from "@/types";
import { getCandidates, getSessionById, getSessionsByExpert } from "@/lib/sharepoint";
import {
  computeTotalScore,
  parseFeedbackSheet,
  type UniversalSessionFeedbackSheet,
} from "@/lib/session-feedback-template";

export async function resolveSessionCandidate(session: Session): Promise<Candidate | null> {
  const candidates = await getCandidates().catch(() => [] as Candidate[]);
  const ids = [session.customerId, session.customerPackageId].filter(Boolean).map(String);
  const name = (session.customerName || "").trim().toLowerCase();
  return (
    candidates.find((c) => ids.includes(String(c.id)) || ids.includes(String(c.sccgId))) ||
    (name ? candidates.find((c) => (c.fullName || "").trim().toLowerCase() === name) : undefined) ||
    null
  );
}

function isAdminOrStaff(user: SessionUser): boolean {
  const roles = (user.roles || [user.role]).map((r) => String(r).toLowerCase());
  return ["admin", "superadmin", "sccg-admin", "sccg-staff"].some((r) => roles.includes(r));
}

/** Returns the session if the user is admin/staff or the assigned expert; otherwise null. */
export async function getAuthorizedFeedbackSession(user: SessionUser, sessionId: string): Promise<Session | null> {
  const session = await getSessionById(sessionId);
  if (!session) return null;
  if (isAdminOrStaff(user)) return session;
  const mine = await getSessionsByExpert(user.expertId || user.id, user.email, user.name);
  return mine.some((s) => s.id === session.id) ? session : null;
}

function fmtDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

function drawCheckbox(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
  size = 2.8,
  checkColor: [number, number, number] = [27, 46, 89]
) {
  doc.setDrawColor(80, 90, 110);
  doc.setLineWidth(0.25);
  if (checked) {
    doc.setFillColor(checkColor[0], checkColor[1], checkColor[2]);
    doc.rect(x, y - size + 0.5, size, size, "FD");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.text("v", x + size / 2, y - 0.1, { align: "center" });
  } else {
    doc.setFillColor(255, 255, 255);
    doc.rect(x, y - size + 0.5, size, size, "FD");
  }
}

function truncateLines(doc: jsPDF, text: string, maxWidth: number, maxLines: number): string[] {
  const raw = (text || "").trim();
  if (!raw) return [];
  const wrapped = doc.splitTextToSize(raw, maxWidth) as string[];
  return wrapped.slice(0, maxLines);
}

export function generateSessionFeedbackPdf(session: Session, candidate: Candidate | null): Uint8Array {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const w = doc.internal.pageSize.getWidth(); // 210
  const h = doc.internal.pageSize.getHeight(); // 297
  const margin = 10;
  const contentW = w - margin * 2; // 190

  const defaultCandidateName = [
    candidate?.fullName || session.customerName || "Candidate",
    candidate?.sccgId ? `(${candidate.sccgId})` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const defaultType = String(
    session.candidateType || candidate?.candidateType || candidate?.workflowCategory || "Student / Job Seeker"
  );
  const defaultTitle = `${session.sessionTitle || `Session ${session.sessionNumber}`} (${session.sessionNumber} of ${session.totalSessions || 1})`;
  const defaultDateDur = `${fmtDate(session.completedAt || session.scheduledAt)} / ${session.durationMinutes || 60} min`;

  const sheet: UniversalSessionFeedbackSheet = parseFeedbackSheet(session.expertNotes, {
    candidateNameOrId: defaultCandidateName,
    candidateTypeOrGoal: defaultType,
    sessionTitleOrNumber: defaultTitle,
    expertName: session.expertName || "SCCG Expert",
    dateAndDuration: defaultDateDur,
    status: session.status === "completed" ? "completed" : "completed",
  });

  // ── TOP BANNER ──────────────────────────────────────────────────────────────
  let y = 8;
  doc.setFillColor(27, 46, 89); // #1B2E59 deep navy
  doc.rect(margin, y, contentW, 11, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("SCCG CAREER LAB GERMANY  —  SESSION OVERVIEW", w / 2, y + 7, {
    align: "center",
  });
  y += 14.5;

  // ── STEP 1: SESSION DETAILS ─────────────────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(27, 46, 89);
  doc.text("STEP 1 — SESSION DETAILS", margin, y);
  y += 2;

  const s1Col1 = 35;
  const s1Col2 = 60;
  const s1Col3 = 35;
  const s1Col4 = contentW - s1Col1 - s1Col2 - s1Col3; // 60
  const s1RowH = 6.5;

  const step1Rows: Array<{
    l1: string;
    v1: string;
    l2: string;
    v2: string;
    isStatus?: boolean;
  }> = [
    {
      l1: "Candidate Name / ID",
      v1: sheet.candidateNameOrId || defaultCandidateName,
      l2: "Candidate Type / Goal",
      v2: sheet.candidateTypeOrGoal || defaultType,
    },
    {
      l1: "Session Title / No.",
      v1: sheet.sessionTitleOrNumber || defaultTitle,
      l2: "Expert Name",
      v2: sheet.expertName || session.expertName || "—",
    },
    {
      l1: "Date & Duration",
      v1: sheet.dateAndDuration || defaultDateDur,
      l2: "Status",
      v2: "",
      isStatus: true,
    },
  ];

  for (const r of step1Rows) {
    doc.setDrawColor(190, 200, 218);
    doc.setLineWidth(0.2);

    // Label 1
    doc.setFillColor(223, 232, 246);
    doc.rect(margin, y, s1Col1, s1RowH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(27, 46, 89);
    doc.text(r.l1, margin + 2, y + 4.3);

    // Value 1
    doc.setFillColor(255, 255, 255);
    doc.rect(margin + s1Col1, y, s1Col2, s1RowH, "FD");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.3);
    doc.setTextColor(30, 41, 59);
    const v1Text = truncateLines(doc, r.v1 || "—", s1Col2 - 4, 1)[0] || "—";
    doc.text(v1Text, margin + s1Col1 + 2, y + 4.3);

    // Label 2
    doc.setFillColor(223, 232, 246);
    doc.rect(margin + s1Col1 + s1Col2, y, s1Col3, s1RowH, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.3);
    doc.setTextColor(27, 46, 89);
    doc.text(r.l2, margin + s1Col1 + s1Col2 + 2, y + 4.3);

    // Value 2
    doc.setFillColor(255, 255, 255);
    doc.rect(margin + s1Col1 + s1Col2 + s1Col3, y, s1Col4, s1RowH, "FD");
    const vx = margin + s1Col1 + s1Col2 + s1Col3 + 2;
    if (r.isStatus) {
      const isCompleted = sheet.status !== "follow_up_needed";
      drawCheckbox(doc, vx, y + 4.3, isCompleted, 2.7);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text("Completed", vx + 4, y + 4.3);

      drawCheckbox(doc, vx + 22, y + 4.3, !isCompleted, 2.7);
      doc.text("Follow-up Needed", vx + 26, y + 4.3);
    } else {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.3);
      doc.setTextColor(30, 41, 59);
      const v2Text = truncateLines(doc, r.v2 || "—", s1Col4 - 4, 1)[0] || "—";
      doc.text(v2Text, vx, y + 4.3);
    }

    y += s1RowH;
  }

  y += 4;

  // ── STEP 2: CAPTURE THE FIVE CORE AREAS ────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(27, 46, 89);
  doc.text(
    "STEP 2 — CAPTURE THE FIVE CORE AREAS  (Write Short Bullet Points — Not Long Paragraphs)",
    margin,
    y
  );
  y += 2;

  const s2LeftW = 55;
  const s2RightW = contentW - s2LeftW; // 135
  const s2HeaderH = 6;

  doc.setFillColor(27, 46, 89);
  doc.setDrawColor(190, 200, 218);
  doc.rect(margin, y, s2LeftW, s2HeaderH, "FD");
  doc.rect(margin + s2LeftW, y, s2RightW, s2HeaderH, "FD");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.text("Core Area & Guiding Question", margin + 2, y + 4.1);
  doc.text("Expert Input (Fill in Clear, Specific Points)", margin + s2LeftW + 2, y + 4.1);
  y += s2HeaderH;

  // Helper to draw a Step 2 row
  const drawStep2Row = (opts: {
    rowH: number;
    leftBg: [number, number, number];
    titleColor: [number, number, number];
    title: string;
    subtitleLines: string[];
    renderRight: (rx: number, ry: number, rw: number) => void;
  }) => {
    doc.setDrawColor(190, 200, 218);
    doc.setLineWidth(0.2);
    doc.setFillColor(opts.leftBg[0], opts.leftBg[1], opts.leftBg[2]);
    doc.rect(margin, y, s2LeftW, opts.rowH, "FD");
    doc.setFillColor(255, 255, 255);
    doc.rect(margin + s2LeftW, y, s2RightW, opts.rowH, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(opts.titleColor[0], opts.titleColor[1], opts.titleColor[2]);
    doc.text(opts.title, margin + 2, y + 4.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    let ly = y + 8.5;
    for (const sl of opts.subtitleLines) {
      doc.text(sl, margin + 2, ly);
      ly += 3.4;
    }

    opts.renderRight(margin + s2LeftW + 2.5, y + 4.3, s2RightW - 5);
    y += opts.rowH;
  };

  // Row 1: Current Challenges
  drawStep2Row({
    rowH: 19,
    leftBg: [253, 232, 232], // soft rose
    titleColor: [153, 27, 27],
    title: "1. CURRENT CHALLENGES",
    subtitleLines: ["What is blocking the candidate", "right now? (Top 2–3 issues)"],
    renderRight: (rx, ry, rw) => {
      for (let i = 0; i < 3; i++) {
        const lineY = ry + i * 5.4;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.1);
        doc.setTextColor(30, 41, 59);
        const label = `• Challenge ${i + 1}: `;
        doc.text(label, rx, lineY);
        const lw = doc.getTextWidth(label);
        doc.setFont("helvetica", "normal");
        const val = truncateLines(doc, sheet.challenges[i] || "—", rw - lw, 1)[0] || "—";
        doc.text(val, rx + lw, lineY);
      }
    },
  });

  // Row 2: Experience & Skills
  drawStep2Row({
    rowH: 20,
    leftBg: [219, 234, 254], // soft sky/navy blue
    titleColor: [30, 58, 138],
    title: "2. EXPERIENCE & SKILLS",
    subtitleLines: ["What background, qualifications,", "tools, or strengths do they have?"],
    renderRight: (rx, ry, rw) => {
      const items = [
        { label: "• Education / Work Experience: ", val: sheet.educationExperience },
        { label: "• Key Skills / Tools / Languages: ", val: sheet.skillsTools },
        { label: "• Strongest Evidence / Achievement: ", val: sheet.evidenceAchievement },
      ];
      items.forEach((it, idx) => {
        const lineY = ry + idx * 5.6;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.1);
        doc.setTextColor(30, 41, 59);
        doc.text(it.label, rx, lineY);
        const lw = doc.getTextWidth(it.label);
        doc.setFont("helvetica", "normal");
        const txt = truncateLines(doc, it.val || "—", rw - lw, 1)[0] || "—";
        doc.text(txt, rx + lw, lineY);
      });
    },
  });

  // Row 3: Expectations
  drawStep2Row({
    rowH: 15,
    leftBg: [254, 243, 199], // soft warm amber
    titleColor: [146, 64, 14],
    title: "3. EXPECTATIONS",
    subtitleLines: ["What does the candidate want", "(role, study, salary, location, timeline)?"],
    renderRight: (rx, ry, rw) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.1);
      doc.setTextColor(30, 41, 59);
      const label = "• Target Goal & Timeline: ";
      doc.text(label, rx, ry);
      const lw = doc.getTextWidth(label);
      doc.setFont("helvetica", "normal");
      const lines = truncateLines(doc, sheet.expectations || "—", rw - lw, 2);
      if (lines.length > 0) {
        doc.text(lines[0], rx + lw, ry);
        if (lines[1]) doc.text(lines[1], rx + 2, ry + 5);
      }
    },
  });

  // Row 4: Suggested Career Path
  drawStep2Row({
    rowH: 24,
    leftBg: [220, 245, 231], // soft mint green
    titleColor: [22, 101, 52],
    title: "4. SUGGESTED CAREER PATH",
    subtitleLines: ["Which 2–3 realistic options fit", "their profile best, and why?"],
    renderRight: (rx, ry, rw) => {
      const items = [
        { label: "• Option 1 (Primary): ", val: sheet.careerOption1Primary },
        { label: "• Option 2: ", val: sheet.careerOption2 },
        { label: "• Option 3: ", val: sheet.careerOption3 },
        { label: "• Why this fits: ", val: sheet.careerOptionReason },
      ];
      items.forEach((it, idx) => {
        const lineY = ry + idx * 5.2;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.1);
        doc.setTextColor(30, 41, 59);
        doc.text(it.label, rx, lineY);
        const lw = doc.getTextWidth(it.label);
        doc.setFont("helvetica", "normal");
        const txt = truncateLines(doc, it.val || "—", rw - lw, 1)[0] || "—";
        doc.text(txt, rx + lw, lineY);
      });
    },
  });

  // Row 5: Action Plan / Career Roadmap
  drawStep2Row({
    rowH: 31,
    leftBg: [220, 245, 231],
    titleColor: [22, 101, 52],
    title: "5. ACTION PLAN /",
    subtitleLines: ["CAREER ROADMAP", "What are the next 3 concrete steps", "with output, owner & deadline?"],
    renderRight: (rx, ry, rw) => {
      for (let i = 0; i < 3; i++) {
        const a = sheet.actions[i] || { action: "", output: "", owner: "", due: "" };
        const baseLine = ry + i * 9.3;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.1);
        doc.setTextColor(30, 41, 59);
        const l1 = `• Action ${i + 1}: `;
        doc.text(l1, rx, baseLine);
        const l1w = doc.getTextWidth(l1);
        doc.setFont("helvetica", "normal");
        const actTxt = truncateLines(
          doc,
          `${a.action || "—"}   |   Output: ${a.output || "—"}`,
          rw - l1w,
          1
        )[0];
        doc.text(actTxt, rx + l1w, baseLine);

        doc.setFont("helvetica", "bold");
        doc.setTextColor(71, 85, 105);
        doc.text(`   Owner: `, rx, baseLine + 4.1);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(30, 41, 59);
        doc.text(`${a.owner || "Candidate"}     |     Due: ${a.due || "TBD"}`, rx + 13, baseLine + 4.1);
      }
    },
  });

  // Row 6: Helpful Links / Resources
  drawStep2Row({
    rowH: 14,
    leftBg: [220, 245, 231],
    titleColor: [22, 101, 52],
    title: "Helpful Links / Resources",
    subtitleLines: ["(Verify URLs before sending)"],
    renderRight: (rx, ry, rw) => {
      for (let i = 0; i < 2; i++) {
        const lineY = ry + i * 5.2;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.1);
        doc.setTextColor(30, 41, 59);
        const lbl = `• Link ${i + 1}: `;
        doc.text(lbl, rx, lineY);
        const lw = doc.getTextWidth(lbl);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(29, 78, 216);
        const txt = truncateLines(doc, sheet.helpfulLinks[i] || "—", rw - lw, 1)[0] || "—";
        doc.text(txt, rx + lw, lineY);
      }
    },
  });

  y += 4;

  // ── STEP 3: QUANTITATIVE SCORECARD ──────────────────────────────────────────
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(27, 46, 89);
  doc.text(
    "STEP 3 — QUANTITATIVE SCORECARD  (Tick One Score per Area: 1 = Critical Gap  →  5 = Strong / Ready)",
    margin,
    y
  );
  y += 2;

  const scCol1 = 55;
  const scCol2 = 105;
  const scCol3 = contentW - scCol1 - scCol2; // 30
  const scHeadH = 6;

  doc.setFillColor(27, 46, 89);
  doc.setDrawColor(190, 200, 218);
  doc.rect(margin, y, scCol1, scHeadH, "FD");
  doc.rect(margin + scCol1, y, scCol2, scHeadH, "FD");
  doc.rect(margin + scCol1 + scCol2, y, scCol3, scHeadH, "FD");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.4);
  doc.text("Assessment Area", margin + 2, y + 4.1);
  doc.text("Score (Tick One)", margin + scCol1 + scCol2 / 2, y + 4.1, { align: "center" });
  doc.text("Score", margin + scCol1 + scCol2 + scCol3 / 2, y + 4.1, { align: "center" });
  y += scHeadH;

  const scoreRows: Array<{ label: string; value: number | null }> = [
    { label: "1. Career Clarity & Goal Fit", value: sheet.scores.careerClarity },
    { label: "2. Relevant Experience Strength", value: sheet.scores.relevantExperience },
    { label: "3. Technical / Functional Skills", value: sheet.scores.technicalSkills },
    { label: "4. Language Readiness", value: sheet.scores.jobStudyReadiness },
    { label: "5. Action Plan Readiness", value: sheet.scores.actionPlanReadiness },
  ];

  const scRowH = 6.2;
  scoreRows.forEach((sr, idx) => {
    const bg: [number, number, number] = idx % 2 === 1 ? [241, 245, 251] : [255, 255, 255];
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.setDrawColor(190, 200, 218);
    doc.rect(margin, y, scCol1, scRowH, "FD");
    doc.rect(margin + scCol1, y, scCol2, scRowH, "FD");
    doc.rect(margin + scCol1 + scCol2, y, scCol3, scRowH, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    doc.text(sr.label, margin + 2, y + 4.2);

    // Draw [ ] 1  [ ] 2  [ ] 3  [ ] 4  [ ] 5  [ ] N/A
    const startCheckX = margin + scCol1 + 10;
    const stepX = 15.5;
    for (let s = 1; s <= 5; s++) {
      const cx = startCheckX + (s - 1) * stepX;
      drawCheckbox(doc, cx, y + 4.2, sr.value === s, 2.7);
      doc.setFont("helvetica", sr.value === s ? "bold" : "normal");
      doc.setFontSize(7.2);
      doc.setTextColor(30, 41, 59);
      doc.text(String(s), cx + 4, y + 4.2);
    }
    const naX = startCheckX + 5 * stepX;
    drawCheckbox(doc, naX, y + 4.2, sr.value === null, 2.7);
    doc.setFont("helvetica", sr.value === null ? "bold" : "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    doc.text("N/A", naX + 4, y + 4.2);

    // Right column score
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.4);
    doc.setTextColor(27, 46, 89);
    const scoreStr = sr.value != null ? `${sr.value} / 5` : "N/A";
    doc.text(scoreStr, margin + scCol1 + scCol2 + scCol3 / 2, y + 4.2, { align: "center" });

    y += scRowH;
  });

  // Total Row
  const { total, maxPossible } = computeTotalScore(sheet.scores);
  doc.setFillColor(223, 232, 246);
  doc.setDrawColor(190, 200, 218);
  doc.rect(margin, y, scCol1, scRowH + 0.6, "FD");
  doc.rect(margin + scCol1, y, scCol2, scRowH + 0.6, "FD");
  doc.rect(margin + scCol1 + scCol2, y, scCol3, scRowH + 0.6, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.3);
  doc.setTextColor(27, 46, 89);
  doc.text("TOTAL SCORE & KEY EVIDENCE NOTE", margin + 2, y + 4.4);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.1);
  doc.setTextColor(30, 41, 59);
  const evPrefix = "1-line reason for score: ";
  doc.text(evPrefix, margin + scCol1 + 2, y + 4.4);
  const evW = doc.getTextWidth(evPrefix);
  const evNote = truncateLines(doc, sheet.scoreEvidenceNote || "Assessed during live expert session.", scCol2 - evW - 4, 1)[0];
  doc.text(evNote, margin + scCol1 + 2 + evW, y + 4.4);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(27, 46, 89);
  doc.text(`${total} / ${maxPossible}`, margin + scCol1 + scCol2 + scCol3 / 2, y + 4.4, { align: "center" });

  // Footer
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.8);
  doc.setTextColor(120, 130, 145);
  doc.text(
    `SCCG Career Lab Germany · Confidential · Generated ${fmtDate(new Date().toISOString())}`,
    w / 2,
    h - 5,
    { align: "center" }
  );

  return new Uint8Array(doc.output("arraybuffer"));
}

export function sessionFeedbackFileName(session: Session): string {
  const safe = (session.customerName || "Candidate").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
  return `SCCG-Session-Feedback-${safe}-S${session.sessionNumber}.pdf`;
}
