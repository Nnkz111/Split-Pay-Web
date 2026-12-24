import { getStore } from "@/lib/db";
import { handleServerError, jsonOk, notFound } from "@/lib/http";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const store = getStore();
    const deleted = await store.deletePayment(token, id);
    if (!deleted) return notFound();
    return jsonOk({ ok: true });
  } catch (err) {
    return handleServerError(err);
  }
}
