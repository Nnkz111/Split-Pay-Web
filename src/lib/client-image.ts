const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export function validateImageClientSide(
  file: File,
): "OK" | "INVALID_TYPE" | "TOO_LARGE" {
  if (!ALLOWED_TYPES.has(file.type)) {
    return "INVALID_TYPE";
  }
  if (file.size > MAX_BYTES) {
    return "TOO_LARGE";
  }
  return "OK";
}

/**
 * Compress and resize receipt photos on the phone before upload to save storage.
 * Never use this for QR codes, which must stay pixel-sharp to scan reliably.
 */
export async function compressReceiptImage(
  file: File,
  maxDimension = 1600,
  quality = 0.78,
): Promise<File> {
  if (!ALLOWED_TYPES.has(file.type) || file.type === "image/gif") {
    return file;
  }

  try {
    const img = await loadImage(file);
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return file;

    let targetW = w;
    let targetH = h;
    const longest = Math.max(w, h);
    if (longest > maxDimension) {
      const ratio = maxDimension / longest;
      targetW = Math.round(w * ratio);
      targetH = Math.round(h * ratio);
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;

    // White background in case of transparent PNG receipts
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", quality);
    });

    if (!blob) return file;
    // Only replace if smaller or original exceeded size cap
    if (blob.size >= file.size && file.size <= MAX_BYTES) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "receipt";
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch {
    return file;
  }
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
