"use client";

import { use, useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Undo2,
  WifiOff,
} from "lucide-react";
import { Header } from "@/components/ui/Header";
import { NotFoundView } from "@/components/ui/NotFoundView";
import { PickMeModal } from "@/components/ui/PickMeModal";
import { QrModal } from "@/components/ui/QrModal";
import { Toast } from "@/components/ui/Toast";
import { useAutoReload } from "@/hooks/useAutoReload";
import {
  formatDateShort,
  formatDateTime,
  formatKip,
  roundKipToThousand,
} from "@/lib/format";
import { copyTextToClipboard, getMyMemberId } from "@/lib/preferences";
import type { HangoutDetailResponse, MemberView } from "@/lib/types";

export default function SummaryPage({
  params,
}: {
  params: Promise<{ token: string; hangoutId: string }>;
}) {
  const { token, hangoutId } = use(params);

  const [data, setData] = useState<HangoutDetailResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [qrViewer, setQrViewer] = useState<MemberView | null>(null);
  const [expandedMembers, setExpandedMembers] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<{
    message: string;
    tone?: "default" | "success" | "error";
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
      const json: HangoutDetailResponse = await res.json();
      setData(json);
      setSyncError(false);
      setNotFound(false);
      const storedMe = getMyMemberId(json.group.id);
      setMeId(
        storedMe && json.members.some((m) => m.id === storedMe) ? storedMe : null,
      );
    } catch {
      setSyncError(true);
    } finally {
      setLoading(false);
    }
  }, [token, hangoutId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const { isOffline, triggerReload } = useAutoReload(loadData, {
    intervalMs: 5000,
    enabled: !notFound,
  });

  if (notFound) return <NotFoundView />;

  if (loading && !data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header
          title="ສະຫຼຸບຍອດ"
          backHref={`/g/${token}/h/${hangoutId}`}
        />
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          ກຳລັງໂຫຼດ...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header
          title="ສະຫຼຸບຍອດ"
          backHref={`/g/${token}/h/${hangoutId}`}
        />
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
  const { calculation, payments, hangout } = data;
  const isSettled = hangout.status === "settled";

  const handleMarkPaid = async (
    fromMemberId: string,
    toMemberId: string,
    amountKip: number,
    clearedKip: number,
  ) => {
    const key = `${fromMemberId}:${toMemberId}`;
    setBusyKey(key);
    try {
      const res = await fetch(
        `/api/g/${token}/hangouts/${hangoutId}/payments`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            from_member: fromMemberId,
            to_member: toMemberId,
            amount_kip: amountKip,
            cleared_kip: clearedKip,
          }),
        },
      );
      if (res.status === 409) {
        await loadData();
        setToast({ message: "ບໍ່ສາມາດໂຫຼດຂໍ້ມູນໃໝ່ໄດ້", tone: "error" });
        return;
      }
      if (!res.ok) {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
        return;
      }
      await loadData();
      setToast({ message: "ຈ່າຍແລ້ວ", tone: "success" });
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  };

  const handleUndoPayment = async (paymentId: string) => {
    setBusyKey(paymentId);
    try {
      const res = await fetch(`/api/g/${token}/payments/${paymentId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
        return;
      }
      await loadData();
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleStatus = async (nextStatus: "open" | "settled") => {
    setBusyKey("status");
    try {
      const res = await fetch(`/api/g/${token}/hangouts/${hangoutId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
        return;
      }
      await loadData();
    } catch {
      setToast({ message: "ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", tone: "error" });
    } finally {
      setBusyKey(null);
    }
  };

  const handleCopySummary = async () => {
    const lines: string[] = [];
    lines.push(
      `ສະຫຼຸບຍອດ: ${hangout.title} (${formatDateShort(
        hangout.date,
      )})`,
    );
    lines.push(`ລວມທັງໝົດ: ${formatKip(calculation.totalKip)}`);
    lines.push("");

    if (calculation.transfers.length > 0) {
      lines.push("ໃຜຕ້ອງໂອນໃຫ້ໃຜ:");
      for (const tr of calculation.transfers) {
        const from = memberMap.get(tr.fromMemberId)?.name ?? "?";
        const to = memberMap.get(tr.toMemberId)?.name ?? "?";
        lines.push(`• ${from} ໂອນໃຫ້ ${to}: ${formatKip(tr.amountKip)}`);
      }
    } else {
      lines.push("ຈ່າຍຄົບທຸກຍອດແລ້ວ!");
    }

    if (payments.length > 0) {
      lines.push("");
      lines.push("ໂອນແລ້ວ:");
      for (const p of payments) {
        const from = memberMap.get(p.from_member)?.name ?? "?";
        const to = memberMap.get(p.to_member)?.name ?? "?";
        lines.push(`✓ ${from} → ${to}: ${formatKip(p.amount_kip)}`);
      }
    }

    lines.push("");
    lines.push("ຍອດແຕ່ລະຄົນ:");
    for (const b of calculation.balances) {
      const name = memberMap.get(b.memberId)?.name ?? "?";
      lines.push(
        `• ${name}: ຈ່າຍ ${formatKip(b.paidKip)}, ຫານ ${formatKip(b.shareKip)} → ${formatKip(b.balanceKip, true)}`,
      );
    }

    const ok = await copyTextToClipboard(lines.join("\n"));
    setToast({
      message: ok ? "ຄັດລອກຂໍ້ຄວາມສະຫຼຸບແລ້ວ" : "ບໍ່ສາມາດຄັດລອກອັດຕະໂນມັດໄດ້. ກະລຸນາເລືອກແລ້ວຄັດລອກເອງ.",
      tone: ok ? "success" : "error",
    });
  };

  const toggleMemberExpand = (memberId: string) => {
    setExpandedMembers((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
  };

  return (
    <div className="flex min-h-dvh flex-col pb-24">
      <Header
        title="ສະຫຼຸບຍອດ"
        subtitle={`${hangout.title} · ${formatDateShort(hangout.date)}`}
        backHref={`/g/${token}/h/${hangoutId}`}
        backLabel="ລາຍການ"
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

        {/* Total banner */}
        <section className="flex items-center justify-between gap-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div>
            <p className="text-xs font-medium text-[var(--color-ink-muted)]">
              ລວມຄ່າໃຊ້ຈ່າຍ
            </p>
            <p className="tabular-nums text-2xl font-bold text-[var(--color-ink)]">
              {formatKip(calculation.totalKip)}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ${
              isSettled || calculation.allSettled
                ? "bg-[var(--color-positive-soft)] text-[var(--color-positive)]"
                : "bg-[var(--color-brand-soft)] text-[var(--color-brand-dark)]"
            }`}
          >
            {(isSettled || calculation.allSettled) && (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {isSettled || calculation.allSettled
              ? "ປິດບິນຄົບແລ້ວ"
              : "ກຳລັງເປີດ"}
          </span>
        </section>

        {/* Settled celebration */}
        {calculation.allSettled && payments.length > 0 && (
          <section className="rounded-2xl border border-[var(--color-positive)]/25 bg-[var(--color-positive-soft)] p-4 text-[var(--color-positive)]">
            <p className="font-bold">ຈ່າຍຄົບທຸກຍອດແລ້ວ!</p>
            <p className="mt-0.5 text-xs opacity-90">
              ທຸກລາຍການໂອນຖືກໝາຍວ່າຈ່າຍແລ້ວ. ສາມາດເປີດລາຍການຄືນໄດ້ຖ້າມີລາຍການທີ່ລືມ.
            </p>
          </section>
        )}

        {/* Who pays whom */}
        <section className="space-y-3">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">
            ໃຜຕ້ອງໂອນໃຫ້ໃຜ
          </h2>

          {calculation.transfers.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--color-border)] bg-white/80 p-5 text-center text-sm text-[var(--color-ink-muted)]">
              ບໍ່ມີຍອດຄ້າງໂອນ — ທຸກຄົນສົມດຸນກັນແລ້ວ.
            </div>
          ) : (
            <div className="space-y-3">
              {calculation.transfers.map((tr) => {
                const from = memberMap.get(tr.fromMemberId);
                const to = memberMap.get(tr.toMemberId);
                const key = `${tr.fromMemberId}:${tr.toMemberId}`;
                const isBusy = busyKey === key;

                return (
                  <div
                    key={key}
                    className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-base font-bold text-[var(--color-ink)]">
                          <span>{from?.name ?? "?"}</span>
                          <ArrowRight className="h-4 w-4 text-[var(--color-brand)]" />
                          <span>{to?.name ?? "?"}</span>
                        </div>
                        <p className="tabular-nums text-2xl font-bold text-[var(--color-brand-dark)]">
                          {formatKip(tr.amountKip)}
                        </p>
                       
                      </div>

                      {to?.qr_url ? (
                        <button
                          type="button"
                          onClick={() => setQrViewer(to)}
                          className="btn-press flex h-20 w-20 shrink-0 flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--color-border)] bg-white p-1"
                        >
                          <img
                            src={to.qr_url}
                            alt={`${to.name} QR`}
                            className="h-full w-full object-contain"
                          />
                        </button>
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg)] px-1 text-center text-[10px] text-[var(--color-ink-muted)]">
                          <QrCode className="mb-1 h-5 w-5 opacity-45" />
                          <span className="leading-tight">
                            ຍັງບໍ່ໄດ້ອັບໂຫຼດ QR
                          </span>
                        </div>
                      )}
                    </div>

                    {to?.qr_url && (
                      <div className="space-y-1.5 rounded-2xl bg-[#FFF7ED] p-2.5 text-xs text-[#9A3412]">
                        <div className="flex items-start gap-2">
                          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <div>
                            <p>ກວດຊື່ຜູ້ຮັບໃນແອັບທະນາຄານຂອງທ່ານກ່ອນກົດຢືນຢັນການໂອນ.</p>
                            {to.qr_updated_at && (
                              <p className="mt-0.5 opacity-80">
                                ອັບເດດ:{" "}
                                {formatDateTime(to.qr_updated_at)}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex gap-2">
                      {to?.qr_url && (
                        <button
                          type="button"
                          onClick={() => setQrViewer(to)}
                          className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-sm font-semibold text-[var(--color-ink)]"
                        >
                          <QrCode className="h-4 w-4 text-[var(--color-brand)]" />
                          <span>ເບິ່ງ QR</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleMarkPaid(
                            tr.fromMemberId,
                            tr.toMemberId,
                            tr.amountKip,
                            tr.clearedKip,
                          )
                        }
                        className="btn-press inline-flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-2xl bg-[var(--color-brand)] px-4 text-sm font-bold text-white hover:bg-[var(--color-brand-dark)] disabled:opacity-60"
                      >
                        <Check className="h-4 w-4" />
                        <span>
                          {isBusy
                            ? "ກຳລັງບັນທຶກ..."
                            : "ໝາຍວ່າຈ່າຍແລ້ວ"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}

            
            </div>
          )}
        </section>

        {/* Paid transfers */}
        {payments.length > 0 && (
          <section className="space-y-2.5 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              ລາຍການທີ່ໂອນແລ້ວ
            </h2>
            <div className="divide-y divide-[var(--color-border)]">
              {payments.map((p) => {
                const from = memberMap.get(p.from_member)?.name ?? "?";
                const to = memberMap.get(p.to_member)?.name ?? "?";
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[var(--color-ink)]">
                        <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-positive-soft)] text-[var(--color-positive)]">
                          <Check className="h-3 w-3" />
                        </span>
                        <span>{from}</span>
                        <ArrowRight className="h-3 w-3 text-[var(--color-ink-muted)]" />
                        <span>{to}</span>
                      </div>
                      <p className="tabular-nums mt-0.5 text-xs text-[var(--color-ink-muted)]">
                        {formatKip(p.amount_kip)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === p.id}
                      onClick={() => void handleUndoPayment(p.id)}
                      className="btn-press inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-xs font-semibold text-[var(--color-ink)] disabled:opacity-50"
                    >
                      <Undo2 className="h-3.5 w-3.5" />
                      <span>ກູ້ຄືນ</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Balances table */}
        <section className="space-y-2.5 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">
            ຍອດສະຫຼຸບແຕ່ລະຄົນ
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)] text-left text-[11px] font-semibold text-[var(--color-ink-muted)]">
                  <th className="pb-2 pr-2">ຊື່</th>
                  <th className="pb-2 px-1 text-right">ຊຶ້ເຄື່ອງ</th>
                  <th className="pb-2 pl-2 text-right">ຈຳນວນທີ່ຕ້ອງຈ່າຍ ແລະ ຈຳນວນໄດ້ຮັບເງິນຄືນ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)]/70">
                {calculation.balances.map((b) => {
                  const name = memberMap.get(b.memberId)?.name ?? "?";
                  const roundedBalance = roundKipToThousand(b.balanceKip);
                  const isPos = roundedBalance > 0;
                  const isNeg = roundedBalance < 0;
                  const paidViaTransfer = b.clearedSentKip > 0;
                  const receivedViaTransfer = b.clearedReceivedKip > 0;
                  const hasTransfer = paidViaTransfer || receivedViaTransfer;

                  const statusLabel = isNeg
                    ? "ຕ້ອງຈ່າຍ"
                    : isPos
                      ? "ໄດ້ຮັບຄືນ"
                      : paidViaTransfer
                        ? "ຈ່າຍຄົບແລ້ວ"
                        : receivedViaTransfer
                          ? "ຮັບຄົບແລ້ວ"
                          : "ບໍ່ຕ້ອງຈ່າຍ";
                  const statusClass = isNeg
                    ? "bg-[var(--color-negative-soft)] text-[var(--color-negative)]"
                    : isPos || hasTransfer
                      ? "bg-[var(--color-positive-soft)] text-[var(--color-positive)]"
                      : "bg-[var(--color-surface-muted)] text-[var(--color-ink-muted)]";

                  return (
                    <tr key={b.memberId}>
                      <td className="py-2.5 pr-2">
                        <div className="font-semibold text-[var(--color-ink)]">
                          {name}
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusClass}`}
                        >
                          {!isNeg && <Check className="h-2.5 w-2.5" />}
                          <span>{statusLabel}</span>
                        </span>
                      </td>
                      <td className="tabular-nums py-2.5 px-1 text-right text-xs text-[var(--color-ink-muted)]">
                        {formatKip(b.paidKip)}
                      </td>
                      <td className="tabular-nums py-2.5 pl-2 text-right">
                        <div
                          className={`font-bold ${
                            isPos
                              ? "text-[var(--color-positive)]"
                              : isNeg
                                ? "text-[var(--color-negative)]"
                                : "text-[var(--color-ink-muted)]"
                          }`}
                        >
                          {isNeg
                            ? formatKip(Math.abs(b.balanceKip))
                            : isPos
                              ? formatKip(b.balanceKip, true)
                              : "0 ₭"}
                        </div>
                        {isPos && (
                          <div className="text-[10px] font-medium text-[var(--color-ink-muted)]">
                            ບໍ່ຕ້ອງຈ່າຍ
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Item breakdown per person */}
        <section className="space-y-2.5 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">
            ລາຍລະອຽດລາຍການຕໍ່ຄົນ
          </h2>
          <div className="divide-y divide-[var(--color-border)]">
            {calculation.balances.map((b) => {
              const name = memberMap.get(b.memberId)?.name ?? "?";
              const open = Boolean(expandedMembers[b.memberId]);
              return (
                <div key={b.memberId} className="py-2 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => toggleMemberExpand(b.memberId)}
                    className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left"
                  >
                    <span className="font-semibold text-[var(--color-ink)]">
                      {name}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="tabular-nums text-sm font-semibold text-[var(--color-brand-dark)]">
                        {formatKip(b.shareKip)}
                      </span>
                      {open ? (
                        <ChevronUp className="h-4 w-4 text-[var(--color-ink-muted)]" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-[var(--color-ink-muted)]" />
                      )}
                    </div>
                  </button>
                  {open && (
                    <div className="mt-1 space-y-1.5 rounded-2xl bg-[var(--color-bg)] p-3 text-xs">
                      {b.items.length === 0 ? (
                        <p className="text-[var(--color-ink-muted)]">
                          ບໍ່ມີລາຍການທີ່ຫານ.
                        </p>
                      ) : (
                        b.items.map((it) => (
                          <div
                            key={it.itemId}
                            className="flex items-baseline justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[var(--color-ink)]">
                                {it.itemName}
                              </span>
                              <span className="ml-1.5 text-[var(--color-ink-muted)]">
                                (1/{it.sharerCount} ຈາກ{" "}
                                {formatKip(it.priceKip)})
                              </span>
                            </div>
                            <span className="tabular-nums shrink-0 font-bold text-[var(--color-ink)]">
                              {formatKip(it.shareKip)}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Reopen / close button */}
        <div className="flex justify-center pt-1">
          {isSettled ? (
            <button
              type="button"
              disabled={busyKey === "status"}
              onClick={() => void handleToggleStatus("open")}
              className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--color-border)] bg-white px-5 text-sm font-semibold text-[var(--color-ink)] disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              <span>ເປີດລາຍການຄືນ</span>
            </button>
          ) : (
            calculation.allSettled &&
            data.items.length > 0 && (
              <button
                type="button"
                disabled={busyKey === "status"}
                onClick={() => void handleToggleStatus("settled")}
                className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[var(--color-positive)] px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>ໝາຍວ່າປິດບິນແລ້ວ</span>
              </button>
            )
          )}
        </div>
      </main>

      {/* Sticky bottom copy button */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg border-t border-[var(--color-border)] bg-[var(--color-bg)]/95 px-4 pt-3 backdrop-blur-md">
        <button
          type="button"
          onClick={() => void handleCopySummary()}
          className="btn-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-ink)] px-6 text-sm font-bold text-white shadow-sm hover:opacity-95"
        >
          <Copy className="h-4 w-4" />
          <span>ຄັດລອກສະຫຼຸບໃສ່ແຊັດ</span>
        </button>
      </div>

      {qrViewer && qrViewer.qr_url && (
        <QrModal
          memberName={qrViewer.name}
          qrUrl={qrViewer.qr_url}
          qrUpdatedAt={qrViewer.qr_updated_at}
          onClose={() => setQrViewer(null)}
        />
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
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
