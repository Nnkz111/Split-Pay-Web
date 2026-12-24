import { getStore } from "@/lib/db";
import { handleServerError, jsonError, jsonOk } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET?.trim();
    if (secret) {
      const auth = request.headers.get("authorization");
      if (auth !== `Bearer ${secret}`) {
        return jsonError("Unauthorized", 401, "UNAUTHORIZED");
      }
    }

    const store = getStore();
    const res = await store.keepAlive();
    return jsonOk({
      ok: res.ok,
      mode: store.mode,
      groups: res.count,
      ts: new Date().toISOString(),
    });
  } catch (err) {
    return handleServerError(err);
  }
}
