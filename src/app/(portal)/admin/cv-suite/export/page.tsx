import { getAllCandidatesAction } from "../actions";
import { ExportCenterClient } from "./ExportCenterClient";

export const dynamic = "force-dynamic";

export default async function ExportCenterPage() {
  const candidates = await getAllCandidatesAction();
  return <ExportCenterClient candidates={candidates} />;
}
