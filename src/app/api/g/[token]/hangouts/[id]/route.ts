import { getStore, isLocalStoreMode } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { updateHangoutSchema } from "@/lib/validation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const store = getStore();
    const detail = await store.getHangoutDetail(token, id);
    if (!detail) return notFound();
    return jsonOk({ ...detail, localMode: isLocalStoreMode() });
  } catch (err) {
    return handleServerError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = updateHangoutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid hangout update", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const result = await store.updateHangout(token, id, parsed.data);
    if (!result) return notFound();
    return jsonOk(result);
  } catch (err) {
    return handleServerError(err);
  }
}
