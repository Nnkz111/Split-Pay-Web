import crypto from "crypto";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

/**
 * Generate a cryptographically random group token (>= 128 bits).
 * 24 bytes base64url = 192 bits of entropy, 32 URL-safe chars.
 */
export function generateGroupToken(): string {
  return crypto.randomBytes(24).toString("base64url");
}

export function isValidTokenFormat(token: string): boolean {
  return /^[A-Za-z0-9_-]{22,128}$/.test(token);
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }
  // GIF: GIF87a or GIF89a
  if (
    buffer[0] === 0x47 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x38 &&
    (buffer[4] === 0x37 || buffer[4] === 0x39) &&
    buffer[5] === 0x61
  ) {
    return "image/gif";
  }
  // WEBP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return "image/webp";
  }

  return null;
}

export function mimeToExtension(mime: string): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}

export async function validateUploadedImage(file: File | null): Promise<
  | { ok: true; buffer: Buffer; mimeType: string; ext: string }
  | { ok: false; code: "MISSING" | "TOO_LARGE" | "INVALID_TYPE" }
> {
  if (!file || typeof file.arrayBuffer !== "function") {
    return { ok: false, code: "MISSING" };
  }
  if (file.size <= 0) {
    return { ok: false, code: "MISSING" };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, code: "TOO_LARGE" };
  }
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, code: "TOO_LARGE" };
  }
  const detectedMime = detectImageMimeFromBytes(buffer);
  if (!detectedMime || !ALLOWED_IMAGE_MIME_TYPES.has(detectedMime)) {
    return { ok: false, code: "INVALID_TYPE" };
  }
  return {
    ok: true,
    buffer,
    mimeType: detectedMime,
    ext: mimeToExtension(detectedMime),
  };
}

function getLocalSigningSecret(): string {
  return (
    process.env.LOCAL_SIGNING_SECRET ||
    process.env.CRON_SECRET ||
    "split-pay-local-dev-signing-secret"
  );
}

/**
 * Create a short-lived HMAC signature for local dev private file serving.
 */
export function signLocalFilePath(
  filePath: string,
  expiresInSeconds = 600,
): { exp: string; sig: string } {
  const exp = String(Math.floor(Date.now() / 1000) + expiresInSeconds);
  const sig = crypto
    .createHmac("sha256", getLocalSigningSecret())
    .update(`${filePath}:${exp}`)
    .digest("base64url");
  return { exp, sig };
}

export function verifyLocalFileSignature(
  filePath: string,
  exp: string | null,
  sig: string | null,
): boolean {
  if (!exp || !sig) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum < Math.floor(Date.now() / 1000)) {
    return false;
  }
  const expected = crypto
    .createHmac("sha256", getLocalSigningSecret())
    .update(`${filePath}:${exp}`)
    .digest("base64url");
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch {
    return false;
  }
}
