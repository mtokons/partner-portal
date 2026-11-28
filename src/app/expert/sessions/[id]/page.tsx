import { getEffectiveSession } from "@/lib/effective-user";
import { redirect, notFound } from "next/navigation";
import type { SessionUser } from "@/types";
import { getSessionById, getCustomerPackageById } from "@/lib/sharepoint";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import CompleteSessionButton from "./CompleteSessionButton";
import { stripFeedbackJsonMarker } from "@/lib/session-feedback-template";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default async function SessionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const authSession = await getEffectiveSession();
  if (!authSession?.user) redirect("/expert-login");
  const user = authSession.user as SessionUser;

  const session = await getSessionById(id);
  const mySessions = await (await import("@/lib/sharepoint")).getSessionsByExpert(user.expertId || user.id, user.email, user.name);
  if (!session || !mySessions.some((s) => s.id === session.id)) notFound();

  const pkg = await getCustomerPackageById(session.customerPackageId);

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        href={session.customerId ? `/expert/candidates/${session.customerId}` : "/expert/candidates"}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors group"
      >
        <ArrowLeft className="h-4 w-4 group-hover:-translate-x-0.5 transition-transform" />
        Back to Candidate
      </Link>
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Session {session.sessionNumber}/{session.totalSessions} — {session.customerName}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Package: {pkg?.packageName || session.customerPackageId}
        </p>
      </div>

      {/* Session details */}
      <Card>
        <CardHeader><CardTitle>Session Information</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-gray-500">Status</p>
              <Badge
                variant="outline"
                className={
                  session.status === "completed"
                    ? "text-green-700 border-green-200"
                    : session.status === "scheduled"
                    ? "text-blue-700 border-blue-200"
                    : "text-gray-600 border-gray-200"
                }
              >
                {session.status}
              </Badge>
            </div>
            <div>
              <p className="text-gray-500">Customer</p>
              <p className="font-medium">{session.customerName}</p>
            </div>
            {session.scheduledAt && (
              <div>
                <p className="text-gray-500">Scheduled</p>
                <p className="font-medium">
                  {new Date(session.scheduledAt).toLocaleDateString("en-GB")}{" "}
                  {new Date(session.scheduledAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            )}
            {session.completedAt && (
              <div>
                <p className="text-gray-500">Completed</p>
                <p className="font-medium">{new Date(session.completedAt).toLocaleDateString("en-GB")}</p>
              </div>
            )}
            {session.durationMinutes && (
              <div>
                <p className="text-gray-500">Duration</p>
                <p className="font-medium">{session.durationMinutes} minutes</p>
              </div>
            )}
            {session.customerRating && (
              <div>
                <p className="text-gray-500">Customer Rating</p>
                <p className="font-medium">{"⭐".repeat(session.customerRating)} ({session.customerRating}/5)</p>
              </div>
            )}
          </div>

          {session.notes && (
            <div className="pt-2 border-t">
              <p className="text-sm text-gray-500 mb-1">Session Notes (visible to customer)</p>
              <p className="text-sm">{session.notes}</p>
            </div>
          )}
          {session.expertNotes && (
            <div className="pt-2 border-t">
              <p className="text-sm text-gray-500 mb-1">Expert Feedback Summary</p>
              <p className="text-sm text-indigo-800 whitespace-pre-line">{stripFeedbackJsonMarker(session.expertNotes)}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Guided Expert Session Input Sheet & PDF Report Preview */}
      <Card>
        <CardHeader>
          <CardTitle>
            {session.status === "completed"
              ? "Expert Session Feedback Report (PDF View & Edit)"
              : "Expert Session Input Sheet & Report Generator"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <CompleteSessionButton
            sessionId={session.id}
            initialNotes={session.expertNotes}
            candidateName={session.customerName}
            candidateType={session.candidateType}
            sessionTitle={`${session.sessionTitle || `Session ${session.sessionNumber}`} (${session.sessionNumber} of ${session.totalSessions})`}
            expertName={session.expertName}
            scheduledAt={session.completedAt || session.scheduledAt}
            initialDuration={session.durationMinutes || 60}
            isCompleted={session.status === "completed"}
          />
        </CardContent>
      </Card>
    </div>
  );
}
