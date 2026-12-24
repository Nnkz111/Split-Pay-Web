"use client";

import { use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  UserCheck,
  UserPlus,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { QrUploadControl } from "@/components/QrUploadControl";
import { Header } from "@/components/ui/Header";
import { NotFoundView } from "@/components/ui/NotFoundView";
import { QrModal } from "@/components/ui/QrModal";
import { Toast } from "@/components/ui/Toast";
import { useAutoReload } from "@/hooks/useAutoReload";
import {
  formatDateShort,
  formatKip,
  roundKipToThousand,
  todayIsoDate,
} from "@/lib/format";
import {
  copyTextToClipboard,
  getMyMemberId,
  saveMyMemberId,
  saveRecentGroup,
} from "@/lib/preferences";
import type { GroupDashboardResponse, MemberView } from "@/lib/types";

interface GroupApiResponse extends GroupDashboardResponse {
  localMode?: boolean;
}

export default function GroupHomePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const router = useRouter();

  const [data, setData] = useState<GroupApiResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [meId, setMeId] = useState<string | null>(null);
  const [showPickMe, setShowPickMe] = useState(false);
  const [showNewHangout, setShowNewHangout] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const [qrViewer, setQrViewer] = useState<MemberView | null>(null);

  // Add/rename member states
  const [newMemberName, setNewMemberName] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editingMemberName, setEditingMemberName] = useState("");

  // New hangout form states
  const [hangoutTitle, setHangoutTitle] = useState("");
  const [hangoutDate, setHangoutDate] = useState(todayIsoDate());
  const [selectedAttendees, setSelectedAttendees] = useState<string[]>([]);
  const [creatingHangout, setCreatingHangout] = useState(false);
  const [hangoutError, setHangoutError] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    tone?: "default" | "success" | "error";
  } | null>(null);

  const showToast = useCallback(
    (message: string, tone: "default" | "success" | "error" = "default") => {
      setToast({ message, tone });
    },
    [],
  );

  const loadData = useCallback(async () => {
    try {
      const res = await fetch(`/api/g/${token}`, { cache: "no-store" });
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
      const json: GroupApiResponse = await res.json();
      setData(json);
      setSyncError(false);
      setNotFound(false);
      saveRecentGroup(json.group.token, json.group.name);

      const storedMe = getMyMemberId(json.group.id);
      if (storedMe && json.members.some((m) => m.id === storedMe)) {
        setMeId(storedMe);
      } else {
        setMeId(null);
        setShowPickMe(true);
      }
    } catch {
      setSyncError(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const { isOffline, triggerReload } = useAutoReload(loadData, {
    intervalMs: 5000,
    enabled: !notFound && !showNewHangout && !editingMemberId,
  });

  if (notFound) return <NotFoundView />;

  if (loading && !data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header title="ອະໄຣເອ່ຍ" />
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-[var(--color-ink-muted)]">
          ກຳລັງໂຫຼດ...
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex min-h-dvh flex-col">
        <Header title="ອະໄຣເອ່ຍ" />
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

  const meMember = data.members.find((m) => m.id === meId) ?? null;
  const activeMembers = data.members.filter((m) => !m.hidden);
  const hiddenMembers = data.members.filter((m) => m.hidden);
  const displayedMembers = showHidden ? data.members : activeMembers;

  const openHangouts = data.hangouts.filter((h) => h.status === "open");
  const pastHangouts = data.hangouts.filter((h) => h.status === "settled");

  const handlePickMe = (memberId: string) => {
    saveMyMemberId(data.group.id, memberId);
    setMeId(memberId);
  };

  const handleCopyGroupLink = async () => {
    const url = `${window.location.origin}/g/${token}`;
    const ok = await copyTextToClipboard(url);
    showToast(ok ? "ຄັດລອກແລ້ວ" : "ບໍ່ສາມາດຄັດລອກອັດຕະໂນມັດໄດ້. ກະລຸນາເລືອກແລ້ວຄັດລອກເອງ.", ok ? "success" : "error");
  };

  const handleMemberUpdated = (updated: MemberView) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            members: prev.members.map((m) =>
              m.id === updated.id ? updated : m,
            ),
          }
        : prev,
    );
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newMemberName.trim();
    if (!trimmed) return;
    setAddingMember(true);
    try {
      const res = await fetch(`/api/g/${token}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) {
        showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
        return;
      }
      const json = await res.json();
      setData((prev) =>
        prev ? { ...prev, members: [...prev.members, json.member] } : prev,
      );
      setNewMemberName("");
    } catch {
      showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
    } finally {
      setAddingMember(false);
    }
  };

  const handleSaveRename = async (memberId: string) => {
    const trimmed = editingMemberName.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`/api/g/${token}/members/${memberId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      if (!res.ok) {
        showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
        return;
      }
      const json = await res.json();
      handleMemberUpdated(json.member);
      setEditingMemberId(null);
      setEditingMemberName("");
    } catch {
      showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
    }
  };

  const handleToggleHideMember = async (member: MemberView) => {
    try {
      const res = await fetch(`/api/g/${token}/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hidden: !member.hidden }),
      });
      if (!res.ok) {
        showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
        return;
      }
      const json = await res.json();
      handleMemberUpdated(json.member);
    } catch {
      showToast("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.", "error");
    }
  };

  const openNewHangoutModal = () => {
    setHangoutTitle("");
    setHangoutDate(todayIsoDate());
    setSelectedAttendees(activeMembers.map((m) => m.id));
    setHangoutError(null);
    setShowNewHangout(true);
  };

  const toggleAttendee = (id: string) => {
    setSelectedAttendees((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleCreateHangout = async (e: React.FormEvent) => {
    e.preventDefault();
    setHangoutError(null);
    if (!hangoutTitle.trim()) {
      setHangoutError("ກະລຸນາປ້ອນຊື່");
      return;
    }
    if (selectedAttendees.length === 0) {
      setHangoutError("ກະລຸນາເລືອກຢ່າງໜ້ອຍ 1 ຄົນ.");
      return;
    }
    setCreatingHangout(true);
    try {
      const res = await fetch(`/api/g/${token}/hangouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: hangoutTitle.trim(),
          date: hangoutDate,
          attendeeIds: selectedAttendees,
        }),
      });
      if (!res.ok) {
        setHangoutError("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.");
        return;
      }
      const json = await res.json();
      setShowNewHangout(false);
      router.push(`/g/${token}/h/${json.hangout.id}`);
    } catch {
      setHangoutError("ເກີດຂໍ້ຜິດພາດ. ກະລຸນາລອງໃໝ່.");
    } finally {
      setCreatingHangout(false);
    }
  };

  const renderHangoutCard = (h: GroupDashboardResponse["hangouts"][number]) => {
    const rawMyBalance = meId ? h.my_balance_by_member[meId] : undefined;
    const roundedMyBalance =
      rawMyBalance !== undefined ? roundKipToThousand(rawMyBalance) : undefined;
    const isSettled = h.status === "settled";
    return (
      <Link
        key={h.id}
        href={`/g/${token}/h/${h.id}`}
        className="btn-press block rounded-2xl border border-[var(--color-border)] bg-white p-4 shadow-xs hover:border-[var(--color-brand)]/40"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-base font-bold text-[var(--color-ink)]">
                {h.title}
              </h3>
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  isSettled
                    ? "bg-[var(--color-positive-soft)] text-[var(--color-positive)]"
                    : "bg-[var(--color-brand-soft)] text-[var(--color-brand-dark)]"
                }`}
              >
                {isSettled ? "ປິດບິນແລ້ວ" : "ກຳລັງເປີດ"}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--color-ink-muted)]">
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {formatDateShort(h.date)}
              </span>
              <span>
                {h.attendee_count} ຄົນ
              </span>
              <span>
                {h.item_count} ລາຍການ
              </span>
            </div>
          </div>
          <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-[var(--color-ink-muted)]" />
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-2 border-t border-[var(--color-border)]/70 pt-2.5">
          <div>
            <p className="text-[11px] text-[var(--color-ink-muted)]">
              ລວມທັງໝົດ
            </p>
            <p className="tabular-nums text-base font-bold text-[var(--color-ink)]">
              {formatKip(h.total_kip)}
            </p>
          </div>
          {roundedMyBalance !== undefined && roundedMyBalance !== 0 && (
            <div className="text-right">
              <p className="text-[11px] text-[var(--color-ink-muted)]">
                {roundedMyBalance < 0 ? "ຈຳນວນທີ່ຂ້ອຍຕ້ອງຈ່າຍ" : "ຈະໄດ້ຮັບຄືນ"}
              </p>
              <p
                className={`tabular-nums text-sm font-semibold ${
                  roundedMyBalance < 0
                    ? "text-[var(--color-negative)]"
                    : "text-[var(--color-positive)]"
                }`}
              >
                {formatKip(Math.abs(rawMyBalance!))}
              </p>
            </div>
          )}
          <div className="ml-auto text-right text-xs font-medium">
            {h.pending_transfer_count > 0 ? (
              <span className="text-[var(--color-negative)]">
                {h.pending_transfer_count} ລາຍການລໍຖ້າໂອນ
              </span>
            ) : h.item_count > 0 ? (
              <span className="text-[var(--color-positive)]">
                ຈ່າຍຄົບແລ້ວ
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    );
  };

  return (
    <div className="flex min-h-dvh flex-col pb-24">
      <Header
        title={data.group.name}
        rightSlot={
          <button
            type="button"
            onClick={handleCopyGroupLink}
            aria-label="ຄັດລອກລິ້ງ"
            className="btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-white px-3 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--color-brand)]" />
            <span className="hidden sm:inline">ຄັດລອກລິ້ງ</span>
          </button>
        }
      />

      <main className="flex-1 space-y-5 px-4 py-4">
        {data.localMode && (
          <p className="rounded-2xl bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#9A3412]">
            ໂໝດທົດລອງໃນເຄື່ອງ: ຂໍ້ມູນຖືກເກັບໄວ້ໃນເຄື່ອງນີ້ຈົນກວ່າຈະຕັ້ງຄ່າ Supabase.
          </p>
        )}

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

        {/* Who are you + My QR Card */}
        <section className="rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--color-brand-soft)] text-[var(--color-brand)]">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-[var(--color-ink-muted)]">
                  ທ່ານແມ່ນ
                </p>
                <p className="truncate text-base font-bold text-[var(--color-ink)]">
                  {meMember ? meMember.name : "ເລືອກຊື່ຂອງທ່ານ"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPickMe(true)}
              className="btn-press min-h-[40px] shrink-0 rounded-full border border-[var(--color-border)] bg-[var(--color-bg)] px-3.5 text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
            >
              ປ່ຽນ
            </button>
          </div>

          {meMember && (
            <div className="mt-3 border-t border-[var(--color-border)] pt-3">
              <QrUploadControl
                token={token}
                member={meMember}
                onUpdated={handleMemberUpdated}
                onToast={showToast}
                onViewQr={(m) => setQrViewer(m)}
              />
            </div>
          )}
        </section>

        {/* Open hangouts */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">
              ລາຍການທີ່ກຳລັງເປີດຢູ່
            </h2>
            <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-muted)]">
              {openHangouts.length}
            </span>
          </div>

          {openHangouts.length === 0 && pastHangouts.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-[var(--color-border)] bg-white/70 p-6 text-center">
              <p className="mb-3 text-sm text-[var(--color-ink-muted)]">
                ຍັງບໍ່ມີລາຍການ
              </p>
              <button
                type="button"
                onClick={openNewHangoutModal}
                className="btn-press inline-flex min-h-[46px] items-center gap-2 rounded-2xl bg-[var(--color-brand)] px-5 text-sm font-semibold text-white hover:bg-[var(--color-brand-dark)]"
              >
                <Plus className="h-4 w-4" />
                <span>ສ້າງລາຍການໃໝ່</span>
              </button>
            </div>
          ) : openHangouts.length === 0 ? (
            <p className="rounded-2xl bg-white/70 px-4 py-3 text-xs text-[var(--color-ink-muted)]">
              —
            </p>
          ) : (
            <div className="space-y-2.5">
              {openHangouts.map(renderHangoutCard)}
            </div>
          )}
        </section>

        {/* Past hangouts */}
        {pastHangouts.length > 0 && (
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--color-ink)]">
                ລາຍການທີ່ຜ່ານມາ
              </h2>
              <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-muted)]">
                {pastHangouts.length}
              </span>
            </div>
            <div className="space-y-2.5">
              {pastHangouts.map(renderHangoutCard)}
            </div>
          </section>
        )}

        {/* Members */}
        <section className="space-y-3 rounded-3xl border border-[var(--color-border)] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--color-ink)]">
              <Users className="h-4 w-4 text-[var(--color-brand)]" />
              <span>ສະມາຊິກ</span>
              <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink-muted)]">
                {activeMembers.length}
              </span>
            </h2>
            {hiddenMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowHidden((v) => !v)}
                className="text-xs font-semibold text-[var(--color-brand)]"
              >
                {showHidden
                  ? "ເຊື່ອງຄົນທີ່ເຊື່ອງ"
                  : `ສະແດງຄົນທີ່ເຊື່ອງ (${hiddenMembers.length})`}
              </button>
            )}
          </div>

          <div className="divide-y divide-[var(--color-border)]">
            {displayedMembers.map((member) => {
              const isEditing = editingMemberId === member.id;
              return (
                <div key={member.id} className="py-2.5 first:pt-0">
                  {isEditing ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={editingMemberName}
                        onChange={(e) => setEditingMemberName(e.target.value)}
                        maxLength={60}
                        autoFocus
                        className="min-h-[42px] flex-1 rounded-xl border border-[var(--color-brand)] bg-white px-3 text-sm outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(member.id)}
                        className="btn-press inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[var(--color-brand)] text-white"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemberId(null);
                          setEditingMemberName("");
                        }}
                        className="btn-press inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl bg-[var(--color-surface-muted)] text-[var(--color-ink)]"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`truncate text-sm font-semibold ${
                            member.hidden
                              ? "text-[var(--color-ink-muted)] line-through"
                              : "text-[var(--color-ink)]"
                          }`}
                        >
                          {member.name}
                        </span>
                        {member.hidden && (
                          <span className="rounded-full bg-[var(--color-surface-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--color-ink-muted)]">
                            ເຊື່ອງໄວ້
                          </span>
                        )}
                        {member.qr_url && (
                          <button
                            type="button"
                            onClick={() => setQrViewer(member)}
                            className="inline-flex items-center gap-1 rounded-full bg-[var(--color-brand-soft)] px-2 py-0.5 text-[10px] font-bold text-[var(--color-brand-dark)]"
                          >
                            <QrCode className="h-3 w-3" />
                            QR
                          </button>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMemberId(member.id);
                            setEditingMemberName(member.name);
                          }}
                          aria-label="ປ່ຽນຊື່"
                          className="btn-press inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleHideMember(member)}
                          aria-label={
                            member.hidden
                              ? "ສະແດງ"
                              : "ເຊື່ອງ"
                          }
                          className="btn-press inline-flex h-9 w-9 items-center justify-center rounded-xl text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
                        >
                          {member.hidden ? (
                            <Eye className="h-4 w-4" />
                          ) : (
                            <EyeOff className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddMember} className="flex gap-2 pt-1">
            <input
              type="text"
              value={newMemberName}
              onChange={(e) => setNewMemberName(e.target.value)}
              placeholder="ຊື່ໝູ່ໃໝ່"
              maxLength={60}
              className="min-h-[44px] flex-1 rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3.5 text-sm outline-none focus:border-[var(--color-brand)] focus:bg-white"
            />
            <button
              type="submit"
              disabled={addingMember || !newMemberName.trim()}
              className="btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl bg-[var(--color-ink)] px-4 text-sm font-semibold text-white disabled:opacity-40"
            >
              <UserPlus className="h-4 w-4" />
              <span>ເພີ່ມໝູ່</span>
            </button>
          </form>

          <p className="text-[11px] text-[var(--color-ink-muted)]">
            ສະມາຊິກທີ່ມີປະຫວັດແລ້ວຈະຖືກເຊື່ອງແທນການລຶບ.
          </p>
        </section>
      </main>

      {/* Sticky bottom CTA */}
      <div className="safe-bottom fixed inset-x-0 bottom-0 z-20 mx-auto max-w-lg border-t border-[var(--color-border)] bg-[var(--color-bg)]/95 px-4 pt-3 backdrop-blur-md">
        <button
          type="button"
          onClick={openNewHangoutModal}
          className="btn-press flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl bg-[var(--color-brand)] px-6 text-base font-bold text-white shadow-sm hover:bg-[var(--color-brand-dark)]"
        >
          <Plus className="h-5 w-5" />
          <span>ເລີ່ມລາຍການໃໝ່</span>
        </button>
      </div>

      {/* Pick Me modal */}
      {showPickMe && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="safe-bottom max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-[var(--color-ink)]">
                  ທ່ານແມ່ນໃຜ?
                </h2>
                <p className="mt-1 text-sm text-[var(--color-ink-muted)]">
                  ເລືອກຊື່ຂອງທ່ານເທື່ອດຽວ ເພື່ອໃຫ້ໂທລະສັບຈື່ໄວ້. ປ່ຽນພາຍຫຼັງໄດ້.
                </p>
              </div>
              {meId && (
                <button
                  type="button"
                  onClick={() => setShowPickMe(false)}
                  aria-label="ປິດ"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-muted)]"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {data.members.map((m) => {
                const selected = meId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handlePickMe(m.id)}
                    className={`btn-press inline-flex min-h-[46px] items-center gap-1.5 rounded-2xl px-4 text-sm font-semibold ring-1 ${
                      selected
                        ? "bg-[var(--color-brand)] text-white ring-[var(--color-brand)]"
                        : "bg-[var(--color-bg)] text-[var(--color-ink)] ring-[var(--color-border)] hover:bg-[var(--color-surface-muted)]"
                    }`}
                  >
                    {selected && <Check className="h-4 w-4" />}
                    <span>{m.name}</span>
                  </button>
                );
              })}
            </div>

            {meMember && (
              <div className="mb-4 border-t border-[var(--color-border)] pt-4">
                <p className="mb-2 text-xs font-semibold text-[var(--color-ink-muted)]">
                  ບໍ່ບັງຄັບ — ຮູບຈາກແອັບທະນາຄານຂອງທ່ານ
                </p>
                <QrUploadControl
                  token={token}
                  member={meMember}
                  onUpdated={handleMemberUpdated}
                  onToast={showToast}
                  onViewQr={(m) => setQrViewer(m)}
                />
              </div>
            )}

            <button
              type="button"
              disabled={!meMember}
              onClick={() => {
                if (meMember) setShowPickMe(false);
              }}
              className="btn-press min-h-[48px] w-full rounded-2xl bg-[var(--color-ink)] px-5 text-sm font-bold text-white disabled:opacity-45"
            >
              {meMember ? "ສຳເລັດ" : "ກະລຸນາເລືອກຊື່ກ່ອນ"}
            </button>
          </div>
        </div>
      )}

      {/* New Hangout modal */}
      {showNewHangout && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-xs sm:items-center sm:p-4"
          onClick={() => setShowNewHangout(false)}
        >
          <form
            onSubmit={handleCreateHangout}
            onClick={(e) => e.stopPropagation()}
            className="safe-bottom max-h-[90dvh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xl font-bold text-[var(--color-ink)]">
                ເລີ່ມລາຍການໃໝ່
              </h2>
              <button
                type="button"
                onClick={() => setShowNewHangout(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--color-surface-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="hangout-title"
                className="block text-sm font-semibold text-[var(--color-ink)]"
              >
                ຊື່ລາຍການ
              </label>
              <input
                id="hangout-title"
                type="text"
                value={hangoutTitle}
                onChange={(e) => setHangoutTitle(e.target.value)}
                placeholder="ເຊັ່ນ: ກິນເຫຼົ້າວັນສຸກ"
                maxLength={100}
                autoFocus
                className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 outline-none focus:border-[var(--color-brand)] focus:bg-white"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="hangout-date"
                className="block text-sm font-semibold text-[var(--color-ink)]"
              >
                ວັນທີ
              </label>
              <input
                id="hangout-date"
                type="date"
                value={hangoutDate}
                onChange={(e) => setHangoutDate(e.target.value)}
                className="min-h-[48px] w-full rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] px-4 outline-none focus:border-[var(--color-brand)] focus:bg-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-[var(--color-ink)]">
                  ໃຜມາແດ່?
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedAttendees(activeMembers.map((m) => m.id))
                    }
                    className="text-xs font-semibold text-[var(--color-brand)]"
                  >
                    ທັງໝົດ
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedAttendees([])}
                    className="text-xs font-semibold text-[var(--color-ink-muted)]"
                  >
                    ບໍ່ເລືອກ
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {activeMembers.map((m) => {
                  const active = selectedAttendees.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleAttendee(m.id)}
                      className={`btn-press inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 text-sm font-semibold ring-1 ${
                        active
                          ? "bg-[var(--color-brand)] text-white ring-[var(--color-brand)]"
                          : "bg-[var(--color-bg)] text-[var(--color-ink)] ring-[var(--color-border)]"
                      }`}
                    >
                      {active && <Check className="h-4 w-4" />}
                      <span>{m.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {hangoutError && (
              <div className="rounded-2xl bg-[var(--color-danger-soft)] px-4 py-2.5 text-sm text-[var(--color-danger)]">
                {hangoutError}
              </div>
            )}

            <button
              type="submit"
              disabled={creatingHangout}
              className="btn-press min-h-[52px] w-full rounded-2xl bg-[var(--color-brand)] px-6 text-base font-bold text-white hover:bg-[var(--color-brand-dark)] disabled:opacity-60"
            >
              {creatingHangout
                ? "ກຳລັງບັນທຶກ..."
                : "ເລີ່ມລາຍການ"}
            </button>
          </form>
        </div>
      )}

      {qrViewer && qrViewer.qr_url && (
        <QrModal
          memberName={qrViewer.name}
          qrUrl={qrViewer.qr_url}
          qrUpdatedAt={qrViewer.qr_updated_at}
          onClose={() => setQrViewer(null)}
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
