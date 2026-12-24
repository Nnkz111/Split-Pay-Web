"use client";

import { Suspense, use, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Calendar,
  Camera,
  Check,
  PieChart,
  Plus,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { Header } from "@/components/ui/Header";
import { NotFoundView } from "@/components/ui/NotFoundView";
import { PickMeModal } from "@/components/ui/PickMeModal";
import { Toast } from "@/components/ui/Toast";
import { useAutoReload } from "@/hooks/useAutoReload";
import {
  compressReceiptImage,
  validateImageClientSide,
} from "@/lib/client-image";
import {
  formatDateShort,
  formatKip,
  roundKipToThousand,
} from "@/lib/format";
import { getMyMemberId, saveRecentGroup } from "@/lib/preferences";
import type { HangoutDetailResponse, ReceiptView } from "@/lib/types";

interface HangoutApiResponse extends HangoutDetailResponse {
  localMode?: boolean;
}

function HangoutPageInner({
  token,
  hangoutId,
}: {
  token: string;
  hangoutId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState<HangoutApiResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);

  // Edit attendees & newly added member review
  const [showEditHangout, setShowEditHangout] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDate, setEditDate] = useState("");
  const [editAttendees, setEditAttendees] = useState<string[]>([]);
  const [savingHangout, setSavingHangout] = useState(false);
  const [newlyAddedIds, setNewlyAddedIds] = useState<string[]>([]);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewMemberId, setReviewMemberId] = useState<string | null>(null);
  const [reviewSelectedItems, setReviewSelectedItems] = useState<string[]>([]);
  const [applyingReview, setApplyingReview] = useState(false);

  // Receipt upload & viewer
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [previewReceipt, setPreviewReceipt] = useState<ReceiptView | null>(null);

  // Toast with optional undo
  const [toast, setToast] = useState<{
    message: string;
    tone?: "default" | "success" | "error";
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(`/api/g/${token}/hangouts/${hangoutId}`, {
        cache: "no-store",
      });
      if (res.status === 404) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      if (!res.ok) {
        setSyncError(true);
        setLoading(false);
        return;
      }
      const json: HangoutApiResponse = await res.json();
      setData(json);
      setSyncError(false);
      setNotFound(false);
      const storedMe = getMyMemberId(json.group.id);
      setMeId(
        storedMe && json.members.some((m) => m.id === storedMe) ? storedMe : null,
      );
      saveRecentGroup(json.group.token, json.group.name);
    } catch {
      setSyncError(true);
    } finally {
      setLoading(false);
    }
  }, [token, hangoutId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Show Undo toast if redirected from deleting an item
  useEffect(() => {
    const deletedItemId = searchParams.get("deletedItemId");
    if (!deletedItemId) return;

    const handleUndo = async () => {
      try {
        const res = await fetch(`/api/g/${token}/items/${deletedItemId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ restore: true }),
        });
        if (res.ok) {
          setToast({ message: "ກູ້ຄືນລາຍການແລ້ວ", tone: "success" });
          await loadData();
        }
      } catch {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
      }
    };

    setToast({
      message: "ລຶບລາຍການແລ້ວ",
      actionLabel: "ກູ້ຄືນ",
      onAction: () => void handleUndo(),
    });
    router.replace(`/g/${token}/h/${hangoutId}`, { scroll: false });
  }, [searchParams, token, hangoutId, router, loadData]);

  const { isOffline, triggerReload } = useAutoReload(loadData, {
    intervalMs: 5000,
    enabled: !notFound && !showEditHangout && !showReviewModal,
  });

  if (notFound) return <NotFoundView />;

  if (loading && !data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header title="ອະໄຣເອ່ຍ" backHref={`/g/${token}`} />
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          ກຳລັງໂຫຼດ...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header title="ອະໄຣເອ່ຍ" backHref={`/g/${token}`} />
        <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="text-sm text-[var(--color-ink-muted)]">
            ບໍ່ສາມາດໂຫຼດຂໍ້ມູນໃໝ່ໄດ້
          </p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void triggerReload();
            }}
            className="btn-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[var(--color-brand)] px-5 text-sm font-semibold text-white"
          >
            <RefreshCw className="h-4 w-4" />
            <span>ລອງໃໝ່</span>
          </button>
        </div>
      </div>
    );
  }

  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const attendeeSet = new Set(data.attendeeIds);
  const attendees = data.members.filter((m) => attendeeSet.has(m.id));
  const selectableMembers = data.members.filter(
    (m) => !m.hidden || attendeeSet.has(m.id),
  );

  const myBalance = meId
    ? data.calculation.balances.find((b) => b.memberId === meId)
    : null;
  const isSettled = data.hangout.status === "settled";

  const openEditHangout = () => {
    setEditTitle(data.hangout.title);
    setEditDate(data.hangout.date);
    setEditAttendees(data.attendeeIds);
    setShowEditHangout(true);
  };

  const handleSaveHangout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTitle.trim() || editAttendees.length === 0) return;
    setSavingHangout(true);
    try {
      const res = await fetch(`/api/g/${token}/hangouts/${hangoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle.trim(),
          date: editDate,
          attendeeIds: editAttendees,
        }),
      });
      if (!res.ok) {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
        return;
      }
      const json = await res.json();
      setShowEditHangout(false);
      await loadData();
      if (
        Array.isArray(json.addedMemberIds) &&
        json.addedMemberIds.length > 0 &&
        data.items.length > 0
      ) {
        setNewlyAddedIds(json.addedMemberIds);
      }
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setSavingHangout(false);
    }
  };

  const openReviewItems = (memberId: string) => {
    setReviewMemberId(memberId);
    const alreadyIn = data.items
      .filter((item) => item.sharer_ids.includes(memberId))
      .map((item) => item.id);
    setReviewSelectedItems(alreadyIn);
    setShowReviewModal(true);
  };

  const handleApplyReview = async () => {
    if (!reviewMemberId) return;
    setApplyingReview(true);
    try {
      const selectedSet = new Set(reviewSelectedItems);
      const updates: Array<Promise<Response>> = [];
      for (const item of data.items) {
        const hasMember = item.sharer_ids.includes(reviewMemberId);
        const shouldHave = selectedSet.has(item.id);
        if (hasMember === shouldHave) continue;
        const nextSharers = shouldHave
          ? [...item.sharer_ids, reviewMemberId]
          : item.sharer_ids.filter((id) => id !== reviewMemberId);
        if (nextSharers.length === 0) continue;
        updates.push(
          fetch(`/api/g/${token}/items/${item.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sharer_ids: nextSharers,
              actor_member_id: meId,
            }),
          }),
        );
      }
      await Promise.all(updates);
      setShowReviewModal(false);
      setNewlyAddedIds((prev) => prev.filter((id) => id !== reviewMemberId));
      await loadData();
      setToast({ message: "ອັບເດດແລ້ວ", tone: "success" });
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setApplyingReview(false);
    }
  };

  const handleReceiptSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const rawFile = e.target.files?.[0];
    e.target.value = "";
    if (!rawFile) return;

    const initialCheck = validateImageClientSide(rawFile);
    if (initialCheck === "INVALID_TYPE") {
      setToast({ message: "ກະລຸນາເລືອກໄຟລ໌ຮູບພາບ (JPG, PNG, WebP ຫຼື GIF).", tone: "error" });
      return;
    }

    setUploadingReceipt(true);
    try {
      // Compress receipt photo client-side before upload to save storage
      const compressed = await compressReceiptImage(rawFile);
      const finalCheck = validateImageClientSide(compressed);
      if (finalCheck === "TOO_LARGE") {
        setToast({ message: "ຮູບພາບຕ້ອງມີຂະໜາດບໍ່ເກີນ 5 MB.", tone: "error" });
        return;
      }

      const formData = new FormData();
      formData.append("file", compressed);
      if (meId) formData.append("uploaded_by", meId);

      const res = await fetch(
        `/api/g/${token}/hangouts/${hangoutId}/receipts`,
        {
          method: "POST",
          body: formData,
        },
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setToast({
          message:
            err.code === "FILE_TOO_LARGE"
              ? "ຮູບພາບຕ້ອງມີຂະໜາດບໍ່ເກີນ 5 MB."
              : err.code === "INVALID_IMAGE"
                ? "ກະລຸນາເລືອກໄຟລ໌ຮູບພາບ (JPG, PNG, WebP ຫຼື GIF)."
                : "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.",
          tone: "error",
        });
        return;
      }
      await loadData();
      setToast({ message: "ອັບເດດແລ້ວ", tone: "success" });
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleDeleteReceipt = async (receiptId: string) => {
    try {
      const res = await fetch(`/api/g/${token}/receipts/${receiptId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
        return;
      }
      setPreviewReceipt(null);
      await loadData();
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    }
  };

  return (
    <div className="flex min-h-dvh flex-col pb-28">
      <Header
        title={data.hangout.title}
        subtitle={`${formatDateShort(data.hangout.date)} · ${
          isSettled ? "ປິດບິນແລ້ວ" : "ກຳລັງເປີດ"
        }`}
        backHref={`/g/${token}`}
        backLabel="ກຸ່ມ"
      />

      <main className="flex-1 space-y-4 px-4 py-4">
        {(isOffline || syncError) && (
          <div className="flex items-center justify-between gap-2 rounded-2xl bg-[#FFF7ED] px-3.5 py-2.5 text-xs font-medium text-[#9A3412]">
            <span className="flex items-center gap-1.5">
              <WifiOff className="h-4 w-4 shrink-0" />
              {isOffline ? "ອອຟໄລ — ສະແດງຂໍ້ມູນຫຼ້າສຸດ" : "ບໍ່ສາມາດໂຫຼດຂໍ້ມູນໃໝ່ໄດ້"}
            </span>
            <button
              type="button"
              onClick={() => void triggerReload()}
              className="rounded-lg bg-white px-2.5 py-1 font-semibold ring-1 ring-[#FDBA74]"
            >
              ລອງໃໝ່
            </button>
          </div>
        )}

        {/* Running total + My share */}
        <section className="grid grid-cols-2 gap-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div>
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              ຍອດລວມປັດຈຸບັນ
            </p>
            <p className="tabular-nums mt-0.5 text-2xl font-bold tracking-tight text-[var(--color-ink)]">
              {formatKip(data.calculation.totalKip)}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--color-ink-muted)]">
              {data.items.length} ລາຍການ
            </p>
          </div>
          <div className="border-l border-[var(--color-border)] pl-3">
            {(() => {
              const roundedMyBalance = myBalance
                ? roundKipToThousand(myBalance.balanceKip)
                : null;
              const isOwe = roundedMyBalance !== null && roundedMyBalance < 0;
              const isReceive =
                roundedMyBalance !== null && roundedMyBalance > 0;
              return (
                <>
                  <p className="text-xs font-medium text-[var(--color-ink-muted)]">
                    {isReceive ? "ຈະໄດ້ຮັບຄືນ" : "ຈຳນວນທີ່ຂ້ອຍຕ້ອງຈ່າຍ"}
                  </p>
                  <p
                    className={`tabular-nums mt-0.5 text-2xl font-bold tracking-tight ${
                      isOwe
                        ? "text-[var(--color-negative)]"
                        : isReceive
                          ? "text-[var(--color-positive)]"
                          : "text-[var(--color-brand-dark)]"
                    }`}
                  >
                    {myBalance
                      ? formatKip(
                          roundedMyBalance === 0
                            ? 0
                            : Math.abs(myBalance.balanceKip),
                        )
                      : "—"}
                  </p>
                </>
              );
            })()}
          </div>
        </section>

        {isSettled && (
          <div className="rounded-2xl bg-[var(--color-positive-soft)] px-4 py-2.5 text-xs font-medium text-[var(--color-positive)]">
            ປິດບິນແລ້ວ — ຍັງສາມາດເພີ່ມລາຍການທີ່ລືມໄດ້ທຸກເມື່ອ.
          </div>
        )}

        {/* Banner when a new friend was added to existing hangout */}
        {newlyAddedIds.length > 0 && (
          <section className="space-y-2 rounded-2xl border border-[#FDBA74] bg-[#FFF7ED] p-3.5 text-sm text-[#9A3412]">
            <div className="flex items-start gap-2">
              <UserPlus className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  ມີໝູ່ໃໝ່ເຂົ້າຮ່ວມລາຍການ:{" "}
                  {newlyAddedIds
                    .map((id) => memberMap.get(id)?.name)
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">
                  ລະບົບຍັງບໍ່ໄດ້ເພີ່ມເຂົ້າໃນລາຍການເກົ່າອັດຕະໂນມັດ. ກະລຸນາກວດເພື່ອເລືອກລາຍການທີ່ຕ້ອງຫານຮ່ວມກັນ.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {newlyAddedIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => openReviewItems(id)}
                  className="btn-press min-h-[38px] rounded-xl bg-[#C2410C] px-3 text-xs font-semibold text-white"
                >
                  ກວດລາຍການ: {memberMap.get(id)?.name}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setNewlyAddedIds([])}
                className="btn-press min-h-[38px] rounded-xl bg-white px-3 text-xs font-semibold text-[#9A3412] ring-1 ring-[#FDBA74]"
              >
                ປິດ
              </button>
            </div>
          </section>
        )}

        {/* Attendees */}
        <section className="rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-[var(--color-ink)]">
              <Users className="h-4 w-4 text-[var(--color-brand)]" />
              <span>ຜູ້ເຂົ້າຮ່ວມ</span>
              <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-muted)]">
                {attendees.length}
              </span>
            </h2>
            <button
              type="button"
              onClick={openEditHangout}
              className="btn-press min-h-[36px] rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-xs font-semibold text-[var(--color-ink)]"
            >
              ແກ້ໄຂ
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {attendees.map((m) => (
              <span
                key={m.id}
                className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                  m.id === meId
                    ? "bg-[var(--color-brand-soft)] text-[var(--color-brand-dark)]"
                    : "bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
                }`}
              >
                {m.name}
              </span>
            ))}
          </div>
        </section>

        {/* Items list */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              ລາຍການຊື້
            </h2>
            <span className="text-xs text-[var(--color-ink-muted)]">
              {data.items.length > 0 ? "ກົດເພື່ອແກ້ໄຂ" : ""}
            </span>
          </div>

          {data.items.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--color-border)] bg-white/70 p-6 text-center">
              <p className="font-semibold text-[var(--color-ink)]">
                ຍັງບໍ່ມີລາຍການ
              </p>
              <p className="mt-1 text-xs text-[var(--color-ink-muted)]">
                ກົດ ເພີ່ມລາຍການ ເພື່ອບັນທຶກສິ່ງທີ່ຊື້.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {data.items.map((item) => {
                const payerName =
                  item.payers && item.payers.length > 1
                    ? item.payers
                        .map(
                          (p) =>
                            `${memberMap.get(p.member_id)?.name ?? "?"} (${formatKip(p.amount_kip)})`,
                        )
                        .join(", ")
                    : (memberMap.get(item.paid_by)?.name ?? "?");
                const allAttendeesShared =
                  attendees.length > 1 &&
                  attendees.every((a) => item.sharer_ids.includes(a.id)) &&
                  item.sharer_ids.length === attendees.length;
                const sharerNames = item.sharer_ids
                  .map((id) => memberMap.get(id)?.name ?? "?")
                  .join(", ");
                const addedBy = item.created_by
                  ? memberMap.get(item.created_by)?.name
                  : null;
                const updatedBy =
                  item.updated_by && item.updated_by !== item.created_by
                    ? memberMap.get(item.updated_by)?.name
                    : null;

                return (
                  <Link
                    key={item.id}
                    href={`/g/${token}/h/${hangoutId}/item/${item.id}`}
                    className="btn-press block rounded-2xl border border-[var(--color-border)] bg-white p-3.5 shadow-xs hover:border-[var(--color-brand)]/40"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="min-w-0 flex-1 text-base font-bold text-[var(--color-ink)]">
                        {item.name}
                      </h3>
                      <span className="tabular-nums shrink-0 text-base font-bold text-[var(--color-ink)]">
                        {formatKip(item.price_kip)}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
                      <span>
                        ຈ່າຍໂດຍ:{" "}
                        <strong className="font-semibold text-[var(--color-ink)]">
                          {payerName}
                        </strong>
                      </span>
                      <span>
                        ຫານໂດຍ:{" "}
                        <strong className="font-semibold text-[var(--color-brand-dark)]">
                          {allAttendeesShared
                            ? `ທຸກຄົນ (${attendees.length})`
                            : sharerNames}
                        </strong>
                      </span>
                    </div>

                    {(addedBy || updatedBy) && (
                      <p className="mt-1 text-[11px] text-[var(--color-ink-muted)]/85">
                        {addedBy ? `ເພີ່ມໂດຍ: ${addedBy}` : ""}
                        {addedBy && updatedBy ? " · " : ""}
                        {updatedBy ? `ແກ້ໄຂໂດຍ: ${updatedBy}` : ""}
                      </p>
                    )}
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Receipts */}
        <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--color-ink)]">
                ຮູບໃບບິນ (ບໍ່ໃສ່ກະໄດ້)
              </h2>
              <p className="text-xs text-[var(--color-ink-muted)]">
                ບໍ່ບັງຄັບ — ລະບົບຈະຫຍໍ້ຂະໜາດຮູບໃຫ້ກ່ອນອັບໂຫຼດ.
              </p>
            </div>
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleReceiptSelected}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingReceipt}
              onClick={() => receiptInputRef.current?.click()}
              className="btn-press inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--color-brand-soft)] px-3.5 text-xs font-semibold text-[var(--color-brand-dark)] disabled:opacity-60"
            >
              <Camera className="h-4 w-4" />
              <span>
                {uploadingReceipt
                  ? "ກຳລັງຫຍໍ້ ແລະ ອັບໂຫຼດ..."
                  : "ເພີ່ມຮູບໃບບິນ"}
              </span>
            </button>
          </div>

          {data.receipts.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-muted)]">
              ຍັງບໍ່ມີຮູບໃບບິນ.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-2">
              {data.receipts.map((receipt) => (
                <button
                  key={receipt.id}
                  type="button"
                  onClick={() => setPreviewReceipt(receipt)}
                  className="btn-press aspect-square overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)]"
                >
                  <img
                    src={receipt.url}
                    alt="Receipt"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Sticky bottom bar: Add item + Summary */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg border-t border-[var(--color-border)] bg-[var(--color-bg)]/95 px-4 pt-3 backdrop-blur-md">
        <div className="grid grid-cols-2 gap-2.5">
          <Link
            href={`/g/${token}/h/${hangoutId}/item`}
            className="btn-press inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl bg-[var(--color-brand)] px-4 text-sm font-bold text-white shadow-sm hover:bg-[var(--color-brand-dark)]"
          >
            <Plus className="h-5 w-5" />
            <span>ເພີ່ມລາຍການ</span>
          </Link>
          <Link
            href={`/g/${token}/h/${hangoutId}/summary`}
            className="btn-press inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-[var(--color-border)] bg-white px-4 text-sm font-bold text-[var(--color-ink)] shadow-xs hover:bg-[var(--color-surface-muted)]"
          >
            <PieChart className="h-4 w-4 text-[var(--color-brand)]" />
            <span>ສະຫຼຸບ</span>
          </Link>
        </div>
      </div>

      {/* Edit Hangout & Attendees modal */}
      {showEditHangout && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setShowEditHangout(false)}
        >
          <form
            onSubmit={handleSaveHangout}
            onClick={(e) => e.stopPropagation()}
            className="safe-bottom max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[var(--color-ink)]">
                ແກ້ໄຂຂໍ້ມູນລາຍການ
              </h2>
              <button
                type="button"
                onClick={() => setShowEditHangout(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold">
                ຊື່ລາຍການ
              </label>
              <input
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                maxLength={100}
                className="min-h-[46px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 outline-none focus:border-[var(--color-brand)] focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-sm font-semibold">
                <Calendar className="h-4 w-4 text-[var(--color-brand)]" />
                ວັນທີ
              </label>
              <input
                type="date"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="min-h-[46px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 outline-none focus:border-[var(--color-brand)] focus:bg-white"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold">
                ຜູ້ເຂົ້າຮ່ວມ
              </label>
              <div className="flex flex-wrap gap-2">
                {selectableMembers.map((m) => {
                  const selected = editAttendees.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setEditAttendees((prev) =>
                          prev.includes(m.id)
                            ? prev.filter((x) => x !== m.id)
                            : [...prev, m.id],
                        )
                      }
                      className={`btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold ring-1 ${
                        selected
                          ? "bg-[var(--color-brand)] text-white ring-[var(--color-brand)]"
                          : "bg-[var(--color-bg)] text-[var(--color-ink)] ring-[var(--color-border)]"
                      }`}
                    >
                      {selected && <Check className="h-4 w-4" />}
                      <span>{m.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingHangout || !editTitle.trim() || editAttendees.length === 0}
              className="btn-press min-h-[50px] w-full rounded-2xl bg-[var(--color-brand)] px-5 text-base font-bold text-white disabled:opacity-50"
            >
              {savingHangout ? "ກຳລັງບັນທຶກ..." : "ບັນທຶກລາຍຊື່"}
            </button>
          </form>
        </div>
      )}

      {/* Review existing items for newly added friend */}
      {showReviewModal && reviewMemberId && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setShowReviewModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="safe-bottom max-h-[85dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[var(--color-ink)]">
                  ເພີ່ມເຂົ້າໃນລາຍການເກົ່າບໍ່? (
                  {memberMap.get(reviewMemberId)?.name})
                </h2>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  ກົດເລືອກລາຍການທີ່ໝູ່ຄົນນີ້ຕ້ອງຫານນຳ.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowReviewModal(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              {data.items.map((item) => {
                const checked = reviewSelectedItems.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setReviewSelectedItems((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((id) => id !== item.id)
                          : [...prev, item.id],
                      )
                    }
                    className={`btn-press flex min-h-[50px] w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left ${
                      checked
                        ? "border-[var(--color-brand)] bg-[var(--color-brand-soft)]/70"
                        : "border-[var(--color-border)] bg-[var(--color-bg)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                          checked
                            ? "border-[var(--color-brand)] bg-[var(--color-brand)] text-white"
                            : "border-[var(--color-ink-muted)]/40 bg-white"
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </span>
                      <span className="truncate text-sm font-semibold">
                        {item.name}
                      </span>
                    </div>
                    <span className="tabular-nums shrink-0 text-sm font-bold">
                      {formatKip(item.price_kip)}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={applyingReview}
              onClick={() => void handleApplyReview()}
              className="btn-press min-h-[50px] w-full rounded-2xl bg-[var(--color-brand)] text-base font-bold text-white disabled:opacity-50"
            >
              {applyingReview ? "ກຳລັງບັນທຶກ..." : "ບັນທຶກການປ່ຽນແປງ"}
            </button>
          </div>
        </div>
      )}

      {/* Receipt preview lightbox */}
      {previewReceipt && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
          onClick={() => setPreviewReceipt(null)}
        >
          <div
            className="w-full max-w-md space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white">
              <span className="text-xs opacity-80">
                {previewReceipt.uploaded_by
                  ? `ເພີ່ມໂດຍ: ${
                      memberMap.get(previewReceipt.uploaded_by)?.name ?? ""
                    }`
                  : "ຮູບໃບບິນ"}
              </span>
              <button
                type="button"
                onClick={() => setPreviewReceipt(null)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/15"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={previewReceipt.url}
              alt="Receipt full view"
              className="max-h-[70dvh] w-full rounded-2xl object-contain"
            />
            <button
              type="button"
              onClick={() => {
                if (window.confirm("ລຶບຮູບໃບບິນນີ້ບໍ່?")) {
                  void handleDeleteReceipt(previewReceipt.id);
                }
              }}
              className="btn-press inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-danger)] px-4 text-sm font-semibold text-white"
            >
              <Trash2 className="h-4 w-4" />
              <span>ລຶບ</span>
            </button>
          </div>
        </div>
      )}

      {!meId && (
        <PickMeModal
          groupId={data.group.id}
          members={data.members}
          onPicked={(id) => setMeId(id)}
        />
      )}

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          actionLabel={toast.actionLabel}
          onAction={toast.onAction}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}

export default function HangoutPage({
  params,
}: {
  params: Promise<{ token: string; hangoutId: string }>;
}) {
  const { token, hangoutId } = use(params);
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          ...
        </div>
      }
    >
      <HangoutPageInner token={token} hangoutId={hangoutId} />
    </Suspense>
  );
}
