import type {
  HangoutCalculationResult,
  ItemBreakdownEntry,
  MemberBalance,
  TransferSuggestion,
} from "./types.ts";

export interface CalcMemberInput {
  id: string;
  created_at: string;
}

export interface CalcItemInput {
  id: string;
  name: string;
  price_kip: number;
  paid_by: string;
  payers?: Array<{ member_id: string; amount_kip: number }>;
  sharer_ids: string[];
  deleted_at?: string | null;
}

export interface CalcPaymentInput {
  id?: string;
  from_member: string;
  to_member: string;
  amount_kip: number;
  cleared_kip: number;
  deleted_at?: string | null;
}

export function assertWholeKip(value: number, label: string): number {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new Error(`${label} must be an integer kip amount`);
  }
  return value;
}

/**
 * Round a non-negative integer kip amount down to the nearest multiple of 1,000.
 * Example: 121,565 -> 121,000; 999 -> 0; 90,000 -> 90,000.
 */
export function roundDownToThousand(amountKip: number): number {
  const safe = assertWholeKip(amountKip, "amountKip");
  if (safe <= 0) return 0;
  return Math.floor(safe / 1000) * 1000;
}

/**
 * Compare two members in deterministic creation order (created_at asc, id asc).
 */
export function sortMembersByCreationOrder<T extends CalcMemberInput>(
  members: T[],
): T[] {
  return [...members].sort((a, b) => {
    const timeDiff =
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (timeDiff !== 0 && !Number.isNaN(timeDiff)) {
      return timeDiff;
    }
    if (a.created_at !== b.created_at) {
      return a.created_at < b.created_at ? -1 : 1;
    }
    if (a.id === b.id) return 0;
    return a.id < b.id ? -1 : 1;
  });
}

/**
 * Split an integer price equally among sharers.
 * Leftover kip are distributed +1 each to sharers in member-creation order.
 */
export function splitItemPrice(
  priceKip: number,
  sharerIdsInCreationOrder: string[],
): Map<string, number> {
  const price = assertWholeKip(priceKip, "priceKip");
  if (price <= 0) {
    throw new Error("priceKip must be greater than 0");
  }
  const uniqueSharers: string[] = [];
  const seen = new Set<string>();
  for (const id of sharerIdsInCreationOrder) {
    if (!seen.has(id)) {
      seen.add(id);
      uniqueSharers.push(id);
    }
  }
  if (uniqueSharers.length === 0) {
    throw new Error("Item must have at least one sharer");
  }

  const base = Math.floor(price / uniqueSharers.length);
  const remainder = price % uniqueSharers.length;
  const result = new Map<string, number>();

  for (let i = 0; i < uniqueSharers.length; i++) {
    result.set(uniqueSharers[i], base + (i < remainder ? 1 : 0));
  }

  return result;
}

/**
 * Pure calculation engine for a single hangout.
 * Computes paid, share, balance (including cleared payments), item breakdowns,
 * and greedy min-cash-flow transfers rounded down to 1,000 kip.
 *
 * Balances are always derived on read and never stored.
 */
