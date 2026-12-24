import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  calculateHangoutSummary,
  sortMembersByCreationOrder,
} from "../calc";
import { generateGroupToken, isValidTokenFormat, isValidUuid } from "../security";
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

const SIGNED_URL_TTL_SECONDS = 600; // 10 minutes

export class SupabaseDataStore implements DataStore {
  readonly mode = "supabase" as const;
  private client: SupabaseClient;
  private bucket: string;

  constructor(url: string, serviceRoleKey: string, bucket: string) {
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    this.bucket = bucket;
  }

  private async signUrl(path: string | null): Promise<string | null> {
    if (!path) return null;
    const { data, error } = await this.client.storage
      .from(this.bucket)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error || !data?.signedUrl) {
      return null;
    }
    return data.signedUrl;
  }

  private async toMemberViews(
    members: MemberRecord[],
    historyIds: Set<string>,
  ): Promise<MemberView[]> {
    return Promise.all(
      members.map(async (m) => ({
        ...m,
        qr_url: await this.signUrl(m.qr_path),
        has_history: historyIds.has(m.id),
      })),
    );
  }

  private async getGroupMemberHistoryIds(groupId: string): Promise<Set<string>> {
    const history = new Set<string>();
    const { data: hangouts } = await this.client
      .from("hangouts")
      .select("id")
      .eq("group_id", groupId);
    const hangoutIds = (hangouts ?? []).map((h) => h.id as string);
    if (hangoutIds.length === 0) return history;

    const [hmRes, itemsRes, paymentsRes] = await Promise.all([
      this.client
        .from("hangout_members")
        .select("member_id")
        .in("hangout_id", hangoutIds),
      this.client
        .from("items")
        .select("paid_by, created_by, updated_by")
        .in("hangout_id", hangoutIds),
      this.client
        .from("payments")
        .select("from_member, to_member")
        .in("hangout_id", hangoutIds),
    ]);

    for (const r of hmRes.data ?? []) history.add(r.member_id as string);
    for (const r of itemsRes.data ?? []) {
      if (r.paid_by) history.add(r.paid_by as string);
      if (r.created_by) history.add(r.created_by as string);
      if (r.updated_by) history.add(r.updated_by as string);
    }
    for (const r of paymentsRes.data ?? []) {
      if (r.from_member) history.add(r.from_member as string);
      if (r.to_member) history.add(r.to_member as string);
    }
    return history;
  }

  private async syncHangoutStatusAfterChange(hangoutId: string, groupId: string) {
    const detail = await this.loadHangoutCalculation(hangoutId, groupId);
    if (!detail) return;
    const { hangout, calculation, activePaymentCount } = detail;

    if (calculation.transfers.length === 0 && (activePaymentCount > 0 || hangout.status === "settled")) {
      if (hangout.status !== "settled") {
        await this.client
          .from("hangouts")
          .update({ status: "settled" })
          .eq("id", hangoutId)
          .eq("group_id", groupId);
      }
    } else if (calculation.transfers.length > 0 && hangout.status === "settled") {
      await this.client
        .from("hangouts")
        .update({ status: "open" })
        .eq("id", hangoutId)
        .eq("group_id", groupId);
    }
  }

  private async loadHangoutCalculation(hangoutId: string, groupId: string) {
    const { data: hangout } = await this.client
      .from("hangouts")
      .select("*")
      .eq("id", hangoutId)
      .eq("group_id", groupId)
      .maybeSingle();
    if (!hangout) return null;

    const [membersRes, hmRes, itemsRes, paymentsRes] = await Promise.all([
      this.client
        .from("members")
        .select("*")
        .eq("group_id", groupId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      this.client
        .from("hangout_members")
        .select("member_id")
        .eq("hangout_id", hangoutId),
      this.client
        .from("items")
        .select("*")
        .eq("hangout_id", hangoutId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      this.client
        .from("payments")
        .select("*")
        .eq("hangout_id", hangoutId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
    ]);

    const members = sortMembersByCreationOrder(
      (membersRes.data ?? []) as MemberRecord[],
    );
    const attendeeIds = (hmRes.data ?? []).map((r) => r.member_id as string);
    const rawItems = itemsRes.data ?? [];
    const itemIds = rawItems.map((i) => i.id as string);

    const sharesByItem = new Map<string, string[]>();
    const payersByItem = new Map<string, ItemPayer[]>();
    if (itemIds.length > 0) {
      const [{ data: shareRows }, { data: payerRows }] = await Promise.all([
        this.client
          .from("item_shares")
          .select("item_id, member_id")
          .in("item_id", itemIds),
        this.client
          .from("item_payers")
          .select("item_id, member_id, amount_kip")
          .in("item_id", itemIds),
      ]);
      for (const s of shareRows ?? []) {
        const list = sharesByItem.get(s.item_id as string) ?? [];
        list.push(s.member_id as string);
        sharesByItem.set(s.item_id as string, list);
      }
      for (const p of payerRows ?? []) {
        const list = payersByItem.get(p.item_id as string) ?? [];
        list.push({
          member_id: p.member_id as string,
          amount_kip: Number(p.amount_kip),
        });
        payersByItem.set(p.item_id as string, list);
      }
    }

    const items: ItemRecord[] = rawItems.map((row) => {
      const priceKip = Number(row.price_kip);
      const paidBy = row.paid_by as string;
      const storedPayers = payersByItem.get(row.id as string);
      return {
        id: row.id as string,
        hangout_id: row.hangout_id as string,
        name: row.name as string,
        price_kip: priceKip,
        paid_by: paidBy,
        payers:
          storedPayers && storedPayers.length > 0
            ? storedPayers
            : [{ member_id: paidBy, amount_kip: priceKip }],
        created_by: (row.created_by as string | null) ?? null,
        updated_by: (row.updated_by as string | null) ?? null,
        created_at: row.created_at as string,
        updated_at: row.updated_at as string,
        deleted_at: (row.deleted_at as string | null) ?? null,
        sharer_ids: sharesByItem.get(row.id as string) ?? [],
      };
    });

    const payments: PaymentRecord[] = (paymentsRes.data ?? []).map((row) => ({
      id: row.id as string,
      hangout_id: row.hangout_id as string,
      from_member: row.from_member as string,
      to_member: row.to_member as string,
      amount_kip: Number(row.amount_kip),
      cleared_kip: Number(row.cleared_kip),
      created_at: row.created_at as string,
      deleted_at: (row.deleted_at as string | null) ?? null,
    }));

    const calculation = calculateHangoutSummary({
      members,
      attendeeIds,
      items,
      payments,
    });

    return {
      hangout: hangout as HangoutRecord,
      members,
      attendeeIds,
      items,
      payments,
      calculation,
      activePaymentCount: payments.length,
    };
  }

  async keepAlive(): Promise<{ ok: boolean; count: number }> {
    const { count, error } = await this.client
      .from("groups")
      .select("id", { count: "exact", head: true });
    if (error) {
      throw new Error(error.message);
    }
    return { ok: true, count: count ?? 0 };
  }

  async createGroup(
    name: string,
    memberNames: string[],
  ): Promise<CreateGroupResult> {
    const token = generateGroupToken();
    const { data: group, error: groupError } = await this.client
      .from("groups")
      .insert({ name: name.trim(), token })
      .select("*")
      .single();
    if (groupError || !group) {
      throw new Error(groupError?.message || "Failed to create group");
    }

    const baseTime = Date.now();
    const memberInserts = memberNames.map((memberName, idx) => ({
      group_id: group.id,
      name: memberName.trim(),
      hidden: false,
      created_at: new Date(baseTime + idx).toISOString(),
    }));

    const { data: members, error: membersError } = await this.client
      .from("members")
      .insert(memberInserts)
      .select("*");
    if (membersError || !members) {
      throw new Error(membersError?.message || "Failed to create members");
    }

    return {
      group: group as GroupRecord,
      members: sortMembersByCreationOrder(members as MemberRecord[]),
    };
  }

  async getGroupByToken(token: string): Promise<GroupRecord | null> {
    if (!isValidTokenFormat(token)) return null;
    const { data, error } = await this.client
      .from("groups")
      .select("*")
      .eq("token", token)
      .maybeSingle();
    if (error || !data) return null;
    return data as GroupRecord;
  }

  async getGroupDashboard(token: string): Promise<GroupDashboardResponse | null> {
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const [membersRes, hangoutsRes] = await Promise.all([
      this.client
        .from("members")
        .select("*")
        .eq("group_id", group.id)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true }),
      this.client
        .from("hangouts")
        .select("*")
        .eq("group_id", group.id)
        .order("date", { ascending: false })
        .order("created_at", { ascending: false }),
    ]);

    const rawMembers = sortMembersByCreationOrder(
      (membersRes.data ?? []) as MemberRecord[],
    );
    const rawHangouts = (hangoutsRes.data ?? []) as HangoutRecord[];
    const hangoutIds = rawHangouts.map((h) => h.id);

    const historyIds = new Set<string>();
    const attendeesByHangout = new Map<string, string[]>();
    const itemsByHangout = new Map<string, ItemRecord[]>();
    const paymentsByHangout = new Map<string, PaymentRecord[]>();

    if (hangoutIds.length > 0) {
      const [hmRes, itemsRes, paymentsRes] = await Promise.all([
        this.client
          .from("hangout_members")
          .select("hangout_id, member_id")
          .in("hangout_id", hangoutIds),
        this.client
          .from("items")
          .select("*")
          .in("hangout_id", hangoutIds)
          .order("created_at", { ascending: true }),
        this.client
          .from("payments")
          .select("*")
          .in("hangout_id", hangoutIds),
      ]);

      for (const r of hmRes.data ?? []) {
        const list = attendeesByHangout.get(r.hangout_id as string) ?? [];
        list.push(r.member_id as string);
        attendeesByHangout.set(r.hangout_id as string, list);
        historyIds.add(r.member_id as string);
      }

      const rawItems = itemsRes.data ?? [];
      const activeItemIds = rawItems
        .filter((i) => !i.deleted_at)
        .map((i) => i.id as string);
      const sharesByItem = new Map<string, string[]>();
      const payersByItem = new Map<string, ItemPayer[]>();
      if (activeItemIds.length > 0) {
        const [{ data: shareRows }, { data: payerRows }] = await Promise.all([
          this.client
            .from("item_shares")
            .select("item_id, member_id")
            .in("item_id", activeItemIds),
          this.client
            .from("item_payers")
            .select("item_id, member_id, amount_kip")
            .in("item_id", activeItemIds),
        ]);
        for (const s of shareRows ?? []) {
          const list = sharesByItem.get(s.item_id as string) ?? [];
          list.push(s.member_id as string);
          sharesByItem.set(s.item_id as string, list);
        }
        for (const p of payerRows ?? []) {
          const list = payersByItem.get(p.item_id as string) ?? [];
          list.push({
            member_id: p.member_id as string,
            amount_kip: Number(p.amount_kip),
          });
          payersByItem.set(p.item_id as string, list);
          historyIds.add(p.member_id as string);
        }
      }

      for (const row of rawItems) {
        if (row.paid_by) historyIds.add(row.paid_by as string);
        if (row.created_by) historyIds.add(row.created_by as string);
        if (row.updated_by) historyIds.add(row.updated_by as string);
        if (row.deleted_at) continue;
        const priceKip = Number(row.price_kip);
        const paidBy = row.paid_by as string;
        const storedPayers = payersByItem.get(row.id as string);
        const list = itemsByHangout.get(row.hangout_id as string) ?? [];
        list.push({
          id: row.id as string,
          hangout_id: row.hangout_id as string,
          name: row.name as string,
          price_kip: priceKip,
          paid_by: paidBy,
          payers:
            storedPayers && storedPayers.length > 0
              ? storedPayers
              : [{ member_id: paidBy, amount_kip: priceKip }],
          created_by: (row.created_by as string | null) ?? null,
          updated_by: (row.updated_by as string | null) ?? null,
          created_at: row.created_at as string,
          updated_at: row.updated_at as string,
          deleted_at: null,
          sharer_ids: sharesByItem.get(row.id as string) ?? [],
        });
        itemsByHangout.set(row.hangout_id as string, list);
      }

      for (const row of paymentsRes.data ?? []) {
        if (row.from_member) historyIds.add(row.from_member as string);
        if (row.to_member) historyIds.add(row.to_member as string);
        if (row.deleted_at) continue;
        const list = paymentsByHangout.get(row.hangout_id as string) ?? [];
        list.push({
          id: row.id as string,
          hangout_id: row.hangout_id as string,
          from_member: row.from_member as string,
          to_member: row.to_member as string,
          amount_kip: Number(row.amount_kip),
          cleared_kip: Number(row.cleared_kip),
          created_at: row.created_at as string,
          deleted_at: null,
        });
        paymentsByHangout.set(row.hangout_id as string, list);
      }
    }

    const members = await this.toMemberViews(rawMembers, historyIds);

    const hangouts: HangoutSummaryCard[] = rawHangouts.map((h) => {
      const attendeeIds = attendeesByHangout.get(h.id) ?? [];
      const items = itemsByHangout.get(h.id) ?? [];
      const payments = paymentsByHangout.get(h.id) ?? [];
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
    const group = await this.getGroupByToken(token);
    if (!group) return null;
    const { data, error } = await this.client
      .from("members")
      .insert({ group_id: group.id, name: name.trim(), hidden: false })
      .select("*")
      .single();
    if (error || !data) throw new Error(error?.message || "Failed to add member");
    return { ...(data as MemberRecord), qr_url: null, has_history: false };
  }

  async updateMember(
    token: string,
    memberId: string,
    patch: { name?: string; hidden?: boolean },
  ): Promise<MemberView | null> {
    if (!isValidUuid(memberId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const updateObj: Record<string, unknown> = {};
    if (patch.name !== undefined) updateObj.name = patch.name.trim();
    if (patch.hidden !== undefined) updateObj.hidden = patch.hidden;

    const { data, error } = await this.client
      .from("members")
      .update(updateObj)
      .eq("id", memberId)
      .eq("group_id", group.id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;

    const historyIds = await this.getGroupMemberHistoryIds(group.id);
    const [view] = await this.toMemberViews([data as MemberRecord], historyIds);
    return view;
  }

  async setMemberQr(
    token: string,
    memberId: string,
    fileBuffer: Buffer,
    mimeType: string,
    ext: string,
  ): Promise<MemberView | null> {
    if (!isValidUuid(memberId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: existing } = await this.client
      .from("members")
      .select("*")
      .eq("id", memberId)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!existing) return null;

    const path = `${group.id}/qr/${memberId}-${Date.now()}.${ext}`;
    const { error: uploadError } = await this.client.storage
      .from(this.bucket)
      .upload(path, fileBuffer, { contentType: mimeType, upsert: true });
    if (uploadError) throw new Error(uploadError.message);

    const oldPath = existing.qr_path as string | null;
    const now = new Date().toISOString();
    const { data: updated, error: dbError } = await this.client
      .from("members")
      .update({ qr_path: path, qr_updated_at: now })
      .eq("id", memberId)
      .eq("group_id", group.id)
      .select("*")
      .single();
    if (dbError || !updated) throw new Error(dbError?.message || "Failed to update QR");

    if (oldPath && oldPath !== path) {
      await this.client.storage.from(this.bucket).remove([oldPath]);
    }

    const historyIds = await this.getGroupMemberHistoryIds(group.id);
    const [view] = await this.toMemberViews([updated as MemberRecord], historyIds);
    return view;
  }

  async deleteMemberQr(
    token: string,
    memberId: string,
  ): Promise<MemberView | null> {
    if (!isValidUuid(memberId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: existing } = await this.client
      .from("members")
      .select("*")
      .eq("id", memberId)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!existing) return null;

    const oldPath = existing.qr_path as string | null;
    const { data: updated, error } = await this.client
      .from("members")
      .update({ qr_path: null, qr_updated_at: null })
      .eq("id", memberId)
      .eq("group_id", group.id)
      .select("*")
      .single();
    if (error || !updated) throw new Error(error?.message || "Failed to remove QR");

    if (oldPath) {
      await this.client.storage.from(this.bucket).remove([oldPath]);
    }

    const historyIds = await this.getGroupMemberHistoryIds(group.id);
    const [view] = await this.toMemberViews([updated as MemberRecord], historyIds);
    return view;
  }

  async createHangout(
    token: string,
    input: { title: string; date: string; attendeeIds: string[] },
  ): Promise<HangoutRecord | null> {
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const uniqueIds = Array.from(new Set(input.attendeeIds));
    const { data: validMembers } = await this.client
      .from("members")
      .select("id")
      .eq("group_id", group.id)
      .in("id", uniqueIds);
    if (!validMembers || validMembers.length !== uniqueIds.length) {
      return null;
    }

    const { data: hangout, error } = await this.client
      .from("hangouts")
      .insert({
        group_id: group.id,
        title: input.title.trim(),
        date: input.date,
        status: "open",
      })
      .select("*")
      .single();
    if (error || !hangout) throw new Error(error?.message || "Failed to create hangout");

    const { error: hmError } = await this.client.from("hangout_members").insert(
      uniqueIds.map((member_id) => ({ hangout_id: hangout.id, member_id })),
    );
    if (hmError) throw new Error(hmError.message);

    return hangout as HangoutRecord;
  }

  async getHangoutDetail(
    token: string,
    hangoutId: string,
  ): Promise<HangoutDetailResponse | null> {
    if (!isValidUuid(hangoutId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const loaded = await this.loadHangoutCalculation(hangoutId, group.id);
    if (!loaded) return null;

    const [receiptsRes, historyIds] = await Promise.all([
      this.client
        .from("receipts")
        .select("*")
        .eq("hangout_id", hangoutId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      this.getGroupMemberHistoryIds(group.id),
    ]);

    const members = await this.toMemberViews(loaded.members, historyIds);
    const receipts: ReceiptView[] = await Promise.all(
      ((receiptsRes.data ?? []) as ReceiptRecord[]).map(async (r) => ({
        ...r,
        url: (await this.signUrl(r.file_path)) ?? "",
      })),
    );

    return {
      group,
      hangout: loaded.hangout,
      members,
      attendeeIds: loaded.attendeeIds,
      items: loaded.items,
      payments: loaded.payments,
      receipts: receipts.filter((r) => Boolean(r.url)),
      calculation: loaded.calculation,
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
    if (!isValidUuid(hangoutId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: existing } = await this.client
      .from("hangouts")
      .select("*")
      .eq("id", hangoutId)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!existing) return null;

    const updateObj: Record<string, unknown> = {};
    if (patch.title !== undefined) updateObj.title = patch.title.trim();
    if (patch.date !== undefined) updateObj.date = patch.date;
    if (patch.status !== undefined) updateObj.status = patch.status;

    let updatedHangout = existing as HangoutRecord;
    if (Object.keys(updateObj).length > 0) {
      const { data, error } = await this.client
        .from("hangouts")
        .update(updateObj)
        .eq("id", hangoutId)
        .eq("group_id", group.id)
        .select("*")
        .single();
      if (error || !data) throw new Error(error?.message || "Failed to update hangout");
      updatedHangout = data as HangoutRecord;
    }

    const { data: currentHm } = await this.client
      .from("hangout_members")
      .select("member_id")
      .eq("hangout_id", hangoutId);
    const currentIds = (currentHm ?? []).map((r) => r.member_id as string);
    const currentSet = new Set(currentIds);

    let finalAttendeeIds = currentIds;
    let addedMemberIds: string[] = [];

    if (patch.attendeeIds !== undefined) {
      const uniqueIds = Array.from(new Set(patch.attendeeIds));
      const { data: validMembers } = await this.client
        .from("members")
        .select("id")
        .eq("group_id", group.id)
        .in("id", uniqueIds);
      if (!validMembers || validMembers.length !== uniqueIds.length) {
        return null;
      }
      addedMemberIds = uniqueIds.filter((id) => !currentSet.has(id));
      const toRemove = currentIds.filter((id) => !uniqueIds.includes(id));

      if (addedMemberIds.length > 0) {
        await this.client
          .from("hangout_members")
          .insert(
            addedMemberIds.map((member_id) => ({
              hangout_id: hangoutId,
              member_id,
            })),
          );
      }
      if (toRemove.length > 0) {
        await this.client
          .from("hangout_members")
          .delete()
          .eq("hangout_id", hangoutId)
          .in("member_id", toRemove);
      }
      finalAttendeeIds = uniqueIds;
    }

    return {
      hangout: updatedHangout,
      attendeeIds: finalAttendeeIds,
      addedMemberIds,
    };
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
    if (!isValidUuid(hangoutId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", hangoutId)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return null;

    const priceKip = Math.trunc(input.price_kip);
    const finalPayers: ItemPayer[] =
      input.payers && input.payers.length > 0
        ? input.payers.map((p) => ({
            member_id: p.member_id,
            amount_kip: Math.trunc(p.amount_kip),
          }))
        : [{ member_id: input.paid_by, amount_kip: priceKip }];
    const payerSum = finalPayers.reduce((acc, p) => acc + p.amount_kip, 0);
    if (payerSum !== priceKip) return null;
    const primaryPaidBy = finalPayers[0].member_id;

    const uniqueSharers = Array.from(new Set(input.sharer_ids));
    const checkMemberIds = Array.from(
      new Set([
        ...finalPayers.map((p) => p.member_id),
        ...uniqueSharers,
        ...(input.actor_member_id ? [input.actor_member_id] : []),
      ]),
    );
    const { data: validMembers } = await this.client
      .from("members")
      .select("id")
      .eq("group_id", group.id)
      .in("id", checkMemberIds);
    if (!validMembers || validMembers.length !== checkMemberIds.length) {
      return null;
    }

    const now = new Date().toISOString();
    const { data: item, error } = await this.client
      .from("items")
      .insert({
        hangout_id: hangoutId,
        name: input.name.trim(),
        price_kip: priceKip,
        paid_by: primaryPaidBy,
        created_by: input.actor_member_id ?? null,
        updated_by: input.actor_member_id ?? null,
        updated_at: now,
      })
      .select("*")
      .single();
    if (error || !item) throw new Error(error?.message || "Failed to create item");

    const [{ error: shareErr }, { error: payerErr }] = await Promise.all([
      this.client
        .from("item_shares")
        .insert(uniqueSharers.map((member_id) => ({ item_id: item.id, member_id }))),
      this.client.from("item_payers").insert(
        finalPayers.map((p) => ({
          item_id: item.id,
          member_id: p.member_id,
          amount_kip: p.amount_kip,
        })),
      ),
    ]);
    if (shareErr) throw new Error(shareErr.message);
    if (payerErr) throw new Error(payerErr.message);

    await this.syncHangoutStatusAfterChange(hangoutId, group.id);

    return {
      id: item.id as string,
      hangout_id: item.hangout_id as string,
      name: item.name as string,
      price_kip: Number(item.price_kip),
      paid_by: item.paid_by as string,
      payers: finalPayers,
      created_by: (item.created_by as string | null) ?? null,
      updated_by: (item.updated_by as string | null) ?? null,
      created_at: item.created_at as string,
      updated_at: item.updated_at as string,
      deleted_at: null,
      sharer_ids: uniqueSharers,
    };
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
    if (!isValidUuid(itemId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: existing } = await this.client
      .from("items")
      .select("*")
      .eq("id", itemId)
      .maybeSingle();
    if (!existing) return null;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", existing.hangout_id)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return null;

    const checkMemberIds = new Set<string>();
    if (patch.paid_by) checkMemberIds.add(patch.paid_by);
    if (patch.payers) patch.payers.forEach((p) => checkMemberIds.add(p.member_id));
    if (patch.actor_member_id) checkMemberIds.add(patch.actor_member_id);
    if (patch.sharer_ids) patch.sharer_ids.forEach((id) => checkMemberIds.add(id));

    if (checkMemberIds.size > 0) {
      const ids = Array.from(checkMemberIds);
      const { data: validMembers } = await this.client
        .from("members")
        .select("id")
        .eq("group_id", group.id)
        .in("id", ids);
      if (!validMembers || validMembers.length !== ids.length) return null;
    }

    const nextPrice =
      patch.price_kip !== undefined
        ? Math.trunc(patch.price_kip)
        : Number(existing.price_kip);

    if (patch.payers && patch.payers.length > 0) {
      const sum = patch.payers.reduce(
        (acc, p) => acc + Math.trunc(p.amount_kip),
        0,
      );
      if (sum !== nextPrice) return null;
    } else if (patch.price_kip !== undefined && patch.paid_by === undefined) {
      const { data: existingPayers } = await this.client
        .from("item_payers")
        .select("member_id")
        .eq("item_id", itemId);
      if ((existingPayers ?? []).length > 1) return null;
    }

    const updateObj: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.name !== undefined) updateObj.name = patch.name.trim();
    if (patch.price_kip !== undefined) updateObj.price_kip = nextPrice;
    if (patch.payers && patch.payers.length > 0) {
      updateObj.paid_by = patch.payers[0].member_id;
    } else if (patch.paid_by !== undefined) {
      updateObj.paid_by = patch.paid_by;
    }
    if (patch.actor_member_id !== undefined) updateObj.updated_by = patch.actor_member_id;
    if (patch.restore) updateObj.deleted_at = null;

    const { data: updated, error } = await this.client
      .from("items")
      .update(updateObj)
      .eq("id", itemId)
      .select("*")
      .single();
    if (error || !updated) throw new Error(error?.message || "Failed to update item");

    let finalPayers: ItemPayer[];
    if (patch.payers && patch.payers.length > 0) {
      finalPayers = patch.payers.map((p) => ({
        member_id: p.member_id,
        amount_kip: Math.trunc(p.amount_kip),
      }));
      await this.client.from("item_payers").delete().eq("item_id", itemId);
      await this.client.from("item_payers").insert(
        finalPayers.map((p) => ({
          item_id: itemId,
          member_id: p.member_id,
          amount_kip: p.amount_kip,
        })),
      );
    } else if (patch.paid_by !== undefined) {
      finalPayers = [{ member_id: patch.paid_by, amount_kip: nextPrice }];
      await this.client.from("item_payers").delete().eq("item_id", itemId);
      await this.client.from("item_payers").insert({
        item_id: itemId,
        member_id: patch.paid_by,
        amount_kip: nextPrice,
      });
    } else {
      const { data: payerRows } = await this.client
        .from("item_payers")
        .select("member_id, amount_kip")
        .eq("item_id", itemId);
      if ((payerRows ?? []).length === 1 && patch.price_kip !== undefined) {
        const singleMember = payerRows![0].member_id as string;
        await this.client
          .from("item_payers")
          .update({ amount_kip: nextPrice })
          .eq("item_id", itemId)
          .eq("member_id", singleMember);
        finalPayers = [{ member_id: singleMember, amount_kip: nextPrice }];
      } else if (payerRows && payerRows.length > 0) {
        finalPayers = payerRows.map((p) => ({
          member_id: p.member_id as string,
          amount_kip: Number(p.amount_kip),
        }));
      } else {
        finalPayers = [{ member_id: updated.paid_by as string, amount_kip: nextPrice }];
      }
    }

    let finalSharerIds: string[];
    if (patch.sharer_ids !== undefined) {
      finalSharerIds = Array.from(new Set(patch.sharer_ids));
      await this.client.from("item_shares").delete().eq("item_id", itemId);
      await this.client
        .from("item_shares")
        .insert(finalSharerIds.map((member_id) => ({ item_id: itemId, member_id })));
    } else {
      const { data: shareRows } = await this.client
        .from("item_shares")
        .select("member_id")
        .eq("item_id", itemId);
      finalSharerIds = (shareRows ?? []).map((r) => r.member_id as string);
    }

    await this.syncHangoutStatusAfterChange(existing.hangout_id as string, group.id);

    return {
      id: updated.id as string,
      hangout_id: updated.hangout_id as string,
      name: updated.name as string,
      price_kip: Number(updated.price_kip),
      paid_by: updated.paid_by as string,
      payers: finalPayers,
      created_by: (updated.created_by as string | null) ?? null,
      updated_by: (updated.updated_by as string | null) ?? null,
      created_at: updated.created_at as string,
      updated_at: updated.updated_at as string,
      deleted_at: (updated.deleted_at as string | null) ?? null,
      sharer_ids: finalSharerIds,
    };
  }

  async deleteItem(token: string, itemId: string): Promise<ItemRecord | null> {
    if (!isValidUuid(itemId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: existing } = await this.client
      .from("items")
      .select("*")
      .eq("id", itemId)
      .maybeSingle();
    if (!existing) return null;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", existing.hangout_id)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return null;

    const now = new Date().toISOString();
    const { data: updated, error } = await this.client
      .from("items")
      .update({ deleted_at: now, updated_at: now })
      .eq("id", itemId)
      .select("*")
      .single();
    if (error || !updated) throw new Error(error?.message || "Failed to delete item");

    const { data: shareRows } = await this.client
      .from("item_shares")
      .select("member_id")
      .eq("item_id", itemId);

    await this.syncHangoutStatusAfterChange(existing.hangout_id as string, group.id);

    return {
      id: updated.id as string,
      hangout_id: updated.hangout_id as string,
      name: updated.name as string,
      price_kip: Number(updated.price_kip),
      paid_by: updated.paid_by as string,
      created_by: (updated.created_by as string | null) ?? null,
      updated_by: (updated.updated_by as string | null) ?? null,
      created_at: updated.created_at as string,
      updated_at: updated.updated_at as string,
      deleted_at: (updated.deleted_at as string | null) ?? null,
      sharer_ids: (shareRows ?? []).map((r) => r.member_id as string),
    };
  }

  async createReceipt(
    token: string,
    hangoutId: string,
    fileBuffer: Buffer,
    mimeType: string,
    ext: string,
    uploadedBy?: string | null,
  ): Promise<ReceiptView | null> {
    if (!isValidUuid(hangoutId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", hangoutId)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return null;

    if (uploadedBy) {
      const { data: member } = await this.client
        .from("members")
        .select("id")
        .eq("id", uploadedBy)
        .eq("group_id", group.id)
        .maybeSingle();
      if (!member) return null;
    }

    const path = `${group.id}/receipts/${hangoutId}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}.${ext}`;
    const { error: uploadErr } = await this.client.storage
      .from(this.bucket)
      .upload(path, fileBuffer, { contentType: mimeType, upsert: false });
    if (uploadErr) throw new Error(uploadErr.message);

    const { data: receipt, error: dbErr } = await this.client
      .from("receipts")
      .insert({
        hangout_id: hangoutId,
        file_path: path,
        uploaded_by: uploadedBy ?? null,
      })
      .select("*")
      .single();
    if (dbErr || !receipt) throw new Error(dbErr?.message || "Failed to save receipt");

    const url = (await this.signUrl(path)) ?? "";
    return { ...(receipt as ReceiptRecord), url };
  }

  async deleteReceipt(token: string, receiptId: string): Promise<boolean> {
    if (!isValidUuid(receiptId)) return false;
    const group = await this.getGroupByToken(token);
    if (!group) return false;

    const { data: receipt } = await this.client
      .from("receipts")
      .select("*")
      .eq("id", receiptId)
      .maybeSingle();
    if (!receipt) return false;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", receipt.hangout_id)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return false;

    const { error } = await this.client
      .from("receipts")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", receiptId);
    if (error) throw new Error(error.message);
    return true;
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
    if (!isValidUuid(hangoutId)) return null;
    const group = await this.getGroupByToken(token);
    if (!group) return null;

    const loaded = await this.loadHangoutCalculation(hangoutId, group.id);
    if (!loaded) return null;

    const match = loaded.calculation.transfers.find(
      (t) =>
        t.fromMemberId === input.from_member && t.toMemberId === input.to_member,
    );
    if (!match) {
      return "CONFLICT";
    }

    const { data: payment, error } = await this.client
      .from("payments")
      .insert({
        hangout_id: hangoutId,
        from_member: match.fromMemberId,
        to_member: match.toMemberId,
        amount_kip: match.amountKip,
        cleared_kip: match.clearedKip,
      })
      .select("*")
      .single();
    if (error || !payment) throw new Error(error?.message || "Failed to save payment");

    await this.syncHangoutStatusAfterChange(hangoutId, group.id);

    return {
      id: payment.id as string,
      hangout_id: payment.hangout_id as string,
      from_member: payment.from_member as string,
      to_member: payment.to_member as string,
      amount_kip: Number(payment.amount_kip),
      cleared_kip: Number(payment.cleared_kip),
      created_at: payment.created_at as string,
      deleted_at: null,
    };
  }

  async deletePayment(token: string, paymentId: string): Promise<boolean> {
    if (!isValidUuid(paymentId)) return false;
    const group = await this.getGroupByToken(token);
    if (!group) return false;

    const { data: payment } = await this.client
      .from("payments")
      .select("*")
      .eq("id", paymentId)
      .maybeSingle();
    if (!payment) return false;

    const { data: hangout } = await this.client
      .from("hangouts")
      .select("id")
      .eq("id", payment.hangout_id)
      .eq("group_id", group.id)
      .maybeSingle();
    if (!hangout) return false;

    const { error } = await this.client
      .from("payments")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", paymentId);
    if (error) throw new Error(error.message);

    await this.syncHangoutStatusAfterChange(payment.hangout_id as string, group.id);
    return true;
  }
}
