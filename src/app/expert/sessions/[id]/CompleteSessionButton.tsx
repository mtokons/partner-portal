"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ExternalLink, FileText, Send } from "lucide-react";
import { saveExpertSessionNotesAction } from "./actions";
import { sendSessionFeedbackEmailAction } from "@/app/actions/session-feedback";
import UniversalSessionInputSheetForm from "@/components/sessions/UniversalSessionInputSheetForm";
import {
  parseFeedbackSheet,
  serializeFeedbackSheet,
  type UniversalSessionFeedbackSheet,
} from "@/lib/session-feedback-template";

export default function CompleteSessionButton({
  sessionId,
  initialNotes,
  candidateName,
  candidateType,
  sessionTitle,
  expertName,
  scheduledAt,
  initialDuration = 60,
  isCompleted = false,
}: {
  sessionId: string;
  initialNotes?: string;
  candidateName?: string;
  candidateType?: string;
  sessionTitle?: string;
  expertName?: string;
  scheduledAt?: string;
  initialDuration?: number;
  isCompleted?: boolean;
}) {
  const router = useRouter();
  const [duration, setDuration] = useState(initialDuration || 60);
  const dateStr = scheduledAt
    ? new Date(scheduledAt).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : new Date().toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });

  const [sheet, setSheet] = useState<UniversalSessionFeedbackSheet>(() =>
    parseFeedbackSheet(initialNotes, {
      candidateNameOrId: candidateName || "Candidate",
      candidateTypeOrGoal: candidateType || "Student / Job Seeker",
      sessionTitleOrNumber: sessionTitle || "Expert Session",
      expertName: expertName || "SCCG Expert",
      dateAndDuration: `${dateStr} / ${initialDuration || 60} min`,
      status: "completed",
    })
  );

  const [previewUrl, setPreviewUrl] = useState<string | null>(() =>
    isCompleted && initialNotes?.trim()
      ? `/api/session-feedback-pdf?id=${encodeURIComponent(sessionId)}`
      : null
  );
  const [banner, setBanner] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSave(markCompleted: boolean) {
    setBanner(null);
    const serialized = serializeFeedbackSheet(sheet);
    startTransition(async () => {
      const res = await saveExpertSessionNotesAction({
        sessionId,
        expertNotes: serialized,
        markCompleted,
        durationMinutes: duration,
      });
      if (res.success) {
        router.refresh();
        setPreviewUrl(`/api/session-feedback-pdf?id=${encodeURIComponent(sessionId)}&v=${Date.now()}`);
        setBanner({
          type: "success",
          message: markCompleted
            ? "Session marked completed & PDF report generated. Review below and click 'Send PDF to Client'."
            : "Report saved & PDF updated. Review below and click 'Send PDF to Client'.",
        });
      } else {
        setBanner({
          type: "error",
          message: res.error || "Failed to save session report.",
        });
      }
    });
  }

  function handleSendEmail() {
    setBanner(null);
    startTransition(async () => {
      const res = await sendSessionFeedbackEmailAction(sessionId);
      if (res.success) {
        setBanner({
          type: "success",
          message: `Formatted PDF report emailed to ${res.sentTo}.`,
        });
      } else {
        setBanner({
          type: "error",
          message: res.error || "Failed to send feedback PDF email.",
        });
      }
    });
  }

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`rounded-xl px-4 py-3 text-sm font-medium border ${
            banner.type === "success"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-red-300 bg-red-50 text-red-700"
          }`}
        >
          {banner.message}
        </div>
      )}

      {previewUrl ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2.5 text-xs">
            <span className="font-semibold text-foreground">
              Expert Session Feedback Report — PDF Preview
            </span>
            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
            >
              Open Full PDF <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <iframe
            src={previewUrl}
            title="Feedback PDF preview"
            className="w-full h-[68vh] rounded-xl border border-border bg-white"
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => setPreviewUrl(null)}
              className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-semibold text-foreground cursor-pointer"
            >
              Edit Report Form
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={handleSendEmail}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground px-4 py-2 text-xs font-semibold shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {isPending ? "Sending..." : "Send PDF to Client"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <UniversalSessionInputSheetForm
            sheet={sheet}
            onChange={setSheet}
            durationMinutes={duration}
            onDurationChange={(min) => {
              setDuration(min);
              setSheet((prev) => ({
                ...prev,
                dateAndDuration: `${dateStr} / ${min} min`,
              }));
            }}
            showDurationInput={!isCompleted}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleSave(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary/40 bg-primary/10 hover:bg-primary/20 text-primary px-4 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              {isPending ? "Saving..." : "Save & Preview PDF Report"}
            </button>
            {!isCompleted && (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                {isPending ? "Saving..." : "Mark Completed & Generate PDF"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
