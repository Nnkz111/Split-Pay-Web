"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

interface ToastProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onClose: () => void;
  tone?: "default" | "error" | "success";
  durationMs?: number;
}

export function Toast({
  message,
  actionLabel,
  onAction,
  onClose,
  tone = "default",
  durationMs = 5000,
}: ToastProps) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, durationMs);
    return () => window.clearTimeout(timer);
  }, [onClose, durationMs, message]);

  const bgClass =
    tone === "error"
      ? "bg-[#9F1239] text-white"
      : tone === "success"
        ? "bg-[#0F766E] text-white"
        : "bg-[#1A1C19] text-white";

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 mx-auto flex max-w-lg justify-center px-4">
      <div
        role="status"
        className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm font-medium shadow-lg ${bgClass}`}
      >
        <span className="min-w-0 flex-1">{message}</span>
        <div className="flex shrink-0 items-center gap-2">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="btn-press min-h-[36px] rounded-xl bg-white/20 px-3 text-xs font-bold text-white hover:bg-white/30"
            >
              {actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
