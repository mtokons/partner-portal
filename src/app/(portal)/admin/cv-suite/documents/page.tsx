import { getDocumentCompletenessAction } from "../actions";
import { DocumentsClient } from "./DocumentsClient";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const data = await getDocumentCompletenessAction();
  return <DocumentsClient data={data} />;
}
