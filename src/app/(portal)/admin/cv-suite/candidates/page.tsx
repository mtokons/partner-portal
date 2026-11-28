import { getAllCandidatesAction } from "../actions";
import { CandidatesPageClient } from "./CandidatesPageClient";

export const dynamic = "force-dynamic";

export default async function CvSuiteCandidatesPage() {
  const candidates = await getAllCandidatesAction();

  return <CandidatesPageClient candidates={candidates} />;
}
