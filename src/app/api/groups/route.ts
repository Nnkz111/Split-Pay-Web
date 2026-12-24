import { getStore, isLocalStoreMode } from "@/lib/db";
import { handleServerError, jsonError, jsonOk, readJsonBody } from "@/lib/http";
import { createGroupSchema } from "@/lib/validation";

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const parsed = createGroupSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid group details", 400, "VALIDATION_ERROR");
    }

    const store = getStore();
    const result = await store.createGroup(parsed.data.name, parsed.data.members);
    return jsonOk(
      {
        ...result,
        sharePath: `/g/${result.group.token}`,
        localMode: isLocalStoreMode(),
      },
      201,
    );
  } catch (err) {
    return handleServerError(err);
  }
}
