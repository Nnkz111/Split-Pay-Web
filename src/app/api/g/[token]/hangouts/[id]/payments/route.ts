import { getStore } from "@/lib/db";
import {
  handleServerError,
  jsonError,
  jsonOk,
  notFound,
  readJsonBody,
} from "@/lib/http";
import { createPaymentSchema } from "@/lib/validation";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const body = await readJsonBody(request);
    const parsed = createPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid payment details", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const payment = await store.createPayment(token, id, parsed.data);
    if (payment === null) return notFound();
    if (payment === "CONFLICT") {
      return jsonError(
        "Transfer amounts changed. Please refresh and try again.",
        409,
        "TRANSFER_CHANGED",
      );
    }
    return jsonOk({ payment }, 201);
  } catch (err) {
    return handleServerError(err);
  }
}
