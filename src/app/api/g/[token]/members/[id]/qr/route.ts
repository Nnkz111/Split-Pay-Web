import { getStore } from "@/lib/db";
import { handleServerError, jsonError, jsonOk, notFound } from "@/lib/http";
import { validateUploadedImage } from "@/lib/security";

export async function PUT(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");
    const validation = await validateUploadedImage(
      file instanceof File ? file : null,
    );

    if (!validation.ok) {
      if (validation.code === "TOO_LARGE") {
        return jsonError("Image must be 5 MB or smaller", 413, "FILE_TOO_LARGE");
      }
      return jsonError(
        "Please upload a valid image (JPG, PNG, WebP, or GIF)",
        400,
        "INVALID_IMAGE",
      );
    }

    const store = getStore();
    const member = await store.setMemberQr(
      token,
      id,
      validation.buffer,
      validation.mimeType,
      validation.ext,
    );
    if (!member) return notFound();
    return jsonOk({ member });
  } catch (err) {
    return handleServerError(err);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const store = getStore();
    const member = await store.deleteMemberQr(token, id);
    if (!member) return notFound();
    return jsonOk({ member });
  } catch (err) {
    return handleServerError(err);
  }
}
