"use client";

import React from "react";
import {
  computeTotalScore,
  type SessionFeedbackActionItem,
  type UniversalSessionFeedbackSheet,
} from "@/lib/session-feedback-template";

interface Props {
  sheet: UniversalSessionFeedbackSheet;
  onChange: (next: UniversalSessionFeedbackSheet) => void;
  durationMinutes?: number;
  onDurationChange?: (min: number) => void;
  showDurationInput?: boolean;
}

const SCORE_ITEMS: Array<{
  key: keyof UniversalSessionFeedbackSheet["scores"];
  label: string;
}> = [
  { key: "careerClarity", label: "1. Career Clarity & Goal Fit" },
  { key: "relevantExperience", label: "2. Relevant Experience Strength" },
  { key: "technicalSkills", label: "3. Technical / Functional Skills" },
  { key: "jobStudyReadiness", label: "4. Language Readiness" },
  { key: "actionPlanReadiness", label: "5. Action Plan Readiness" },
];

export default function UniversalSessionInputSheetForm({
  sheet,
  onChange,
  durationMinutes,
  onDurationChange,
  showDurationInput = false,
}: Props) {
  const { total, maxPossible } = computeTotalScore(sheet.scores);

  function updateChallenge(index: 0 | 1 | 2, val: string) {
    const next: [string, string, string] = [...sheet.challenges] as [string, string, string];
    next[index] = val;
    onChange({ ...sheet, challenges: next });
  }

  function updateAction(index: 0 | 1 | 2, patch: Partial<SessionFeedbackActionItem>) {
    const next = [...sheet.actions] as [
      SessionFeedbackActionItem,
      SessionFeedbackActionItem,
      SessionFeedbackActionItem,
    ];
    next[index] = { ...next[index], ...patch };
    onChange({ ...sheet, actions: next });
  }

  function updateLink(index: 0 | 1, val: string) {
    const next: [string, string] = [...sheet.helpfulLinks] as [string, string];
    next[index] = val;
    onChange({ ...sheet, helpfulLinks: next });
  }

  function updateScore(key: keyof UniversalSessionFeedbackSheet["scores"], val: number | null) {
    onChange({
      ...sheet,
      scores: {
        ...sheet.scores,
        [key]: val,
      },
    });
  }

  return (
    <div className="space-y-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 shadow-xs text-xs">
      {/* Header Banner matching template */}
      <div className="rounded-lg bg-[#1B2E59] px-4 py-3 text-center text-white">
        <div className="text-sm font-bold tracking-wide uppercase">
          SCCG Career Lab Germany — Session Overview
        </div>
      </div>

      {/* STEP 1 — SESSION DETAILS */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <h4 className="font-bold text-[#1B2E59] dark:text-blue-300 uppercase tracking-wider text-xs">
            Step 1 — Session Details
          </h4>
          {showDurationInput && onDurationChange && (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-muted-foreground font-medium">Duration (min):</span>
              <input
                type="number"
                min={15}
                max={240}
                value={durationMinutes ?? 60}
                onChange={(e) => onDurationChange(Number(e.target.value) || 60)}
                className="w-18 rounded-md border border-slate-300 dark:border-slate-700 bg-background px-2 py-1 text-xs font-semibold"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
          <div className="flex border-b border-slate-300 dark:border-slate-700">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Candidate Name / ID
            </span>
            <input
              type="text"
              value={sheet.candidateNameOrId}
              onChange={(e) => onChange({ ...sheet, candidateNameOrId: e.target.value })}
              placeholder="Candidate Name / SCCG ID"
              className="flex-1 px-2.5 py-1.5 bg-transparent focus:outline-none"
            />
          </div>
          <div className="flex border-b border-slate-300 dark:border-slate-700 sm:border-l">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Candidate Type / Goal
            </span>
            <input
              type="text"
              value={sheet.candidateTypeOrGoal}
              onChange={(e) => onChange({ ...sheet, candidateTypeOrGoal: e.target.value })}
              placeholder="Student / Job Seeker / Ausbildung"
              className="flex-1 px-2.5 py-1.5 bg-transparent focus:outline-none"
            />
          </div>
          <div className="flex border-b border-slate-300 dark:border-slate-700">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Session Title / No.
            </span>
            <input
              type="text"
              value={sheet.sessionTitleOrNumber}
              onChange={(e) => onChange({ ...sheet, sessionTitleOrNumber: e.target.value })}
              placeholder="Session 1 of 4"
              className="flex-1 px-2.5 py-1.5 bg-transparent focus:outline-none"
            />
          </div>
          <div className="flex border-b border-slate-300 dark:border-slate-700 sm:border-l">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Expert Name
            </span>
            <input
              type="text"
              value={sheet.expertName}
              onChange={(e) => onChange({ ...sheet, expertName: e.target.value })}
              placeholder="Expert Name"
              className="flex-1 px-2.5 py-1.5 bg-transparent focus:outline-none"
            />
          </div>
          <div className="flex border-b sm:border-b-0 border-slate-300 dark:border-slate-700">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Date & Duration
            </span>
            <input
              type="text"
              value={sheet.dateAndDuration}
              onChange={(e) => onChange({ ...sheet, dateAndDuration: e.target.value })}
              placeholder="DD Mon YYYY / 60 min"
              className="flex-1 px-2.5 py-1.5 bg-transparent focus:outline-none"
            />
          </div>
          <div className="flex items-center sm:border-l border-slate-300 dark:border-slate-700">
            <span className="w-36 shrink-0 bg-[#DFE8F6] dark:bg-slate-800 px-2.5 py-2 font-bold text-[#1B2E59] dark:text-blue-200 border-r border-slate-300 dark:border-slate-700">
              Status
            </span>
            <div className="flex items-center gap-4 px-3 py-1.5">
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="sheet-status"
                  checked={sheet.status === "completed"}
                  onChange={() => onChange({ ...sheet, status: "completed" })}
                  className="accent-[#1B2E59]"
                />
                Completed
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                <input
                  type="radio"
                  name="sheet-status"
                  checked={sheet.status === "follow_up_needed"}
                  onChange={() => onChange({ ...sheet, status: "follow_up_needed" })}
                  className="accent-[#1B2E59]"
                />
                Follow-up Needed
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* STEP 2 — CAPTURE THE FIVE CORE AREAS */}
      <div className="space-y-1.5">
        <h4 className="font-bold text-[#1B2E59] dark:text-blue-300 uppercase tracking-wider text-xs">
          Step 2 — Capture The Five Core Areas{" "}
          <span className="font-normal text-muted-foreground">
            (Write Short Bullet Points — Not Long Paragraphs)
          </span>
        </h4>

        <div className="border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-12 bg-[#1B2E59] text-white font-bold">
            <div className="md:col-span-4 px-3 py-2 border-b md:border-b-0 md:border-r border-slate-400/40">
              Core Area & Guiding Question
            </div>
            <div className="md:col-span-8 px-3 py-2">
              Expert Input (Fill in Clear, Specific Points)
            </div>
          </div>

          {/* 1. CURRENT CHALLENGES */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#FDE8E8] dark:bg-rose-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-red-900 dark:text-rose-300">1. CURRENT CHALLENGES</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                What is blocking the candidate right now? (Top 2–3 issues)
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 space-y-1.5 bg-white dark:bg-slate-900">
              {([0, 1, 2] as const).map((idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-24 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                    • Challenge {idx + 1}:
                  </span>
                  <input
                    type="text"
                    value={sheet.challenges[idx]}
                    onChange={(e) => updateChallenge(idx, e.target.value)}
                    placeholder={`Enter challenge ${idx + 1}...`}
                    className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* 2. EXPERIENCE & SKILLS */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#DBEAFE] dark:bg-blue-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-blue-900 dark:text-blue-300">2. EXPERIENCE & SKILLS</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                What background, qualifications, tools, or strengths do they have?
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 space-y-1.5 bg-white dark:bg-slate-900">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-48 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Education / Work Experience:
                </span>
                <input
                  type="text"
                  value={sheet.educationExperience}
                  onChange={(e) => onChange({ ...sheet, educationExperience: e.target.value })}
                  placeholder="Degree, years of experience, domain..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-48 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Key Skills / Tools / Languages:
                </span>
                <input
                  type="text"
                  value={sheet.skillsTools}
                  onChange={(e) => onChange({ ...sheet, skillsTools: e.target.value })}
                  placeholder="e.g., German B1, English C1, Python, SAP..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-48 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Strongest Evidence / Achievement:
                </span>
                <input
                  type="text"
                  value={sheet.evidenceAchievement}
                  onChange={(e) => onChange({ ...sheet, evidenceAchievement: e.target.value })}
                  placeholder="Key project, certification, or measurable achievement..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* 3. EXPECTATIONS */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#FEF3C7] dark:bg-amber-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-amber-900 dark:text-amber-300">3. EXPECTATIONS</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                What does the candidate want (role, study, salary, location, timeline)?
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 bg-white dark:bg-slate-900">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-44 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Target Goal & Timeline:
                </span>
                <input
                  type="text"
                  value={sheet.expectations}
                  onChange={(e) => onChange({ ...sheet, expectations: e.target.value })}
                  placeholder="Target role/program, preferred German city, salary expectation & timeline..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* 4. SUGGESTED CAREER PATH */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#DCF5E7] dark:bg-emerald-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-emerald-900 dark:text-emerald-300">4. SUGGESTED CAREER PATH</div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Which 2–3 realistic options fit their profile best, and why?
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 space-y-1.5 bg-white dark:bg-slate-900">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-36 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Option 1 (Primary):
                </span>
                <input
                  type="text"
                  value={sheet.careerOption1Primary}
                  onChange={(e) => onChange({ ...sheet, careerOption1Primary: e.target.value })}
                  placeholder="Primary recommended career/study track..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-36 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Option 2:
                </span>
                <input
                  type="text"
                  value={sheet.careerOption2}
                  onChange={(e) => onChange({ ...sheet, careerOption2: e.target.value })}
                  placeholder="Secondary realistic option..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-36 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Option 3:
                </span>
                <input
                  type="text"
                  value={sheet.careerOption3}
                  onChange={(e) => onChange({ ...sheet, careerOption3: e.target.value })}
                  placeholder="Alternative / backup option..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <span className="sm:w-36 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                  • Why this fits:
                </span>
                <input
                  type="text"
                  value={sheet.careerOptionReason}
                  onChange={(e) => onChange({ ...sheet, careerOptionReason: e.target.value })}
                  placeholder="Rationale matching candidate strengths & German market demand..."
                  className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
            </div>
          </div>

          {/* 5. ACTION PLAN / CAREER ROADMAP */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#DCF5E7] dark:bg-emerald-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-emerald-900 dark:text-emerald-300">
                5. ACTION PLAN / CAREER ROADMAP
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                What are the next 3 concrete steps with output, owner & deadline?
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 space-y-2.5 bg-white dark:bg-slate-900">
              {([0, 1, 2] as const).map((idx) => {
                const item = sheet.actions[idx];
                return (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-2 space-y-1.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-20 shrink-0 font-bold text-slate-700 dark:text-slate-300">
                          • Action {idx + 1}:
                        </span>
                        <input
                          type="text"
                          value={item.action}
                          onChange={(e) => updateAction(idx, { action: e.target.value })}
                          placeholder="Concrete step..."
                          className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-16 shrink-0 font-semibold text-slate-600 dark:text-slate-400">
                          Output:
                        </span>
                        <input
                          type="text"
                          value={item.output}
                          onChange={(e) => updateAction(idx, { output: e.target.value })}
                          placeholder="Deliverable / result..."
                          className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-20 shrink-0 font-semibold text-slate-600 dark:text-slate-400 pl-2">
                          Owner:
                        </span>
                        <input
                          type="text"
                          value={item.owner}
                          onChange={(e) => updateAction(idx, { owner: e.target.value })}
                          placeholder="Candidate / Expert"
                          className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2 py-1 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-16 shrink-0 font-semibold text-slate-600 dark:text-slate-400">
                          Due:
                        </span>
                        <input
                          type="text"
                          value={item.due}
                          onChange={(e) => updateAction(idx, { due: e.target.value })}
                          placeholder="e.g., Within 7 days / DD.MM.YYYY"
                          className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* HELPFUL LINKS / RESOURCES */}
          <div className="grid grid-cols-1 md:grid-cols-12 border-t border-slate-300 dark:border-slate-700">
            <div className="md:col-span-4 bg-[#DCF5E7] dark:bg-emerald-950/40 p-3 border-b md:border-b-0 md:border-r border-slate-300 dark:border-slate-700">
              <div className="font-bold text-emerald-900 dark:text-emerald-300">
                Helpful Links / Resources
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                (Verify URLs before sending)
              </div>
            </div>
            <div className="md:col-span-8 p-2.5 space-y-1.5 bg-white dark:bg-slate-900">
              {([0, 1] as const).map((idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-20 shrink-0 font-semibold text-slate-700 dark:text-slate-300">
                    • Link {idx + 1}:
                  </span>
                  <input
                    type="text"
                    value={sheet.helpfulLinks[idx]}
                    onChange={(e) => updateLink(idx, e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded border border-slate-200 dark:border-slate-700 bg-background px-2.5 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* STEP 3 — QUANTITATIVE SCORECARD */}
      <div className="space-y-1.5">
        <h4 className="font-bold text-[#1B2E59] dark:text-blue-300 uppercase tracking-wider text-xs">
          Step 3 — Quantitative Scorecard{" "}
          <span className="font-normal text-muted-foreground">
            (Tick One Score per Area: 1 = Critical Gap → 5 = Strong / Ready)
          </span>
        </h4>

        <div className="border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden">
          <div className="grid grid-cols-12 bg-[#1B2E59] text-white font-bold px-3 py-2">
            <div className="col-span-5">Assessment Area</div>
            <div className="col-span-5 text-center">Score (Tick One)</div>
            <div className="col-span-2 text-right">Score</div>
          </div>

          {SCORE_ITEMS.map((item, idx) => {
            const val = sheet.scores[item.key];
            return (
              <div
                key={item.key}
                className={`grid grid-cols-1 sm:grid-cols-12 items-center px-3 py-2 border-t border-slate-300 dark:border-slate-700 gap-2 ${
                  idx % 2 === 1 ? "bg-[#F1F5FB] dark:bg-slate-900/60" : "bg-white dark:bg-slate-950"
                }`}
              >
                <div className="sm:col-span-5 font-medium text-slate-800 dark:text-slate-200">
                  {item.label}
                </div>
                <div className="sm:col-span-5 flex flex-wrap items-center justify-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => updateScore(item.key, num)}
                      className={`px-2.5 py-1 rounded border text-xs font-bold transition-colors cursor-pointer ${
                        val === num
                          ? "bg-[#1B2E59] text-white border-[#1B2E59]"
                          : "bg-background text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => updateScore(item.key, null)}
                    className={`px-2 py-1 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                      val === null
                        ? "bg-slate-700 text-white border-slate-700"
                        : "bg-background text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    N/A
                  </button>
                </div>
                <div className="sm:col-span-2 text-right font-bold text-[#1B2E59] dark:text-blue-300">
                  {val != null ? `${val} / 5` : "N/A"}
                </div>
              </div>
            );
          })}

          {/* Total Score & Key Evidence Note */}
          <div className="grid grid-cols-1 sm:grid-cols-12 items-center bg-[#DFE8F6] dark:bg-slate-800 px-3 py-2.5 border-t border-slate-300 dark:border-slate-700 gap-2">
            <div className="sm:col-span-4 font-bold text-[#1B2E59] dark:text-blue-200">
              TOTAL SCORE & KEY EVIDENCE NOTE
            </div>
            <div className="sm:col-span-6 flex items-center gap-1.5">
              <span className="shrink-0 text-slate-700 dark:text-slate-300 font-medium">
                1-line reason for score:
              </span>
              <input
                type="text"
                value={sheet.scoreEvidenceNote}
                onChange={(e) => onChange({ ...sheet, scoreEvidenceNote: e.target.value })}
                placeholder="Brief summary of why this score was awarded..."
                className="flex-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
              />
            </div>
            <div className="sm:col-span-2 text-right font-extrabold text-sm text-[#1B2E59] dark:text-blue-200">
              {total} / {maxPossible}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
