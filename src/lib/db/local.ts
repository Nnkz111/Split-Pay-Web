import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import {
  calculateHangoutSummary,
  sortMembersByCreationOrder,
} from "../calc";
import {
  generateGroupToken,
  isValidTokenFormat,
  isValidUuid,
  signLocalFilePath,
} from "../security";
import type {
  GroupDashboardResponse,
  GroupRecord,
  HangoutDetailResponse,
  HangoutRecord,
  HangoutStatus,
  HangoutSummaryCard,
  ItemPayer,
  ItemRecord,
  MemberRecord,
  MemberView,
  PaymentRecord,
  ReceiptRecord,
  ReceiptView,
} from "../types";
import type { CreateGroupResult, DataStore, UpdateHangoutResult } from "./types";

interface LocalDbSchema {
  groups: GroupRecord[];
  members: MemberRecord[];
  hangouts: HangoutRecord[];
  hangout_members: Array<{ hangout_id: string; member_id: string }>;
  items: Array<Omit<ItemRecord, "sharer_ids" | "payers">>;
  item_shares: Array<{ item_id: string; member_id: string }>;
  item_payers: Array<{ item_id: string; member_id: string; amount_kip: number }>;
  payments: PaymentRecord[];
  receipts: ReceiptRecord[];
}

const EMPTY_DB: LocalDbSchema = {
  groups: [],
  members: [],
  hangouts: [],
  hangout_members: [],
  items: [],
  item_shares: [],
  item_payers: [],
  payments: [],
  receipts: [],
};

function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "image/jpeg";
}

/**
 * File-backed development store used ONLY when Supabase keys are not yet configured.
 * Mimics private storage using HMAC-signed short-lived URLs via /api/g/[token]/files/...
 */
export class LocalDataStore implements DataStore {
  readonly mode = "local" as const;
  private baseDir: string;
  private dbPath: string;
  private filesDir: string;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(baseDir?: string) {
    this.baseDir = baseDir ?? path.join(process.cwd(), ".local-data");
    this.dbPath = path.join(this.baseDir, "store.json");
    this.filesDir = path.join(this.baseDir, "files");
  }

  private async ensureDirs() {
    await fs.mkdir(this.filesDir, { recursive: true });
  }

  private async readDb(): Promise<LocalDbSchema> {
    await this.ensureDirs();
    try {
      const raw = await fs.readFile(this.dbPath, "utf-8");
      return { ...EMPTY_DB, ...JSON.parse(raw) };
    } catch {
      return {
        groups: [],
        members: [],
        hangouts: [],
        hangout_members: [],
        items: [],
        item_shares: [],
        item_payers: [],
        payments: [],
        receipts: [],
      };
    }
  }

