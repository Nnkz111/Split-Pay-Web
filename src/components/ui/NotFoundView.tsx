"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { Header } from "./Header";

export function NotFoundView() {
  return (
    <div className="flex min-h-dvh flex-col">
      <Header title="ອະໄຣເອ່ຍ" />
      <main className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--color-danger-soft)] text-[var(--color-danger)]">
          <AlertCircle className="h-7 w-7" />
        </div>
        <h2 className="mb-2 text-xl font-bold text-[var(--color-ink)]">
          ບໍ່ພົບລິ້ງນີ້
        </h2>
        <p className="mb-6 max-w-xs text-sm text-[var(--color-ink-muted)]">
          ບໍ່ພົບກຸ່ມ ຫຼື ລາຍການນີ້. ກະລຸນາກວດລິ້ງລັບຈາກກຸ່ມແຊັດຂອງທ່ານ.
        </p>
        <Link
          href="/"
          className="btn-press inline-flex min-h-[48px] items-center justify-center rounded-2xl bg-[var(--color-brand)] px-6 text-sm font-semibold text-white hover:bg-[var(--color-brand-dark)]"
        >
          ສ້າງກຸ່ມໃໝ່
        </Link>
      </main>
    </div>
  );
}
