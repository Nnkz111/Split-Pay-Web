import { getStore } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { updateMemberSchema } from "@/lib/validation";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = updateMemberSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid member update", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const member = await store.updateMember(token, id, parsed.data);
    if (!member) return notFound();
    return jsonOk({ member });
  } catch (err) {
    return handleServerError(err);
  }
}
