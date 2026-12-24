"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  Copy,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { Header } from "@/components/ui/Header";
import { Toast } from "@/components/ui/Toast";
import {
  copyTextToClipboard,
  getRecentGroups,
  saveRecentGroup,
  type RecentGroupItem,
} from "@/lib/preferences";

export default function CreateGroupPage() {
  const { t } = useLanguage();
  const [groupName, setGroupName] = useState("");
  const [members, setMembers] = useState<string[]>(["", "", ""]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<{
    token: string;
    name: string;
    url: string;
    localMode: boolean;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [recentGroups, setRecentGroups] = useState<RecentGroupItem[]>([]);
  const [toast, setToast] = useState<{
    message: string;
    tone?: "default" | "success" | "error";
  } | null>(null);

  useEffect(() => {
    setRecentGroups(getRecentGroups());
  }, []);

  const updateMember = (idx: number, val: string) => {
    setMembers((prev) => prev.map((m, i) => (i === idx ? val : m)));
  };

  const addMemberRow = () => {
    setMembers((prev) => [...prev, ""]);
  };

  const removeMemberRow = (idx: number) => {
    setMembers((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = groupName.trim();
    const cleanedMembers = members.map((m) => m.trim()).filter(Boolean);

    if (!trimmedName) {
      setError(t.createGroup.validationGroupName);
      return;
    }
    if (cleanedMembers.length === 0) {
      setError(t.createGroup.validationMembers);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmedName, members: cleanedMembers }),
      });

      if (!res.ok) {
        setError(t.app.genericError);
        return;
      }

      const data = await res.json();
      const shareUrl = `${window.location.origin}/g/${data.group.token}`;
      saveRecentGroup(data.group.token, data.group.name);
      setRecentGroups(getRecentGroups());
      setCreatedLink({
        token: data.group.token,
        name: data.group.name,
        url: shareUrl,
        localMode: Boolean(data.localMode),
      });
    } catch {
      setError(t.app.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyLink = async () => {
    if (!createdLink) return;
    const ok = await copyTextToClipboard(createdLink.url);
    if (ok) {
      setCopied(true);
      setToast({ message: t.app.copied, tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      setToast({ message: t.app.copyFailed, tone: "error" });
    }
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <Header title={t.app.name} subtitle={t.app.tagline} />

      <main className="safe-bottom flex-1 space-y-5 px-4 py-5">
        {createdLink ? (
          <section className="space-y-4 rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[var(--color-ink)]">
                {t.createGroup.successTitle}
              </h2>
              <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                {t.createGroup.successSubtitle}
              </p>
            </div>

            <div className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-3">
              <p className="mb-1 text-xs font-semibold text-[var(--color-ink-muted)]">
                {t.createGroup.shareLinkLabel}
              </p>
              <p className="break-all font-mono text-xs text-[var(--color-ink)]">
                {createdLink.url}
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleCopyLink}
                className="btn-press inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-brand)] px-5 text-base font-semibold text-white hover:bg-[var(--color-brand-dark)]"
              >
                {copied ? (
                  <Check className="h-5 w-5" />
                ) : (
                  <Copy className="h-5 w-5" />
                )}
                <span>{copied ? t.app.copied : t.createGroup.copyLinkBtn}</span>
              </button>

              <Link
                href={`/g/${createdLink.token}`}
                className="btn-press inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border border-[var(--color-border)] bg-white px-5 text-base font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                <span>{t.createGroup.openGroupBtn}</span>
                <ArrowRight className="h-5 w-5" />
              </Link>
            </div>

            {createdLink.localMode && (
              <p className="rounded-xl bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412]">
                {t.app.devStoreNotice}
              </p>
            )}
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="space-y-5 rounded-3xl border border-[var(--color-border)] bg-white p-5 shadow-xs"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
                <ReceiptText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold leading-snug text-[var(--color-ink)]">
                  {t.createGroup.title}
                </h2>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  {t.createGroup.subtitle}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="group-name"
                className="block text-sm font-semibold text-[var(--color-ink)]"
              >
                {t.createGroup.groupNameLabel}
              </label>
              <input
                id="group-name"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={t.createGroup.groupNamePlaceholder}
                maxLength={80}
                className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 text-base text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-muted)]/60 focus:border-[var(--color-brand)] focus:bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-[var(--color-ink)]">
                {t.createGroup.membersLabel}
              </label>
              <div className="space-y-2">
                {members.map((name, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => updateMember(idx, e.target.value)}
                      placeholder={`${t.createGroup.memberPlaceholder} ${idx + 1}`}
                      maxLength={60}
                      className="min-h-[46px] flex-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 text-base text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-muted)]/60 focus:border-[var(--color-brand)] focus:bg-white focus:ring-2 focus:ring-[var(--color-brand)]/20"
                    />
                    {members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeMemberRow(idx)}
                        aria-label={t.createGroup.removeMember}
                        className="btn-press inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border border-[var(--color-border)] bg-white text-[var(--color-ink-muted)] hover:border-[var(--color-danger)]/40 hover:bg-[var(--color-danger-soft)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addMemberRow}
                className="btn-press inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-[var(--color-border)] bg-white px-4 text-sm font-semibold text-[var(--color-ink-muted)] hover:border-[var(--color-brand)]/50 hover:text-[var(--color-brand)]"
              >
                <Plus className="h-4 w-4" />
                <span>{t.createGroup.addMemberBtn}</span>
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-2xl bg-[var(--color-danger-soft)] px-4 py-3 text-sm font-medium text-[var(--color-danger)]"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="btn-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-brand)] px-6 text-base font-bold text-white shadow-sm hover:bg-[var(--color-brand-dark)] disabled:opacity-60"
            >
              <span>
                {submitting
                  ? t.createGroup.creatingBtn
                  : t.createGroup.createBtn}
              </span>
              {!submitting && <ArrowRight className="h-5 w-5" />}
            </button>
          </form>
        )}

        {recentGroups.length > 0 && (
          <section className="space-y-2.5 rounded-3xl border border-[var(--color-border)] bg-white p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--color-ink)]">
              <Users className="h-4 w-4 text-[var(--color-brand)]" />
              <span>{t.createGroup.recentGroupsTitle}</span>
            </h3>
            <div className="divide-y divide-[var(--color-border)]">
              {recentGroups.map((g) => (
                <Link
                  key={g.token}
                  href={`/g/${g.token}`}
                  className="btn-press flex min-h-[48px] items-center justify-between gap-3 py-2.5 hover:opacity-80"
                >
                  <span className="truncate text-sm font-semibold text-[var(--color-ink)]">
                    {g.name}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--color-brand)]">
                    {t.createGroup.openRecent}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2.5 rounded-3xl border border-[var(--color-border)] bg-[var(--color-surface-muted)]/60 p-4">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">
            {t.createGroup.howItWorksTitle}
          </h3>
          <ol className="space-y-2 text-xs leading-relaxed text-[var(--color-ink-muted)]">
            <li className="flex gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-[var(--color-brand)]">
                1
              </span>
              <span>{t.createGroup.step1}</span>
            </li>
            <li className="flex gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-[var(--color-brand)]">
                2
              </span>
              <span>{t.createGroup.step2}</span>
            </li>
            <li className="flex gap-2.5">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-bold text-[var(--color-brand)]">
                3
              </span>
              <span>{t.createGroup.step3}</span>
            </li>
          </ol>
        </section>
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
