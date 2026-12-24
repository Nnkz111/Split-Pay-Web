import { NextResponse } from "next/server";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}

export function jsonError(message: string, status: number, code?: string) {
  return NextResponse.json(
    { error: message, ...(code ? { code } : {}) },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

export function notFound() {
  return jsonError("Not found", 404, "NOT_FOUND");
}

export async function readJsonBody(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function handleServerError(err: unknown) {
  console.error("[SplitPay API error]", err instanceof Error ? err.message : err);
  return jsonError("Internal server error", 500, "INTERNAL_ERROR");
}
