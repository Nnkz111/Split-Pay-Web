"use client";

import { Download, ShieldAlert, X } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatDateTime } from "@/lib/format";

interface QrModalProps {
  memberName: string;
  qrUrl: string;
  qrUpdatedAt: string | null;
  onClose: () => void;
}

export function QrModal({
  memberName,
  qrUrl,
  qrUpdatedAt,
  onClose,
}: QrModalProps) {
  const { locale, t } = useLanguage();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-[var(--color-ink)]">
              {memberName}
            </h2>
            {qrUpdatedAt && (
              <p className="text-xs text-[var(--color-ink-muted)]">
                {t.groupHome.qrUpdatedAt}: {formatDateTime(qrUpdatedAt, locale)}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.app.close}
            className="btn-press inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-center justify-center overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white p-3">
          <img
            src={qrUrl}
            alt={`${memberName} QR`}
            className="max-h-[60vh] w-full object-contain"
          />
        </div>

        <div className="mb-4 flex items-start gap-2 rounded-xl bg-[#FFF7ED] p-3 text-xs leading-relaxed text-[#9A3412]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{t.summary.qrSafetyBanner}</p>
        </div>

        <div className="flex gap-2">
          <a
            href={qrUrl}
            download={`${memberName.replace(/\s+/g, "_")}-QR.png`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--color-brand)] px-4 text-sm font-semibold text-white hover:bg-[var(--color-brand-dark)]"
          >
            <Download className="h-4 w-4" />
            <span>{t.summary.saveQr}</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="btn-press min-h-[46px] rounded-2xl border border-[var(--color-border)] bg-white px-4 text-sm font-semibold text-[var(--color-ink)]"
          >
            {t.app.close}
          </button>
        </div>
      </div>
    </div>
  );
}
