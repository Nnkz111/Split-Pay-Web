import { getStore, isLocalStoreMode } from "@/lib/db";
import { handleServerError, jsonOk, notFound } from "@/lib/http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const store = getStore();
    const data = await store.getGroupDashboard(token);
    if (!data) return notFound();
    return jsonOk({ ...data, localMode: isLocalStoreMode() });
  } catch (err) {
    return handleServerError(err);
  }
}
