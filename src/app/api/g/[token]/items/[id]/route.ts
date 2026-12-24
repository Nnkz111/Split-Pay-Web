import { getStore } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { updateItemSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = updateItemSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid item update", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const item = await store.updateItem(token, id, parsed.data);
    if (!item) return notFound();
    return jsonOk({ item });
  } catch (err) {
    return handleServerError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const store = getStore();
    const item = await store.deleteItem(token, id);
    if (!item) return notFound();
    return jsonOk({ item });
  } catch (err) {
    return handleServerError(err);
  }
}
