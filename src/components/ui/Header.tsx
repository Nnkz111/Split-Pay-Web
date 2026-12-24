"use client";

import Link from "next/link";
import { ArrowLeft, Globe } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import type { ReactNode } from "react";

interface HeaderProps {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  rightSlot?: ReactNode;
}

export function LanguageSwitchButton() {
  const { locale, toggleLocale, t } = useLanguage();
  return (
    <button
      type="button"
      onClick={toggleLocale}
      aria-label={t.app.languageLabel}
      className="btn-press inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] shadow-xs hover:bg-[var(--color-surface-muted)]"
    >
      <Globe className="h-3.5 w-3.5 text-[var(--color-brand)]" />
      <span>{locale === "lo" ? t.app.switchToEn : t.app.switchToLo}</span>
    </button>
  );
}

export function Header({
  title,
  subtitle,
  backHref,
  backLabel,
  rightSlot,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--color-border)] bg-[var(--color-bg)]/92 px-4 py-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {backHref && (
            <Link
              href={backHref}
              aria-label={backLabel || "Back"}
              className="btn-press inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--color-border)] bg-white text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold leading-snug text-[var(--color-ink)]">
              {title}
            </h1>
            {subtitle && (
              <p className="truncate text-xs text-[var(--color-ink-muted)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {rightSlot}
          <LanguageSwitchButton />
        </div>
      </div>
    </header>
  );
}