  private async writeDb(db: LocalDbSchema): Promise<void> {
    await this.ensureDirs();
    const tmp = `${this.dbPath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db, null, 2), "utf-8");
    await fs.rename(tmp, this.dbPath);
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => {});
    return next;
  }

  private makeSignedUrl(token: string, filePath: string | null): string | null {
    if (!filePath) return null;
    const { exp, sig } = signLocalFilePath(filePath, 600);
    return `/api/g/${encodeURIComponent(token)}/files?path=${encodeURIComponent(
      filePath,
    )}&exp=${encodeURIComponent(exp)}&sig=${encodeURIComponent(sig)}`;
  }

  private getHistoryIds(db: LocalDbSchema, groupId: string): Set<string> {
    const hangoutIds = new Set(
      db.hangouts.filter((h) => h.group_id === groupId).map((h) => h.id),
    );
    const history = new Set<string>();
    for (const hm of db.hangout_members) {
      if (hangoutIds.has(hm.hangout_id)) history.add(hm.member_id);
    }
    for (const item of db.items) {
      if (hangoutIds.has(item.hangout_id)) {
        history.add(item.paid_by);
        if (item.created_by) history.add(item.created_by);
        if (item.updated_by) history.add(item.updated_by);
      }
    }
    for (const ip of db.item_payers) {
      if (hangoutIds.has(db.items.find((i) => i.id === ip.item_id)?.hangout_id ?? "")) {
        history.add(ip.member_id);
      }
    }
    for (const p of db.payments) {
      if (hangoutIds.has(p.hangout_id)) {
        history.add(p.from_member);
        history.add(p.to_member);
      }
    }
    return history;
  }

  private hydrateItems(
    db: LocalDbSchema,
    hangoutId: string,
    includeDeleted = false,
  ): ItemRecord[] {
    const sharesMap = new Map<string, string[]>();
    for (const s of db.item_shares) {
      const arr = sharesMap.get(s.item_id) ?? [];
      arr.push(s.member_id);
      sharesMap.set(s.item_id, arr);
    }
    const payersMap = new Map<string, ItemPayer[]>();
    for (const p of db.item_payers) {
      const arr = payersMap.get(p.item_id) ?? [];
      arr.push({ member_id: p.member_id, amount_kip: Math.trunc(p.amount_kip) });
      payersMap.set(p.item_id, arr);
    }
    return db.items
      .filter((i) => i.hangout_id === hangoutId && (includeDeleted || !i.deleted_at))
      .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
      .map((i) => {
        const storedPayers = payersMap.get(i.id);
        return {
          ...i,
          payers:
            storedPayers && storedPayers.length > 0
              ? storedPayers
              : [{ member_id: i.paid_by, amount_kip: Math.trunc(i.price_kip) }],
          sharer_ids: sharesMap.get(i.id) ?? [],
        };
      });
  }

  private syncStatus(db: LocalDbSchema, hangoutId: string) {
    const hangout = db.hangouts.find((h) => h.id === hangoutId);
    if (!hangout) return;
    const members = db.members.filter((m) => m.group_id === hangout.group_id);
    const attendeeIds = db.hangout_members
      .filter((hm) => hm.hangout_id === hangoutId)
      .map((hm) => hm.member_id);
    const items = this.hydrateItems(db, hangoutId);
    const payments = db.payments.filter(
      (p) => p.hangout_id === hangoutId && !p.deleted_at,
    );
    const calc = calculateHangoutSummary({ members, attendeeIds, items, payments });

    if (calc.transfers.length === 0 && (payments.length > 0 || hangout.status === "settled")) {
      hangout.status = "settled";
    } else if (calc.transfers.length > 0 && hangout.status === "settled") {
      hangout.status = "open";
    }
  }

  async readLocalFile(
    filePath: string,
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const normalized = path.normalize(filePath).replace(/^(\.\.(\/|\\|$))+/, "");
    const abs = path.resolve(this.filesDir, normalized);
    if (!abs.startsWith(path.resolve(this.filesDir) + path.sep)) {
      return null;
    }
    try {
      const buffer = await fs.readFile(abs);
      return { buffer, mimeType: mimeFromExt(abs) };
    } catch {
      return null;
    }
  }

  async keepAlive(): Promise<{ ok: boolean; count: number }> {
    const db = await this.readDb();
    return { ok: true, count: db.groups.length };
  }

  async createGroup(
    name: string,
    memberNames: string[],
  ): Promise<CreateGroupResult> {
    return this.runSerialized(async () => {
      const db = await this.readDb();
      const now = Date.now();
      const group: GroupRecord = {
        id: crypto.randomUUID(),
        name: name.trim(),
        token: generateGroupToken(),
        created_at: new Date(now).toISOString(),
      };
      const members: MemberRecord[] = memberNames.map((n, idx) => ({
        id: crypto.randomUUID(),
        group_id: group.id,
        name: n.trim(),
        hidden: false,
        qr_path: null,
        qr_updated_at: null,
        created_at: new Date(now + idx).toISOString(),
      }));
      db.groups.push(group);
      db.members.push(...members);
      await this.writeDb(db);
      return { group, members };
    });
  }

  async getGroupByToken(token: string): Promise<GroupRecord | null> {
    if (!isValidTokenFormat(token)) return null;
    const db = await this.readDb();
    return db.groups.find((g) => g.token === token) ?? null;
  }

  async getGroupDashboard(token: string): Promise<GroupDashboardResponse | null> {
    if (!isValidTokenFormat(token)) return null;
    const db = await this.readDb();
    const group = db.groups.find((g) => g.token === token);
    if (!group) return null;

    const historyIds = this.getHistoryIds(db, group.id);
    const rawMembers = sortMembersByCreationOrder(
      db.members.filter((m) => m.group_id === group.id),
    );
    const members: MemberView[] = rawMembers.map((m) => ({
      ...m,
      qr_url: this.makeSignedUrl(token, m.qr_path),
      has_history: historyIds.has(m.id),
    }));

    const hangouts: HangoutSummaryCard[] = db.hangouts
      .filter((h) => h.group_id === group.id)
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at),
      )
      .map((h) => {
        const attendeeIds = db.hangout_members
          .filter((hm) => hm.hangout_id === h.id)
          .map((hm) => hm.member_id);
        const items = this.hydrateItems(db, h.id);
        const payments = db.payments.filter(
          (p) => p.hangout_id === h.id && !p.deleted_at,
        );
        const calc = calculateHangoutSummary({
          members: rawMembers,
          attendeeIds,
          items,
          payments,
        });
        const myShareByMember: Record<string, number> = {};
        const myBalanceByMember: Record<string, number> = {};
        for (const b of calc.balances) {
          myShareByMember[b.memberId] = b.shareKip;
          myBalanceByMember[b.memberId] = b.balanceKip;
        }
        return {
          ...h,
          attendee_ids: attendeeIds,
          attendee_count: attendeeIds.length,
          item_count: calc.itemCount,
          total_kip: calc.totalKip,
          pending_transfer_count: calc.transfers.length,
          my_share_by_member: myShareByMember,
          my_balance_by_member: myBalanceByMember,
        };
      });

    return { group, members, hangouts };
  }

  async addMember(token: string, name: string): Promise<MemberView | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;

      const member: MemberRecord = {
        id: crypto.randomUUID(),
        group_id: group.id,
        name: name.trim(),
        hidden: false,
        qr_path: null,
        qr_updated_at: null,
        created_at: new Date().toISOString(),
      };
      db.members.push(member);
      await this.writeDb(db);
      return { ...member, qr_url: null, has_history: false };
    });
  }

  async updateMember(
    token: string,
    memberId: string,
    patch: { name?: string; hidden?: boolean },
  ): Promise<MemberView | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(memberId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const member = db.members.find(
        (m) => m.id === memberId && m.group_id === group.id,
      );
      if (!member) return null;

      if (patch.name !== undefined) member.name = patch.name.trim();
      if (patch.hidden !== undefined) member.hidden = patch.hidden;
      await this.writeDb(db);

      const historyIds = this.getHistoryIds(db, group.id);
      return {
        ...member,
        qr_url: this.makeSignedUrl(token, member.qr_path),
        has_history: historyIds.has(member.id),
      };
    });
  }

  async setMemberQr(
    token: string,
    memberId: string,
    fileBuffer: Buffer,
    _mimeType: string,
    ext: string,
  ): Promise<MemberView | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(memberId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const member = db.members.find(
        (m) => m.id === memberId && m.group_id === group.id,
      );
      if (!member) return null;

      const relPath = `${group.id}/qr/${memberId}-${Date.now()}.${ext}`;
      const absPath = path.join(this.filesDir, relPath);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, fileBuffer);

      const oldPath = member.qr_path;
      member.qr_path = relPath;
      member.qr_updated_at = new Date().toISOString();
      await this.writeDb(db);

      if (oldPath && oldPath !== relPath) {
        await fs.unlink(path.join(this.filesDir, oldPath)).catch(() => {});
      }

      const historyIds = this.getHistoryIds(db, group.id);
      return {
        ...member,
        qr_url: this.makeSignedUrl(token, member.qr_path),
        has_history: historyIds.has(member.id),
      };
    });
  }

  async deleteMemberQr(
    token: string,
    memberId: string,
  ): Promise<MemberView | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(memberId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const member = db.members.find(
        (m) => m.id === memberId && m.group_id === group.id,
      );
      if (!member) return null;

      const oldPath = member.qr_path;
      member.qr_path = null;
      member.qr_updated_at = null;
      await this.writeDb(db);

      if (oldPath) {
        await fs.unlink(path.join(this.filesDir, oldPath)).catch(() => {});
      }

      const historyIds = this.getHistoryIds(db, group.id);
      return {
        ...member,
        qr_url: null,
        has_history: historyIds.has(member.id),
      };
    });
  }

  async createHangout(
    token: string,
    input: { title: string; date: string; attendeeIds: string[] },
  ): Promise<HangoutRecord | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;

      const groupMemberIds = new Set(
        db.members.filter((m) => m.group_id === group.id).map((m) => m.id),
      );
      const uniqueIds = Array.from(new Set(input.attendeeIds));
      if (!uniqueIds.every((id) => groupMemberIds.has(id))) return null;

      const hangout: HangoutRecord = {
        id: crypto.randomUUID(),
        group_id: group.id,
        title: input.title.trim(),
        date: input.date,
        status: "open",
        created_at: new Date().toISOString(),
      };
      db.hangouts.push(hangout);
      for (const member_id of uniqueIds) {
        db.hangout_members.push({ hangout_id: hangout.id, member_id });
      }
      await this.writeDb(db);
      return hangout;
    });
  }

  async getHangoutDetail(
    token: string,
    hangoutId: string,
  ): Promise<HangoutDetailResponse | null> {
    if (!isValidTokenFormat(token) || !isValidUuid(hangoutId)) return null;
    const db = await this.readDb();
    const group = db.groups.find((g) => g.token === token);
    if (!group) return null;
    const hangout = db.hangouts.find(
      (h) => h.id === hangoutId && h.group_id === group.id,
    );
    if (!hangout) return null;

    const historyIds = this.getHistoryIds(db, group.id);
    const rawMembers = sortMembersByCreationOrder(
      db.members.filter((m) => m.group_id === group.id),
    );
    const members: MemberView[] = rawMembers.map((m) => ({
      ...m,
      qr_url: this.makeSignedUrl(token, m.qr_path),
      has_history: historyIds.has(m.id),
    }));
    const attendeeIds = db.hangout_members
      .filter((hm) => hm.hangout_id === hangout.id)
      .map((hm) => hm.member_id);
    const items = this.hydrateItems(db, hangout.id);
    const payments = db.payments
      .filter((p) => p.hangout_id === hangout.id && !p.deleted_at)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const receipts: ReceiptView[] = db.receipts
      .filter((r) => r.hangout_id === hangout.id && !r.deleted_at)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((r) => ({ ...r, url: this.makeSignedUrl(token, r.file_path) ?? "" }));

    const calculation = calculateHangoutSummary({
      members: rawMembers,
      attendeeIds,
      items,
      payments,
    });

    return {
      group,
      hangout,
      members,
      attendeeIds,
      items,
      payments,
      receipts,
      calculation,
    };
  }

  async updateHangout(
    token: string,
    hangoutId: string,
    patch: {
      title?: string;
      date?: string;
      status?: HangoutStatus;
      attendeeIds?: string[];
    },
  ): Promise<UpdateHangoutResult | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(hangoutId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === hangoutId && h.group_id === group.id,
      );
      if (!hangout) return null;

      if (patch.title !== undefined) hangout.title = patch.title.trim();
      if (patch.date !== undefined) hangout.date = patch.date;
      if (patch.status !== undefined) hangout.status = patch.status;

      const currentIds = db.hangout_members
        .filter((hm) => hm.hangout_id === hangoutId)
        .map((hm) => hm.member_id);
      const currentSet = new Set(currentIds);

      let finalAttendeeIds = currentIds;
      let addedMemberIds: string[] = [];

      if (patch.attendeeIds !== undefined) {
        const groupMemberIds = new Set(
          db.members.filter((m) => m.group_id === group.id).map((m) => m.id),
        );
        const uniqueIds = Array.from(new Set(patch.attendeeIds));
        if (!uniqueIds.every((id) => groupMemberIds.has(id))) return null;

        addedMemberIds = uniqueIds.filter((id) => !currentSet.has(id));
        db.hangout_members = db.hangout_members.filter(
          (hm) => hm.hangout_id !== hangoutId,
        );
        for (const member_id of uniqueIds) {
          db.hangout_members.push({ hangout_id: hangoutId, member_id });
        }
        finalAttendeeIds = uniqueIds;
      }

      await this.writeDb(db);
      return {
        hangout,
        attendeeIds: finalAttendeeIds,
        addedMemberIds,
      };
    });
  }

  async createItem(
    token: string,
    hangoutId: string,
    input: {
      name: string;
      price_kip: number;
      paid_by: string;
      payers?: ItemPayer[];
      sharer_ids: string[];
      actor_member_id?: string | null;
    },
  ): Promise<ItemRecord | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(hangoutId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === hangoutId && h.group_id === group.id,
      );
      if (!hangout) return null;

      const priceKip = Math.trunc(input.price_kip);
      const finalPayers: ItemPayer[] =
        input.payers && input.payers.length > 0
          ? input.payers.map((p) => ({
              member_id: p.member_id,
              amount_kip: Math.trunc(p.amount_kip),
            }))
          : [{ member_id: input.paid_by, amount_kip: priceKip }];
      const primaryPaidBy = finalPayers[0].member_id;

      const payerSum = finalPayers.reduce((acc, p) => acc + p.amount_kip, 0);
      if (payerSum !== priceKip) return null;

      const groupMemberIds = new Set(
        db.members.filter((m) => m.group_id === group.id).map((m) => m.id),
      );
      const uniqueSharers = Array.from(new Set(input.sharer_ids));
      if (
        !finalPayers.every((p) => groupMemberIds.has(p.member_id)) ||
        !uniqueSharers.every((id) => groupMemberIds.has(id)) ||
        (input.actor_member_id && !groupMemberIds.has(input.actor_member_id))
      ) {
        return null;
      }

      const now = new Date().toISOString();
      const item: Omit<ItemRecord, "sharer_ids" | "payers"> = {
        id: crypto.randomUUID(),
        hangout_id: hangoutId,
        name: input.name.trim(),
        price_kip: priceKip,
        paid_by: primaryPaidBy,
        created_by: input.actor_member_id ?? null,
        updated_by: input.actor_member_id ?? null,
        created_at: now,
        updated_at: now,
        deleted_at: null,
      };
      db.items.push(item);
      for (const p of finalPayers) {
        db.item_payers.push({
          item_id: item.id,
          member_id: p.member_id,
          amount_kip: p.amount_kip,
        });
      }
      for (const member_id of uniqueSharers) {
        db.item_shares.push({ item_id: item.id, member_id });
      }
      this.syncStatus(db, hangoutId);
      await this.writeDb(db);
      return { ...item, payers: finalPayers, sharer_ids: uniqueSharers };
    });
  }

  async updateItem(
    token: string,
    itemId: string,
    patch: {
      name?: string;
      price_kip?: number;
      paid_by?: string;
      payers?: ItemPayer[];
      sharer_ids?: string[];
      actor_member_id?: string | null;
      restore?: boolean;
    },
  ): Promise<ItemRecord | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(itemId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const item = db.items.find((i) => i.id === itemId);
      if (!item) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === item.hangout_id && h.group_id === group.id,
      );
      if (!hangout) return null;

      const groupMemberIds = new Set(
        db.members.filter((m) => m.group_id === group.id).map((m) => m.id),
      );
      if (patch.paid_by && !groupMemberIds.has(patch.paid_by)) return null;
      if (
        patch.payers &&
        !patch.payers.every((p) => groupMemberIds.has(p.member_id))
      ) {
        return null;
      }
      if (
        patch.actor_member_id &&
        !groupMemberIds.has(patch.actor_member_id)
      ) {
        return null;
      }
      if (
        patch.sharer_ids &&
        !patch.sharer_ids.every((id) => groupMemberIds.has(id))
      ) {
        return null;
      }

      const nextPrice =
        patch.price_kip !== undefined
          ? Math.trunc(patch.price_kip)
          : Math.trunc(item.price_kip);

      if (patch.payers && patch.payers.length > 0) {
        const sum = patch.payers.reduce(
          (acc, p) => acc + Math.trunc(p.amount_kip),
          0,
        );
        if (sum !== nextPrice) return null;
      } else if (patch.price_kip !== undefined && patch.paid_by === undefined) {
        // Price changed without specifying new payers; only allow if single payer
        const existingPayers = db.item_payers.filter((p) => p.item_id === itemId);
        if (existingPayers.length > 1) return null;
      }

      if (patch.name !== undefined) item.name = patch.name.trim();
      item.price_kip = nextPrice;
      if (patch.actor_member_id !== undefined) item.updated_by = patch.actor_member_id;
      if (patch.restore) item.deleted_at = null;
      item.updated_at = new Date().toISOString();

      let finalPayers: ItemPayer[];
      if (patch.payers && patch.payers.length > 0) {
        finalPayers = patch.payers.map((p) => ({
          member_id: p.member_id,
          amount_kip: Math.trunc(p.amount_kip),
        }));
        item.paid_by = finalPayers[0].member_id;
        db.item_payers = db.item_payers.filter((p) => p.item_id !== itemId);
        for (const p of finalPayers) {
          db.item_payers.push({
            item_id: itemId,
            member_id: p.member_id,
            amount_kip: p.amount_kip,
          });
        }
      } else if (patch.paid_by !== undefined) {
        item.paid_by = patch.paid_by;
        finalPayers = [{ member_id: patch.paid_by, amount_kip: nextPrice }];
        db.item_payers = db.item_payers.filter((p) => p.item_id !== itemId);
        db.item_payers.push({
          item_id: itemId,
          member_id: patch.paid_by,
          amount_kip: nextPrice,
        });
      } else {
        const existingPayers = db.item_payers.filter((p) => p.item_id === itemId);
        if (existingPayers.length === 1 && patch.price_kip !== undefined) {
          existingPayers[0].amount_kip = nextPrice;
        }
        finalPayers =
          existingPayers.length > 0
            ? existingPayers.map((p) => ({
                member_id: p.member_id,
                amount_kip: Math.trunc(p.amount_kip),
              }))
            : [{ member_id: item.paid_by, amount_kip: nextPrice }];
      }

      let finalSharers: string[];
      if (patch.sharer_ids !== undefined) {
        finalSharers = Array.from(new Set(patch.sharer_ids));
        db.item_shares = db.item_shares.filter((s) => s.item_id !== itemId);
        for (const member_id of finalSharers) {
          db.item_shares.push({ item_id: itemId, member_id });
        }
      } else {
        finalSharers = db.item_shares
          .filter((s) => s.item_id === itemId)
          .map((s) => s.member_id);
      }

      this.syncStatus(db, hangout.id);
      await this.writeDb(db);
      return { ...item, payers: finalPayers, sharer_ids: finalSharers };
    });
  }

  async deleteItem(token: string, itemId: string): Promise<ItemRecord | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(itemId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const item = db.items.find((i) => i.id === itemId);
      if (!item) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === item.hangout_id && h.group_id === group.id,
      );
      if (!hangout) return null;

      const now = new Date().toISOString();
      item.deleted_at = now;
      item.updated_at = now;
      this.syncStatus(db, hangout.id);
      await this.writeDb(db);

      const sharer_ids = db.item_shares
        .filter((s) => s.item_id === itemId)
        .map((s) => s.member_id);
      return { ...item, sharer_ids };
    });
  }

  async createReceipt(
    token: string,
    hangoutId: string,
    fileBuffer: Buffer,
    _mimeType: string,
    ext: string,
    uploadedBy?: string | null,
  ): Promise<ReceiptView | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(hangoutId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === hangoutId && h.group_id === group.id,
      );
      if (!hangout) return null;
      if (
        uploadedBy &&
        !db.members.some((m) => m.id === uploadedBy && m.group_id === group.id)
      ) {
        return null;
      }

      const relPath = `${group.id}/receipts/${hangoutId}-${Date.now()}-${crypto
        .randomBytes(3)
        .toString("hex")}.${ext}`;
      const absPath = path.join(this.filesDir, relPath);
      await fs.mkdir(path.dirname(absPath), { recursive: true });
      await fs.writeFile(absPath, fileBuffer);

      const receipt: ReceiptRecord = {
        id: crypto.randomUUID(),
        hangout_id: hangoutId,
        file_path: relPath,
        uploaded_by: uploadedBy ?? null,
        created_at: new Date().toISOString(),
        deleted_at: null,
      };
      db.receipts.push(receipt);
      await this.writeDb(db);
      return {
        ...receipt,
        url: this.makeSignedUrl(token, relPath) ?? "",
      };
    });
  }

  async deleteReceipt(token: string, receiptId: string): Promise<boolean> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(receiptId)) return false;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return false;
      const receipt = db.receipts.find((r) => r.id === receiptId);
      if (!receipt) return false;
      const hangout = db.hangouts.find(
        (h) => h.id === receipt.hangout_id && h.group_id === group.id,
      );
      if (!hangout) return false;

      receipt.deleted_at = new Date().toISOString();
      await this.writeDb(db);
      return true;
    });
  }

  async createPayment(
    token: string,
    hangoutId: string,
    input: {
      from_member: string;
      to_member: string;
      amount_kip?: number;
      cleared_kip?: number;
    },
  ): Promise<PaymentRecord | "CONFLICT" | null> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(hangoutId)) return null;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return null;
      const hangout = db.hangouts.find(
        (h) => h.id === hangoutId && h.group_id === group.id,
      );
      if (!hangout) return null;

      const rawMembers = sortMembersByCreationOrder(
        db.members.filter((m) => m.group_id === group.id),
      );
      const attendeeIds = db.hangout_members
        .filter((hm) => hm.hangout_id === hangoutId)
        .map((hm) => hm.member_id);
      const items = this.hydrateItems(db, hangoutId);
      const activePayments = db.payments.filter(
        (p) => p.hangout_id === hangoutId && !p.deleted_at,
      );
      const calc = calculateHangoutSummary({
        members: rawMembers,
        attendeeIds,
        items,
        payments: activePayments,
      });

      const match = calc.transfers.find(
        (t) =>
          t.fromMemberId === input.from_member &&
          t.toMemberId === input.to_member,
      );
      if (!match) return "CONFLICT";

      const payment: PaymentRecord = {
        id: crypto.randomUUID(),
        hangout_id: hangoutId,
        from_member: match.fromMemberId,
        to_member: match.toMemberId,
        amount_kip: match.amountKip,
        cleared_kip: match.clearedKip,
        created_at: new Date().toISOString(),
        deleted_at: null,
      };
      db.payments.push(payment);
      this.syncStatus(db, hangoutId);
      await this.writeDb(db);
      return payment;
    });
  }

  async deletePayment(token: string, paymentId: string): Promise<boolean> {
    return this.runSerialized(async () => {
      if (!isValidTokenFormat(token) || !isValidUuid(paymentId)) return false;
      const db = await this.readDb();
      const group = db.groups.find((g) => g.token === token);
      if (!group) return false;
      const payment = db.payments.find((p) => p.id === paymentId);
      if (!payment) return false;
      const hangout = db.hangouts.find(
        (h) => h.id === payment.hangout_id && h.group_id === group.id,
      );
      if (!hangout) return false;

      payment.deleted_at = new Date().toISOString();
      this.syncStatus(db, hangout.id);
      await this.writeDb(db);
      return true;
    });
  }
}
