import { getStore } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { createMemberSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const body = await readJsonBody(request);
    const parsed = createMemberSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid member name", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const member = await store.addMember(token, parsed.data.name);
    if (!member) return notFound();
    return jsonOk({ member }, 201);
  } catch (err) {
    return handleServerError(err);
  }
}
