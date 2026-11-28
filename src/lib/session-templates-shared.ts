/** Client-safe session template definitions. Source of truth is the SharePoint list `SessionTemplates`; these are the seed/fallback values. */

export interface SessionTemplate {
  id?: string;
  candidateType: string;
  sessionNumber: number;
  title: string;
  details: string[];
  isActive?: boolean;
}

export const SESSION_TEMPLATES_LIST = "SessionTemplates";
export const CT_STUDENT_VISA = "Student Visa";
export const CT_AUSBILDUNG_OC = "Ausbildung / Opportunity Card";

export const DEFAULT_SESSION_TEMPLATES: SessionTemplate[] = [
  {
    candidateType: CT_STUDENT_VISA,
    sessionNumber: 1,
    title: "Profile Assessment",
    details: ["Academic profile evaluation", "Eligibility checking", "Career pathway consultation", "University & course suggestion"],
  },
  {
    candidateType: CT_STUDENT_VISA,
    sessionNumber: 2,
    title: "1st Academic Session on Initial Preparation",
    details: [
      "Review academic profile and skills.",
      "Provide feedback to improve CV and motivation letter.",
      "Assist in shortlisting suitable universities.",
      "Outline a personalized study and career roadmap.",
    ],
  },
  {
    candidateType: CT_STUDENT_VISA,
    sessionNumber: 3,
    title: "2nd Academic Session on Document Finalization and Application",
    details: [
      "Review and finalize CV and motivation letter.",
      "Guide on application strategies and deadlines.",
      "Ensure all documents meet university requirements.",
      "Finalize the list of universities for application.",
    ],
  },
  {
    candidateType: CT_STUDENT_VISA,
    sessionNumber: 4,
    title: "3rd Academic Session on Advance Application Support",
    details: [
      "Tailor applications to specific university programs.",
      "Review application documents for completeness and quality.",
      "Share tips for accurate and timely submissions.",
      "Assist in the application submission process.",
    ],
  },
  {
    candidateType: CT_STUDENT_VISA,
    sessionNumber: 5,
    title: "4th Academic Session on Final Review, Scholarship & Career Planning",
    details: [
      "Follow up on submitted applications.",
      "Take steps based on follow up result.",
      "Provide tailored career advice for internships.",
      "Identify potential scholarships aligned with your profile.",
    ],
  },
  {
    candidateType: CT_AUSBILDUNG_OC,
    sessionNumber: 1,
    title: "Profile Assessment",
    details: ["Academic profile evaluation", "Eligibility checking", "Career pathway consultation", "Job sector consultation"],
  },
  {
    candidateType: CT_AUSBILDUNG_OC,
    sessionNumber: 2,
    title: "1st Professional Session on Career Consultation and Documents Review",
    details: [
      "Review and provide feedback on resume (CV), cover letter, and profile.",
      "Create a personalized career roadmap with actionable steps.",
      "Identify sectors and industries that align with skills and experiences.",
      "Discuss job roles and market demand to focus job search.",
    ],
  },
  {
    candidateType: CT_AUSBILDUNG_OC,
    sessionNumber: 3,
    title: "2nd Professional Session on Advanced Application Strategies & Document Finalization",
    details: [
      "Discuss advanced job application strategies specific to the German job market.",
      "Customize applications for roles that align with goals.",
      "Finalize CV and cover letter to tailor them for job opportunities.",
      "Learn how to effectively navigate job portals to find the right positions.",
    ],
  },
  {
    candidateType: CT_AUSBILDUNG_OC,
    sessionNumber: 4,
    title: "3rd Professional Session on Interview Preparation & LinkedIn Optimization",
    details: [
      "In-depth discussion on how recruitment works in Germany.",
      "Guidance on interview questions and strategies to address them effectively.",
      "Conduct mock interviews with a focus on industry-specific questions.",
      "Enhance LinkedIn profile to boost visibility to recruiters.",
    ],
  },
  {
    candidateType: CT_AUSBILDUNG_OC,
    sessionNumber: 5,
    title: "4th Professional Session on Final Review & Career Strategy",
    details: [
      "Review networking experiences and insights.",
      "Assess the list of target companies compiled during Session 1.",
      "Conduct a final review of CV and cover letter to ensure they meet professional standards.",
      "Reflect on achievements and define next steps for career growth.",
    ],
  },
];

/** Maps any stored candidate type / workflow label to the template candidate type. */
export function normalizeCandidateType(raw?: string): string {
  const v = (raw || "").toLowerCase();
  if (/ausbildung|opportunity|chancenkarte|employment|job/.test(v)) return CT_AUSBILDUNG_OC;
  if (/training|language/.test(v)) return "Training & Language";
  if (/student|academic|visa|master|bachelor/.test(v) || !v) return CT_STUDENT_VISA;
  return raw || CT_STUDENT_VISA;
}

export function findSessionTemplate(templates: SessionTemplate[], candidateType: string, sessionNumber: number): SessionTemplate | undefined {
  const exact = templates.find((t) => t.candidateType === candidateType && t.sessionNumber === sessionNumber && t.isActive !== false);
  if (exact) return exact;
  const norm = normalizeCandidateType(candidateType);
  return templates.find((t) => normalizeCandidateType(t.candidateType) === norm && t.sessionNumber === sessionNumber && t.isActive !== false);
}

export const detailsToText = (details: string[]) => details.map((d) => `• ${d}`).join("\n");