export function calculateHangoutSummary(params: {
  members: CalcMemberInput[];
  attendeeIds?: string[];
  items: CalcItemInput[];
  payments: CalcPaymentInput[];
}): HangoutCalculationResult {
  const orderedMembers = sortMembersByCreationOrder(params.members);
  const orderIndex = new Map<string, number>();
  orderedMembers.forEach((m, idx) => orderIndex.set(m.id, idx));

  const attendeeSet = new Set(params.attendeeIds ?? []);
  const activeItems = params.items.filter((item) => !item.deleted_at);
  const activePayments = params.payments.filter((payment) => !payment.deleted_at);

  const paidByMember = new Map<string, number>();
  const shareByMember = new Map<string, number>();
  const clearedSentByMember = new Map<string, number>();
  const clearedReceivedByMember = new Map<string, number>();
  const breakdownByMember = new Map<string, ItemBreakdownEntry[]>();
  const involvedIds = new Set<string>(attendeeSet);

  for (const member of orderedMembers) {
    paidByMember.set(member.id, 0);
    shareByMember.set(member.id, 0);
    clearedSentByMember.set(member.id, 0);
    clearedReceivedByMember.set(member.id, 0);
    breakdownByMember.set(member.id, []);
  }

  const ensureMember = (id: string) => {
    if (!paidByMember.has(id)) {
      paidByMember.set(id, 0);
      shareByMember.set(id, 0);
      clearedSentByMember.set(id, 0);
      clearedReceivedByMember.set(id, 0);
      breakdownByMember.set(id, []);
      orderIndex.set(id, orderIndex.size);
    }
    involvedIds.add(id);
  };

  let totalKip = 0;

  for (const item of activeItems) {
    const price = assertWholeKip(item.price_kip, `item(${item.id}).price_kip`);
    if (price <= 0 || item.sharer_ids.length === 0) {
      continue;
    }

    totalKip += price;

    if (item.payers && item.payers.length > 0) {
      let payerSum = 0;
      for (const payer of item.payers) {
        const amt = assertWholeKip(
          payer.amount_kip,
          `item(${item.id}).payer(${payer.member_id}).amount_kip`,
        );
        if (amt <= 0) continue;
        ensureMember(payer.member_id);
        paidByMember.set(
          payer.member_id,
          (paidByMember.get(payer.member_id) ?? 0) + amt,
        );
        payerSum += amt;
      }
      if (payerSum !== price) {
        throw new Error(
          `item(${item.id}) payer amounts (${payerSum}) must equal price_kip (${price})`,
        );
      }
    } else {
      ensureMember(item.paid_by);
      paidByMember.set(item.paid_by, (paidByMember.get(item.paid_by) ?? 0) + price);
    }

    // Ensure any unexpected sharer ID is tracked, then sort in member-creation order
    const uniqueSharerIds = Array.from(new Set(item.sharer_ids));
    for (const sid of uniqueSharerIds) {
      ensureMember(sid);
    }
    uniqueSharerIds.sort(
      (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0),
    );

    const splits = splitItemPrice(price, uniqueSharerIds);
    for (const [sharerId, shareKip] of splits.entries()) {
      shareByMember.set(sharerId, (shareByMember.get(sharerId) ?? 0) + shareKip);
      breakdownByMember.get(sharerId)!.push({
        itemId: item.id,
        itemName: item.name,
        priceKip: price,
        paidBy: item.paid_by,
        shareKip,
        sharerCount: uniqueSharerIds.length,
      });
    }
  }

  for (const payment of activePayments) {
    const cleared = assertWholeKip(payment.cleared_kip, "payment.cleared_kip");
    if (cleared <= 0) continue;
    ensureMember(payment.from_member);
    ensureMember(payment.to_member);

    clearedSentByMember.set(
      payment.from_member,
      (clearedSentByMember.get(payment.from_member) ?? 0) + cleared,
    );
    clearedReceivedByMember.set(
      payment.to_member,
      (clearedReceivedByMember.get(payment.to_member) ?? 0) + cleared,
    );
  }

  // Decide which member IDs appear in balances output (creation order)
  const targetMemberIds =
    params.attendeeIds !== undefined
      ? Array.from(involvedIds)
      : orderedMembers.map((m) => m.id);

  // Include any member present in maps even if missing from orderedMembers
  for (const id of involvedIds) {
    if (!targetMemberIds.includes(id)) {
      targetMemberIds.push(id);
    }
  }

  targetMemberIds.sort(
    (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0),
  );

  const balances: MemberBalance[] = [];
  const workingBalance = new Map<string, number>();
  let totalBalanceCheck = 0;

  // Compute exact balances across ALL known members to ensure zero-sum transfers
  for (const [id] of paidByMember.entries()) {
    const paidKip = paidByMember.get(id) ?? 0;
    const shareKip = shareByMember.get(id) ?? 0;
    const clearedSentKip = clearedSentByMember.get(id) ?? 0;
    const clearedReceivedKip = clearedReceivedByMember.get(id) ?? 0;
    const balanceKip = paidKip - shareKip + clearedSentKip - clearedReceivedKip;
    workingBalance.set(id, balanceKip);
    totalBalanceCheck += balanceKip;
  }

  for (const id of targetMemberIds) {
    const paidKip = paidByMember.get(id) ?? 0;
    const shareKip = shareByMember.get(id) ?? 0;
    const clearedSentKip = clearedSentByMember.get(id) ?? 0;
    const clearedReceivedKip = clearedReceivedByMember.get(id) ?? 0;
    const rawBalanceKip = paidKip - shareKip;
    const balanceKip = rawBalanceKip + clearedSentKip - clearedReceivedKip;

    balances.push({
      memberId: id,
      paidKip,
      shareKip,
      clearedSentKip,
      clearedReceivedKip,
      rawBalanceKip,
      balanceKip,
      items: breakdownByMember.get(id) ?? [],
    });
  }

  // Greedy matching: largest debtor with largest creditor, tie-break by creation order
  const transfers: TransferSuggestion[] = [];
  const allMemberIds = Array.from(workingBalance.keys()).sort(
    (a, b) => (orderIndex.get(a) ?? 0) - (orderIndex.get(b) ?? 0),
  );

  const maxIterations = allMemberIds.length * allMemberIds.length + 10;
  for (let iter = 0; iter < maxIterations; iter++) {
    let debtorId: string | null = null;
    let debtorVal = 0;
    let creditorId: string | null = null;
    let creditorVal = 0;

    for (const id of allMemberIds) {
      const val = workingBalance.get(id) ?? 0;
      if (val < debtorVal) {
        debtorVal = val;
        debtorId = id;
      }
      if (val > creditorVal) {
        creditorVal = val;
        creditorId = id;
      }
    }

    if (!debtorId || !creditorId || debtorVal >= 0 || creditorVal <= 0) {
      break;
    }

    const clearedKip = Math.min(-debtorVal, creditorVal);
    workingBalance.set(debtorId, debtorVal + clearedKip);
    workingBalance.set(creditorId, creditorVal - clearedKip);

    const amountKip = roundDownToThousand(clearedKip);
    if (amountKip > 0) {
      transfers.push({
        fromMemberId: debtorId,
        toMemberId: creditorId,
        amountKip,
        clearedKip,
        roundingDiffKip: clearedKip - amountKip,
      });
    }
  }

  return {
    totalKip,
    itemCount: activeItems.length,
    balances,
    transfers,
    totalBalanceCheck,
    allSettled: transfers.length === 0,
  };
}
