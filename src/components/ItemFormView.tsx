"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, RefreshCw, Trash2 } from "lucide-react";
import { Header } from "@/components/ui/Header";
import { NotFoundView } from "@/components/ui/NotFoundView";
import { PickMeModal } from "@/components/ui/PickMeModal";
import { Toast } from "@/components/ui/Toast";
import { formatKip, formatKipPlain, parseKipInput } from "@/lib/format";
import { getMyMemberId } from "@/lib/preferences";
import type { HangoutDetailResponse } from "@/lib/types";

interface ItemFormViewProps {
  token: string;
  hangoutId: string;
  itemId?: string;
}

export function ItemFormView({ token, hangoutId, itemId }: ItemFormViewProps) {
  const router = useRouter();
  const isEditing = Boolean(itemId);

  const [detail, setDetail] = useState<HangoutDetailResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [meId, setMeId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [priceText, setPriceText] = useState("");
  const [payerIds, setPayerIds] = useState<string[]>([]);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [sharerIds, setSharerIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [lastAddAnother, setLastAddAnother] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone?: "default" | "success" | "error";
  } | null>(null);

  const loadDetail = useCallback(async () => {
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
        setLoading(false);
        return;
      }
      const json: HangoutDetailResponse = await res.json();
      setDetail(json);
      const storedMe = getMyMemberId(json.group.id);
      const validMe =
        storedMe && json.members.some((m) => m.id === storedMe) ? storedMe : null;
      setMeId(validMe);

      const attendeeSet = new Set(json.attendeeIds);
      const attendees = json.members.filter((m) => attendeeSet.has(m.id));
      const defaultPayer =
        (validMe && attendees.some((m) => m.id === validMe)
          ? validMe
          : attendees[0]?.id ?? json.members[0]?.id) ?? "";

      if (itemId) {
        const item = json.items.find((i) => i.id === itemId);
        if (!item) {
          setNotFound(true);
          setLoading(false);
          return;
        }
        setName(item.name);
        setPriceText(formatKipPlain(item.price_kip));
        const existingPayers =
          item.payers && item.payers.length > 0
            ? item.payers
            : [{ member_id: item.paid_by, amount_kip: item.price_kip }];
        setPayerIds(existingPayers.map((p) => p.member_id));
        const nextAmounts: Record<string, string> = {};
        if (existingPayers.length > 1) {
          for (const p of existingPayers) {
            nextAmounts[p.member_id] = formatKipPlain(p.amount_kip);
          }
        }
        setPayerAmounts(nextAmounts);
        setSharerIds(item.sharer_ids);
      } else {
        setPayerIds(defaultPayer ? [defaultPayer] : []);
        setPayerAmounts({});
        setSharerIds(attendees.map((m) => m.id));
      }
    } catch {
      setError("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.");
    } finally {
      setLoading(false);
    }
  }, [token, hangoutId, itemId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (notFound) return <NotFoundView />;

  if (loading || !detail) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header
          title={isEditing ? "ແກ້ໄຂລາຍການ" : "ເພີ່ມລາຍການ"}
          backHref={`/g/${token}/h/${hangoutId}`}
        />
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          ກຳລັງໂຫຼດ...
        </div>
      </div>
    );
  }

  const attendeeSet = new Set(detail.attendeeIds);
  const candidateMembers = detail.members.filter(
    (m) =>
      attendeeSet.has(m.id) ||
      payerIds.includes(m.id) ||
      sharerIds.includes(m.id),
  );
  const attendeeIds = detail.members
    .filter((m) => attendeeSet.has(m.id))
    .map((m) => m.id);

  const parsedPrice = parseKipInput(priceText);
  const perPersonPreview =
    parsedPrice && sharerIds.length > 0
      ? Math.floor(parsedPrice / sharerIds.length)
      : null;

  const handlePriceChange = (val: string) => {
    const digits = val.replace(/[^\d]/g, "");
    if (!digits) {
      setPriceText("");
      return;
    }
    const num = Number(digits);
    if (!Number.isSafeInteger(num)) return;
    setPriceText(formatKipPlain(num));
  };

  const togglePayer = (id: string) => {
    setPayerIds((prev) => {
      if (prev.includes(id)) {
        setPayerAmounts((curr) => {
          const next = { ...curr };
          delete next[id];
          return next;
        });
        return prev.filter((x) => x !== id);
      }
      return [...prev, id];
    });
  };

  const handlePayerAmountChange = (memberId: string, val: string) => {
    const digits = val.replace(/[^\d]/g, "");
    if (!digits) {
      setPayerAmounts((prev) => ({ ...prev, [memberId]: "" }));
      return;
    }
    const num = Number(digits);
    if (!Number.isSafeInteger(num)) return;
    setPayerAmounts((prev) => ({ ...prev, [memberId]: formatKipPlain(num) }));
  };

  const isMultiPayer = payerIds.length > 1;
  const payerSum = isMultiPayer
    ? payerIds.reduce((acc, id) => acc + (parseKipInput(payerAmounts[id] ?? "") ?? 0), 0)
    : 0;
  const payerRemaining =
    isMultiPayer && parsedPrice ? parsedPrice - payerSum : null;

  const toggleSharer = (id: string) => {
    setSharerIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const submitForm = async (addAnother: boolean) => {
    setError(null);
    setSaveFailed(false);
    setLastAddAnother(addAnother);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("ກະລຸນາປ້ອນຊື່ລາຍການ.");
      return;
    }
    if (!parsedPrice || parsedPrice <= 0) {
      setError("ກະລຸນາປ້ອນລາຄາເປັນກີບຫຼາຍກວ່າ 0.");
      return;
    }
    if (payerIds.length === 0) {
      setError("ກະລຸນາເລືອກຜູ້ຈ່າຍ.");
      return;
    }

    let payersPayload: Array<{ member_id: string; amount_kip: number }>;
    if (payerIds.length === 1) {
      payersPayload = [{ member_id: payerIds[0], amount_kip: parsedPrice }];
    } else {
      payersPayload = [];
      let sum = 0;
      for (const id of payerIds) {
        const amt = parseKipInput(payerAmounts[id] ?? "");
        if (!amt || amt <= 0) {
          const memberName = detail.members.find((m) => m.id === id)?.name ?? "?";
          setError(`ກະລຸນາປ້ອນຈຳນວນເງິນທີ່ ${memberName} ຈ່າຍ.`);
          return;
        }
        payersPayload.push({ member_id: id, amount_kip: amt });
        sum += amt;
      }
      if (sum !== parsedPrice) {
        setError(
          `ຍອດທີ່ແຕ່ລະຄົນຈ່າຍລວມກັນ (${formatKipPlain(sum)} ₭) ຕ້ອງເທົ່າກັບລາຄາລາຍການ (${formatKipPlain(parsedPrice)} ₭).`,
        );
        return;
      }
    }

    if (sharerIds.length === 0) {
      setError("ກະລຸນາເລືອກຜູ້ຫານຢ່າງໜ້ອຍ 1 ຄົນ.");
      return;
    }

    setSaving(true);
    try {
      const url = isEditing
        ? `/api/g/${token}/items/${itemId}`
        : `/api/g/${token}/hangouts/${hangoutId}/items`;
      const method = isEditing ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          price_kip: parsedPrice,
          paid_by: payersPayload[0].member_id,
          payers: payersPayload,
          sharer_ids: sharerIds,
          actor_member_id: meId,
        }),
      });

      if (!res.ok) {
        setError("ບັນທຶກບໍ່ສຳເລັດ. ຂໍ້ມູນທີ່ພິມໄວ້ຍັງຢູ່ຄືເກົ່າ.");
        setSaveFailed(true);
        return;
      }

      if (addAnother && !isEditing) {
        setName("");
        setPriceText("");
        setPayerAmounts({});
        if (payerIds.length > 1) {
          setPayerIds([payerIds[0]]);
        }
        setSharerIds(attendeeIds);
        setToast({ message: "ບັນທຶກລາຍການແລ້ວ", tone: "success" });
        return;
      }

      router.push(`/g/${token}/h/${hangoutId}`);
      router.refresh();
    } catch {
      setError("ບັນທຶກບໍ່ສຳເລັດ. ຂໍ້ມູນທີ່ພິມໄວ້ຍັງຢູ່ຄືເກົ່າ.");
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!itemId) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/g/${token}/items/${itemId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.");
        return;
      }
      router.push(`/g/${token}/h/${hangoutId}?deletedItemId=${itemId}`);
      router.refresh();
    } catch {
      setError("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <Header
        title={isEditing ? "ແກ້ໄຂລາຍການ" : "ເພີ່ມລາຍການ"}
        subtitle={detail.hangout.title}
        backHref={`/g/${token}/h/${hangoutId}`}
      />

      <main className="safe-bottom flex-1 px-4 py-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitForm(false);
          }}
          className="space-y-5 rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs"
        >
          {/* Item name */}
          <div className="space-y-1.5">
            <label
              htmlFor="item-name"
              className="block text-sm font-semibold text-[var(--color-ink)]"
            >
              ຊື່ລາຍການ
            </label>
            <input
              id="item-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="ເຊັ່ນ: ພິຊຊ່າ, ເປັບຊີ, ນ້ຳກ້ອນ"
              maxLength={120}
              autoFocus={!isEditing}
              className="min-h-[50px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 text-base outline-none focus:border-[var(--color-brand)] focus:bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20"
            />
          </div>

          {/* Price */}
          <div className="space-y-1.5">
            <label
              htmlFor="item-price"
              className="block text-sm font-semibold text-[var(--color-ink)]"
            >
              ລາຄາ (ກີບ)
            </label>
            <div className="relative">
              <input
                id="item-price"
                type="text"
                inputMode="numeric"
                pattern="[0-9,]*"
                value={priceText}
                onChange={(e) => handlePriceChange(e.target.value)}
                placeholder="0"
                className="tabular-nums min-h-[56px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 pr-12 text-2xl font-bold outline-none focus:border-[var(--color-brand)] focus:bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xl font-bold text-[var(--color-ink-muted)]">
                ₭
              </span>
            </div>
            
          </div>

          {/* Paid by */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-[var(--color-ink)]">
              ຈ່າຍໂດຍ
            </label>
            <div className="flex flex-wrap gap-2">
              {candidateMembers.map((m) => {
                const selected = payerIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => togglePayer(m.id)}
                    className={`btn-press inline-flex min-h-[46px] items-center gap-1.5 rounded-2xl px-4 text-sm font-semibold ring-1 ${
                      selected
                        ? "bg-[var(--color-ink)] text-white ring-[var(--color-ink)]"
                        : "bg-[var(--color-bg)] text-[var(--color-ink)] ring-[var(--color-border)]"
                    }`}
                  >
                    {selected && <Check className="h-4 w-4" />}
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>

            {isMultiPayer && (
              <div className="mt-2 space-y-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
                {payerIds.map((id) => {
                  const m = detail.members.find((x) => x.id === id);
                  return (
                    <div key={id} className="flex items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--color-ink)]">
                        {m?.name ?? "?"}
                      </span>
                      <div className="relative w-36 shrink-0">
                        <input
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9,]*"
                          value={payerAmounts[id] ?? ""}
                          onChange={(e) => handlePayerAmountChange(id, e.target.value)}
                          placeholder="0"
                          aria-label={`ຈຳນວນເງິນທີ່ ${m?.name ?? ""} ຈ່າຍ`}
                          className="tabular-nums min-h-[42px] w-full rounded-xl border border-[var(--color-border)] bg-white px-3 pr-7 text-right text-sm font-bold outline-none focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand)]/20"
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[var(--color-ink-muted)]">
                          ₭
                        </span>
                      </div>
                    </div>
                  );
                })}

                {payerRemaining !== null && (
                  <div
                    className={`flex items-center justify-between border-t border-[var(--color-border)] pt-2 text-xs font-semibold tabular-nums ${
                      payerRemaining === 0
                        ? "text-[var(--color-positive)]"
                        : payerRemaining > 0
                          ? "text-[var(--color-negative)]"
                          : "text-[var(--color-danger)]"
                    }`}
                  >
                    <span>
                      ລວມ: {formatKipPlain(payerSum)} / {formatKipPlain(parsedPrice ?? 0)} ₭
                    </span>
                    <span>
                      {payerRemaining === 0
                        ? "ຄົບແລ້ວ"
                        : payerRemaining > 0
                          ? `ຍັງຂາດ ${formatKipPlain(payerRemaining)} ₭`
                          : `ເກີນ ${formatKipPlain(Math.abs(payerRemaining))} ₭`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Shared by */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-[var(--color-ink)]">
                ຫານໂດຍ
              </label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setSharerIds(attendeeIds)}
                  className="text-xs font-semibold text-[var(--color-brand)]"
                >
                  ທັງໝົດ
                </button>
                <button
                  type="button"
                  onClick={() => setSharerIds([])}
                  className="text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  ບໍ່ເລືອກ
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {candidateMembers.map((m) => {
                const selected = sharerIds.includes(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleSharer(m.id)}
                    className={`btn-press inline-flex min-h-[46px] items-center gap-1.5 rounded-2xl px-4 text-sm font-semibold ring-1 ${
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

            {perPersonPreview !== null && (
              <div className="rounded-xl bg-[var(--color-brand-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--color-brand-dark)]">
                {sharerIds.length === 1 ? (
                  <span>
                    ລາຍການນີ້ຫານຄົນດຽວ. ({formatKip(perPersonPreview)})
                  </span>
                ) : (
                  <span className="tabular-nums">
                    ຕົກຄົນລະ: ~{formatKip(perPersonPreview)} (×
                    {sharerIds.length})
                  </span>
                )}
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[var(--color-danger-soft)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
            >
              <span>{error}</span>
              {saveFailed && (
                <button
                  type="button"
                  onClick={() => void submitForm(lastAddAnother)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-white px-3 text-xs font-bold text-[var(--color-danger)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>ລອງໃໝ່</span>
                </button>
              )}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="submit"
              disabled={saving || deleting}
              className="btn-press min-h-[52px] w-full rounded-2xl bg-[var(--color-brand)] px-6 text-base font-bold text-white shadow-sm hover:bg-[var(--color-brand-dark)] disabled:opacity-60"
            >
              {saving ? "ກຳລັງບັນທຶກ..." : "ບັນທຶກ"}
            </button>

            {!isEditing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitForm(true)}
                className="btn-press min-h-[48px] w-full rounded-2xl border border-[var(--color-brand)] bg-white px-6 text-sm font-bold text-[var(--color-brand-dark)] hover:bg-[var(--color-brand-soft)]/50 disabled:opacity-60"
              >
                ບັນທຶກ ແລະ ເພີ່ມຕໍ່
              </button>
            )}

            {isEditing && (
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => void handleDelete()}
                className="btn-press inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--color-danger)]/30 bg-[var(--color-danger-soft)] px-6 text-sm font-bold text-[var(--color-danger)] disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                <span>ລຶບລາຍການ</span>
              </button>
            )}
          </div>
        </form>
      </main>

      {!meId && (
        <PickMeModal
          groupId={detail.group.id}
          members={detail.members}
          onPicked={(id) => {
            setMeId(id);
            if (!isEditing && payerIds.length === 0) {
              setPayerIds([id]);
            }
          }}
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
