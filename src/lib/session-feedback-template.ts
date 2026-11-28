export interface SessionFeedbackActionItem {
  action: string;
  output: string;
  owner: string;
  due: string;
}

export interface UniversalSessionFeedbackSheet {
  version: 1;
  // Step 1 — Session Details
  candidateNameOrId: string;
  candidateTypeOrGoal: string;
  sessionTitleOrNumber: string;
  expertName: string;
  dateAndDuration: string;
  status: "completed" | "follow_up_needed";

  // Step 2 — Capture The Five Core Areas
  challenges: [string, string, string];
  educationExperience: string;
  skillsTools: string;
  evidenceAchievement: string;
  expectations: string;
  careerOption1Primary: string;
  careerOption2: string;
  careerOption3: string;
  careerOptionReason: string;
  actions: [SessionFeedbackActionItem, SessionFeedbackActionItem, SessionFeedbackActionItem];
  helpfulLinks: [string, string];

  // Step 3 — Quantitative Scorecard (1-5 or null for N/A)
  scores: {
    careerClarity: number | null;
    relevantExperience: number | null;
    technicalSkills: number | null;
    jobStudyReadiness: number | null;
    actionPlanReadiness: number | null;
  };
  scoreEvidenceNote: string;

  // Step 4 — Final Check Before Submitting
  checklist: {
    allFiveAreasCompleted: boolean;
    careerOptionsRealistic: boolean;
    actionsIncludeOutputOwnerDeadline: boolean;
    scoresReflectEvidence: boolean;
    helpfulLinksVerified: boolean;
    followUpAgreed: boolean;
  };
  followUpDate: string;
  additionalNotes?: string;
}

const JSON_MARKER_PREFIX = "<!--SCCG_FEEDBACK_JSON:";
const JSON_MARKER_SUFFIX = ":END_SCCG_FEEDBACK_JSON-->";

export function createEmptyFeedbackSheet(defaults?: {
  candidateNameOrId?: string;
  candidateTypeOrGoal?: string;
  sessionTitleOrNumber?: string;
  expertName?: string;
  dateAndDuration?: string;
  status?: "completed" | "follow_up_needed";
}): UniversalSessionFeedbackSheet {
  return {
    version: 1,
    candidateNameOrId: defaults?.candidateNameOrId || "",
    candidateTypeOrGoal: defaults?.candidateTypeOrGoal || "",
    sessionTitleOrNumber: defaults?.sessionTitleOrNumber || "",
    expertName: defaults?.expertName || "",
    dateAndDuration: defaults?.dateAndDuration || "",
    status: defaults?.status || "completed",
    challenges: ["", "", ""],
    educationExperience: "",
    skillsTools: "",
    evidenceAchievement: "",
    expectations: "",
    careerOption1Primary: "",
    careerOption2: "",
    careerOption3: "",
    careerOptionReason: "",
    actions: [
      { action: "", output: "", owner: "Candidate", due: "" },
      { action: "", output: "", owner: "Candidate", due: "" },
      { action: "", output: "", owner: "Expert / SCCG", due: "" },
    ],
    helpfulLinks: ["", ""],
    scores: {
      careerClarity: 3,
      relevantExperience: 3,
      technicalSkills: 3,
      jobStudyReadiness: 3,
      actionPlanReadiness: 3,
    },
    scoreEvidenceNote: "",
    checklist: {
      allFiveAreasCompleted: true,
      careerOptionsRealistic: true,
      actionsIncludeOutputOwnerDeadline: true,
      scoresReflectEvidence: true,
      helpfulLinksVerified: true,
      followUpAgreed: false,
    },
    followUpDate: "",
    additionalNotes: "",
  };
}

export function computeTotalScore(scores: UniversalSessionFeedbackSheet["scores"]): {
  total: number;
  maxPossible: number;
} {
  const vals = [
    scores.careerClarity,
    scores.relevantExperience,
    scores.technicalSkills,
    scores.jobStudyReadiness,
    scores.actionPlanReadiness,
  ];
  let total = 0;
  let assessed = 0;
  for (const v of vals) {
    if (typeof v === "number" && v >= 1 && v <= 5) {
      total += v;
      assessed += 1;
    }
  }
  return { total, maxPossible: assessed > 0 ? assessed * 5 : 25 };
}

