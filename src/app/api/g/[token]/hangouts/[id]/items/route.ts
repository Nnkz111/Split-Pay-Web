import { getStore } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { createItemSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = createItemSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid item details", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const item = await store.createItem(token, id, parsed.data);
    if (!item) return notFound();
    return jsonOk({ item }, 201);
  } catch (err) {
    return handleServerError(err);
  }
}
