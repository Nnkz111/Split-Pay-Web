import { getStore } from "@/lib/db";
import { todayIsoDate } from "@/lib/format";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { createHangoutSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const body = await readJsonBody(request);
    const parsed = createHangoutSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid hangout details", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const hangout = await store.createHangout(token, {
      title: parsed.data.title,
      date: parsed.data.date ?? todayIsoDate(),
      attendeeIds: parsed.data.attendeeIds,
    });
    if (!hangout) return notFound();
    return jsonOk({ hangout }, 201);
  } catch (err) {
    return handleServerError(err);
  }
}