export function serializeFeedbackSheet(sheet: UniversalSessionFeedbackSheet): string {
  const { total } = computeTotalScore(sheet.scores);
  const challengesList = sheet.challenges.filter((c) => c.trim());
  const actionsList = sheet.actions.filter((a) => a.action.trim() || a.output.trim());

  const summaryLines: string[] = [
    `[SCCG Career Lab Germany — Session Overview (${sheet.status === "follow_up_needed" ? "Follow-up Needed" : "Completed"})]`,
    challengesList.length ? `• Challenges: ${challengesList.join(" | ")}` : "",
    sheet.educationExperience || sheet.skillsTools
      ? `• Experience & Skills: ${[sheet.educationExperience, sheet.skillsTools, sheet.evidenceAchievement].filter(Boolean).join(" — ")}`
      : "",
    sheet.expectations ? `• Expectations: ${sheet.expectations}` : "",
    sheet.careerOption1Primary
      ? `• Suggested Path: 1) ${sheet.careerOption1Primary}${sheet.careerOption2 ? `, 2) ${sheet.careerOption2}` : ""}${sheet.careerOption3 ? `, 3) ${sheet.careerOption3}` : ""}`
      : "",
    actionsList.length
      ? `• Action Plan: ${actionsList.map((a, idx) => `${idx + 1}) ${a.action} -> ${a.output} (${a.owner || "Candidate"}, Due: ${a.due || "TBD"})`).join("; ")}`
      : "",
    `• Scorecard Total: ${total} / 25`,
  ].filter(Boolean);

  const encodedJson = JSON.stringify(sheet);
  return `${summaryLines.join("\n")}\n\n${JSON_MARKER_PREFIX}${encodedJson}${JSON_MARKER_SUFFIX}`;
}

export function parseFeedbackSheet(
  rawNotes: string | undefined | null,
  defaults?: Parameters<typeof createEmptyFeedbackSheet>[0]
): UniversalSessionFeedbackSheet {
  const base = createEmptyFeedbackSheet(defaults);
  if (!rawNotes || !rawNotes.trim()) return base;

  const startIdx = rawNotes.indexOf(JSON_MARKER_PREFIX);
  const endIdx = rawNotes.indexOf(JSON_MARKER_SUFFIX);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const jsonStr = rawNotes.slice(startIdx + JSON_MARKER_PREFIX.length, endIdx).trim();
    try {
      const parsed = JSON.parse(jsonStr) as Partial<UniversalSessionFeedbackSheet>;
      return mergeParsedSheet(base, parsed);
    } catch {
      // fall through
    }
  }

  try {
    if (rawNotes.trim().startsWith("{")) {
      const parsed = JSON.parse(rawNotes.trim()) as Partial<UniversalSessionFeedbackSheet>;
      return mergeParsedSheet(base, parsed);
    }
  } catch {
    // plain text legacy notes
  }

  // Legacy plain text notes: map into challenge 1 / educationExperience / additionalNotes so nothing is lost
  const cleanLegacy = stripFeedbackJsonMarker(rawNotes);
  return {
    ...base,
    challenges: [cleanLegacy.slice(0, 220), "", ""],
    expectations: cleanLegacy,
    additionalNotes: cleanLegacy,
  };
}

export function stripFeedbackJsonMarker(rawNotes: string | undefined | null): string {
  if (!rawNotes) return "";
  const startIdx = rawNotes.indexOf(JSON_MARKER_PREFIX);
  if (startIdx === -1) return rawNotes.trim();
  return rawNotes.slice(0, startIdx).trim();
}

function mergeParsedSheet(
  base: UniversalSessionFeedbackSheet,
  parsed: Partial<UniversalSessionFeedbackSheet>
): UniversalSessionFeedbackSheet {
  return {
    ...base,
    ...parsed,
    candidateNameOrId: parsed.candidateNameOrId || base.candidateNameOrId,
    candidateTypeOrGoal: parsed.candidateTypeOrGoal || base.candidateTypeOrGoal,
    sessionTitleOrNumber: parsed.sessionTitleOrNumber || base.sessionTitleOrNumber,
    expertName: parsed.expertName || base.expertName,
    dateAndDuration: parsed.dateAndDuration || base.dateAndDuration,
    challenges: [
      parsed.challenges?.[0] ?? "",
      parsed.challenges?.[1] ?? "",
      parsed.challenges?.[2] ?? "",
    ],
    actions: [
      { ...base.actions[0], ...(parsed.actions?.[0] || {}) },
      { ...base.actions[1], ...(parsed.actions?.[1] || {}) },
      { ...base.actions[2], ...(parsed.actions?.[2] || {}) },
    ],
    helpfulLinks: [parsed.helpfulLinks?.[0] ?? "", parsed.helpfulLinks?.[1] ?? ""],
    scores: {
      ...base.scores,
      ...(parsed.scores || {}),
    },
    checklist: {
      ...base.checklist,
      ...(parsed.checklist || {}),
    },
  };
}
