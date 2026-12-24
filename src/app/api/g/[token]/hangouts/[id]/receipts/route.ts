import { getStore } from "@/lib/db";
import { handleServerError, jsonError, jsonOk, notFound } from "@/lib/http";
import { isValidUuid, validateUploadedImage } from "@/lib/security";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  try {
    const { token, id } = await context.params;
    const formData = await request.formData();
    const file = formData.get("file");
    const uploadedByRaw = formData.get("uploaded_by");
    const uploadedBy =
      typeof uploadedByRaw === "string" && isValidUuid(uploadedByRaw)
        ? uploadedByRaw
        : null;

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
    const receipt = await store.createReceipt(
      token,
      id,
      validation.buffer,
      validation.mimeType,
      validation.ext,
      uploadedBy,
    );
    if (!receipt) return notFound();
    return jsonOk({ receipt }, 201);
  } catch (err) {
    return handleServerError(err);
  }
}
