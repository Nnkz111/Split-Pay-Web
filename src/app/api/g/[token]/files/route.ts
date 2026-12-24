import { NextResponse } from "next/server";
import { getStore } from "@/lib/db";
import { notFound } from "@/lib/http";
import { verifyLocalFileSignature } from "@/lib/security";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const store = getStore();
  if (!store.readLocalFile) return notFound();

  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");
  const exp = url.searchParams.get("exp");
  const sig = url.searchParams.get("sig");

  if (!filePath || !verifyLocalFileSignature(filePath, exp, sig)) {
    return notFound();
  }

  const group = await store.getGroupByToken(token);
  if (!group) return notFound();

  // Verify the file belongs to this group's prefix
  if (!filePath.startsWith(`${group.id}/`)) {
    return notFound();
  }

  const file = await store.readLocalFile(filePath);
  if (!file) return notFound();

  return new NextResponse(new Uint8Array(file.buffer), {
    status: 200,
    headers: {
      "Content-Type": file.mimeType,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
