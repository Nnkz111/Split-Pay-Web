"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, RefreshCw, Trash2 } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { Header } from "@/components/ui/Header";
import { NotFoundView } from "@/components/ui/NotFoundView";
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
  const { t } = useLanguage();
  const isEditing = Boolean(itemId);

  const [detail, setDetail] = useState<HangoutDetailResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [meId, setMeId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [priceText, setPriceText] = useState("");
  const [paidBy, setPaidBy] = useState<string>("");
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
      setMeId(storedMe);

      const attendeeSet = new Set(json.attendeeIds);
      const attendees = json.members.filter((m) => attendeeSet.has(m.id));
      const defaultPayer =
        (storedMe && attendees.some((m) => m.id === storedMe)
          ? storedMe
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
        setPaidBy(item.paid_by);
        setSharerIds(item.sharer_ids);
      } else {
        setPaidBy(defaultPayer);
        setSharerIds(attendees.map((m) => m.id));
      }
    } catch {
      setError(t.app.genericError);
    } finally {
      setLoading(false);
    }
  }, [token, hangoutId, itemId, t.app.genericError]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (notFound) return <NotFoundView />;

  if (loading || !detail) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header
          title={isEditing ? t.itemForm.editTitle : t.itemForm.addTitle}
          backHref={`/g/${token}/h/${hangoutId}`}
        />
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          {t.app.loading}
        </div>
      </div>
    );
  }

  const attendeeSet = new Set(detail.attendeeIds);
  const candidateMembers = detail.members.filter(
    (m) =>
      attendeeSet.has(m.id) ||
      m.id === paidBy ||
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
      setError(t.itemForm.validationName);
      return;
    }
    if (!parsedPrice || parsedPrice <= 0) {
      setError(t.itemForm.validationPrice);
      return;
    }
    if (!paidBy) {
      setError(t.itemForm.validationPayer);
      return;
    }
    if (sharerIds.length === 0) {
      setError(t.itemForm.validationSharers);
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
          paid_by: paidBy,
          sharer_ids: sharerIds,
          actor_member_id: meId,
        }),
      });

      if (!res.ok) {
        setError(t.itemForm.unsavedRetry);
        setSaveFailed(true);
        return;
      }

      if (addAnother && !isEditing) {
        setName("");
        setPriceText("");
        setSharerIds(attendeeIds);
        setToast({ message: t.itemForm.savedToast, tone: "success" });
        return;
      }

      router.push(`/g/${token}/h/${hangoutId}`);
      router.refresh();
    } catch {
      setError(t.itemForm.unsavedRetry);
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
        setError(t.app.genericError);
        return;
      }
      router.push(`/g/${token}/h/${hangoutId}?deletedItemId=${itemId}`);
      router.refresh();
    } catch {
      setError(t.app.genericError);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <Header
        title={isEditing ? t.itemForm.editTitle : t.itemForm.addTitle}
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
              {t.itemForm.nameLabel}
            </label>
            <input
              id="item-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.itemForm.namePlaceholder}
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
              {t.itemForm.priceLabel}
            </label>
            <div className="relative">
              <input
                id="item-price"
                type="text"
                inputMode="numeric"
                pattern="[0-9,]*"
                value={priceText}
                onChange={(e) => handlePriceChange(e.target.value)}
                placeholder={t.itemForm.pricePlaceholder}
                className="tabular-nums min-h-[56px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 pr-12 text-2xl font-bold outline-none focus:border-[var(--color-brand)] focus:bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xl font-bold text-[var(--color-ink-muted)]">
                ₭
              </span>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {t.itemForm.priceHint}
            </p>
          </div>

          {/* Paid by */}
          <div className="space-y-2">
            <label className="block text-sm font-semibold text-[var(--color-ink)]">
              {t.itemForm.paidByLabel}
            </label>
            <div className="flex flex-wrap gap-2">
              {candidateMembers.map((m) => {
                const selected = paidBy === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaidBy(m.id)}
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
          </div>

          {/* Shared by */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-semibold text-[var(--color-ink)]">
                {t.itemForm.sharedByLabel}
              </label>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setSharerIds(attendeeIds)}
                  className="text-xs font-semibold text-[var(--color-brand)]"
                >
                  {t.itemForm.selectAll}
                </button>
                <button
                  type="button"
                  onClick={() => setSharerIds([])}
                  className="text-xs font-semibold text-[var(--color-ink-muted)]"
                >
                  {t.itemForm.selectNone}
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
                    {t.itemForm.soloItemNote} ({formatKip(perPersonPreview)})
                  </span>
                ) : (
                  <span className="tabular-nums">
                    {t.itemForm.eachPreview}: ~{formatKip(perPersonPreview)} (×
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
                  <span>{t.app.retry}</span>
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
              {saving ? t.app.saving : t.itemForm.saveBtn}
            </button>

            {!isEditing && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void submitForm(true)}
                className="btn-press min-h-[48px] w-full rounded-2xl border border-[var(--color-brand)] bg-white px-6 text-sm font-bold text-[var(--color-brand-dark)] hover:bg-[var(--color-brand-soft)]/50 disabled:opacity-60"
              >
                {t.itemForm.saveAndAddBtn}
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
                <span>{t.itemForm.deleteBtn}</span>
              </button>
            )}
          </div>
        </form>
      </main>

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
