"use client";

import { useRef, useState } from "react";
import { QrCode, Trash2, Upload, ShieldAlert } from "lucide-react";
import { validateImageClientSide } from "@/lib/client-image";
import { formatDateTime } from "@/lib/format";
import type { MemberView } from "@/lib/types";

interface QrUploadControlProps {
  token: string;
  member: MemberView;
  onUpdated: (member: MemberView) => void;
  onToast: (message: string, tone?: "default" | "success" | "error") => void;
  onViewQr?: (member: MemberView) => void;
  compact?: boolean;
}

export function QrUploadControl({
  token,
  member,
  onUpdated,
  onToast,
  onViewQr,
  compact = false,
}: QrUploadControlProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const check = validateImageClientSide(file);
    if (check === "INVALID_TYPE") {
      onToast("ກະລຸນາເລືອກໄຟລ໌ຮູບພາບ (JPG, PNG, WebP ຫຼື GIF).", "error");
      return;
    }
    if (check === "TOO_LARGE") {
      onToast("ຮູບພາບຕ້ອງມີຂະໜາດບໍ່ເກີນ 5 MB.", "error");
      return;
    }

    setUploading(true);
    try {
      const formData = new FormData();
      // Keep QR image original & sharp (never aggressively resize QR pixels)
      formData.append("file", file);

      const res = await fetch(`/api/g/${token}/members/${member.id}/qr`, {
        method: "PUT",
        body: formData,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        onToast(
          body.code === "FILE_TOO_LARGE"
            ? "ຮູບພາບຕ້ອງມີຂະໜາດບໍ່ເກີນ 5 MB."
            : body.code === "INVALID_IMAGE"
              ? "ກະລຸນາເລືອກໄຟລ໌ຮູບພາບ (JPG, PNG, WebP ຫຼື GIF)."
              : "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.",
          "error",
        );
        return;
      }
      const data = await res.json();
      onUpdated(data.member);
      onToast("ບັນທຶກ QR ທະນາຄານແລ້ວ", "success");
    } catch {
      onToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = async () => {
    setUploading(true);
    try {
      const res = await fetch(`/api/g/${token}/members/${member.id}/qr`, {
        method: "DELETE",
      });
      if (!res.ok) {
        onToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
        return;
      }
      const data = await res.json();
      onUpdated(data.member);
      onToast("ລຶບ QR ທະນາຄານແລ້ວ", "default");
    } catch {
      onToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={handleFileChange}
        className="hidden"
      />

      {member.qr_url ? (
        <div className="flex items-center gap-3 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-2.5">
          <button
            type="button"
            onClick={() => onViewQr?.(member)}
            className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--color-border)] bg-white p-1"
          >
            <img
              src={member.qr_url}
              alt={`${member.name} QR`}
              className="h-full w-full object-contain"
            />
          </button>
          <div className="min-w-0 flex-1">
            {member.qr_updated_at && (
              <p className="text-xs text-[var(--color-ink-muted)]">
                ອັບເດດ QR ເມື່ອ:{" "}
                {formatDateTime(member.qr_updated_at)}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-border)] hover:bg-[var(--color-surface-muted)] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>
                  {uploading ? "ກຳລັງອັບໂຫຼດ QR..." : "ປ່ຽນ QR ຂອງຂ້ອຍ"}
                </span>
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={handleRemove}
                className="btn-press inline-flex min-h-[38px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)] disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>ລຶບ QR</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="btn-press flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--color-brand)]/50 bg-[var(--color-brand-soft)]/70 px-4 text-sm font-semibold text-[var(--color-brand-dark)] hover:bg-[var(--color-brand-soft)] disabled:opacity-60"
        >
          <QrCode className="h-4 w-4" />
          <span>
            {uploading ? "ກຳລັງອັບໂຫຼດ QR..." : "ອັບໂຫຼດ QR ທະນາຄານ"}
          </span>
        </button>
      )}

      {!compact && (
        <div className="flex items-start gap-2 text-xs text-[var(--color-ink-muted)]">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C2410C]" />
          <p>ທຸກຄົນທີ່ມີລິ້ງກຸ່ມສາມາດປ່ຽນ QR ໄດ້. ກະລຸນາກວດຊື່ຜູ້ຮັບໃນແອັບທະນາຄານທຸກຄັ້ງກ່ອນໂອນ.</p>
        </div>
      )}
    </div>
  );
}
