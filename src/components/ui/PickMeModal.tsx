"use client";

import { saveMyMemberId } from "@/lib/preferences";
import type { MemberView } from "@/lib/types";

interface PickMeModalProps {
  groupId: string;
  members: MemberView[];
  onPicked: (memberId: string) => void;
}

export function PickMeModal({ groupId, members, onPicked }: PickMeModalProps) {
  const handleSelect = (memberId: string) => {
    saveMyMemberId(groupId, memberId);
    onPicked(memberId);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="safe-bottom max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4">
          <h2 className="text-xl font-bold text-[var(--color-ink)]">
            ທ່ານແມ່ນໃຜ?
          </h2>
          <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
            ກະລຸນາເລືອກຊື່ຂອງທ່ານກ່ອນໃຊ້ງານ. ໂທລະສັບຈະຈື່ໄວ້ ແລະ ປ່ຽນພາຍຫຼັງໄດ້.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {members.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => handleSelect(m.id)}
              className="btn-press inline-flex min-h-[46px] items-center rounded-2xl bg-[var(--color-bg)] px-4 text-sm font-semibold text-[var(--color-ink)] ring-1 ring-[var(--color-border)] hover:bg-[var(--color-brand)] hover:text-white hover:ring-[var(--color-brand)]"
            >
              {m.name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
