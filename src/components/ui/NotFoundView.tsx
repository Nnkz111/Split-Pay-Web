"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { Header } from "./Header";

export function NotFoundView() {
  const { t } = useLanguage();
  return (
    <div className="flex min-h-dvh flex-col">
      <Header title={t.app.name} />
      <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-danger-soft)] text-[var(--color-danger)]">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-[var(--color-ink)]">
          {t.app.notFoundTitle}
        </h2>
        <p className="mb-6 max-w-xs text-sm text-[var(--color-ink-muted)]">
          {t.app.notFoundBody}
        </p>
        <Link
          href="/"
          className="btn-press inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[var(--color-brand)] px-6 text-sm font-semibold text-white hover:bg-[var(--color-brand-dark)]"
        >
          {t.app.backHome}
        </Link>
      </main>
    </div>
  );
}
