import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateHangoutSummary,
  roundDownToThousand,
  splitItemPrice,
} from "./calc.ts";

const ann = { id: "m-ann", created_at: "2026-12-01T10:00:00.000Z" };
const boss = { id: "m-boss", created_at: "2026-12-01T10:01:00.000Z" };
const chai = { id: "m-chai", created_at: "2026-12-01T10:02:00.000Z" };
const da = { id: "m-da", created_at: "2026-12-01T10:03:00.000Z" };

test("worked example gives exactly: Boss pays Ann 90,000 LAK", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss, chai],
    attendeeIds: [ann.id, boss.id, chai.id],
    items: [
      {
        id: "i-1",
        name: "Pizza",
        price_kip: 150000,
        paid_by: ann.id,
        sharer_ids: [ann.id, boss.id, chai.id],
      },
      {
        id: "i-2",
        name: "Pepsi",
        price_kip: 15000,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
      {
        id: "i-3",
        name: "Snacks",
        price_kip: 75000,
        paid_by: chai.id,
        sharer_ids: [ann.id, boss.id, chai.id],
      },
    ],
    payments: [],
  });

  assert.equal(result.totalKip, 240000);
  assert.equal(result.totalBalanceCheck, 0);

  const byId = new Map(result.balances.map((b) => [b.memberId, b]));
  assert.deepEqual(
    {
      paid: byId.get(ann.id)?.paidKip,
      share: byId.get(ann.id)?.shareKip,
      balance: byId.get(ann.id)?.balanceKip,
    },
    { paid: 165000, share: 75000, balance: 90000 },
  );
  assert.deepEqual(
    {
      paid: byId.get(boss.id)?.paidKip,
      share: byId.get(boss.id)?.shareKip,
      balance: byId.get(boss.id)?.balanceKip,
    },
    { paid: 0, share: 90000, balance: -90000 },
  );
  assert.deepEqual(
    {
      paid: byId.get(chai.id)?.paidKip,
      share: byId.get(chai.id)?.shareKip,
      balance: byId.get(chai.id)?.balanceKip,
    },
    { paid: 75000, share: 75000, balance: 0 },
  );

  assert.equal(result.transfers.length, 1);
  assert.deepEqual(result.transfers[0], {
    fromMemberId: boss.id,
    toMemberId: ann.id,
    amountKip: 90000,
    clearedKip: 90000,
    roundingDiffKip: 0,
  });
});

test("after Boss's transfer is marked paid, all balances are 0", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss, chai],
    attendeeIds: [ann.id, boss.id, chai.id],
    items: [
      {
        id: "i-1",
        name: "Pizza",
        price_kip: 150000,
        paid_by: ann.id,
        sharer_ids: [ann.id, boss.id, chai.id],
      },
      {
        id: "i-2",
        name: "Pepsi",
        price_kip: 15000,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
      {
        id: "i-3",
        name: "Snacks",
        price_kip: 75000,
        paid_by: chai.id,
        sharer_ids: [ann.id, boss.id, chai.id],
      },
    ],
    payments: [
      {
        from_member: boss.id,
        to_member: ann.id,
        amount_kip: 90000,
        cleared_kip: 90000,
      },
    ],
  });

  assert.equal(result.totalBalanceCheck, 0);
  assert.equal(result.transfers.length, 0);
  assert.equal(result.allSettled, true);
  for (const b of result.balances) {
    assert.equal(b.balanceKip, 0);
  }
});

test("100,000 LAK paid by one person and split three ways shows two transfers of 33,000 LAK", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss, chai],
    items: [
      {
        id: "i-1",
        name: "Shared dinner",
        price_kip: 100000,
        paid_by: ann.id,
        sharer_ids: [chai.id, ann.id, boss.id], // deliberately shuffled
      },
    ],
    payments: [],
  });

  assert.equal(result.totalBalanceCheck, 0);
  const byId = new Map(result.balances.map((b) => [b.memberId, b]));
  // Leftover 1 kip goes to Ann (first in member-creation order)
  assert.equal(byId.get(ann.id)?.shareKip, 33334);
  assert.equal(byId.get(boss.id)?.shareKip, 33333);
  assert.equal(byId.get(chai.id)?.shareKip, 33333);

  assert.equal(result.transfers.length, 2);
  assert.deepEqual(result.transfers[0], {
    fromMemberId: boss.id,
    toMemberId: ann.id,
    amountKip: 33000,
    clearedKip: 33333,
    roundingDiffKip: 333,
  });
  assert.deepEqual(result.transfers[1], {
    fromMemberId: chai.id,
    toMemberId: ann.id,
    amountKip: 33000,
    clearedKip: 33333,
    roundingDiffKip: 333,
  });
});

test("exact debt of 121,565 LAK shows as 121,000 LAK transfer and marking it paid leaves nothing owing", () => {
  const before = calculateHangoutSummary({
    members: [ann, boss],
    items: [
      {
        id: "i-1",
        name: "Big bill",
        price_kip: 121565,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
    ],
    payments: [],
  });

  assert.equal(before.transfers.length, 1);
  assert.equal(before.transfers[0].amountKip, 121000);
  assert.equal(before.transfers[0].clearedKip, 121565);
  assert.equal(before.transfers[0].roundingDiffKip, 565);

  const after = calculateHangoutSummary({
    members: [ann, boss],
    items: [
      {
        id: "i-1",
        name: "Big bill",
        price_kip: 121565,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
    ],
    payments: [
      {
        from_member: boss.id,
        to_member: ann.id,
        amount_kip: before.transfers[0].amountKip,
        cleared_kip: before.transfers[0].clearedKip,
      },
    ],
  });

  assert.equal(after.transfers.length, 0);
  assert.equal(after.allSettled, true);
  assert.equal(after.totalBalanceCheck, 0);
  for (const b of after.balances) {
    assert.equal(b.balanceKip, 0);
  }
});

test("solo item paid by its only sharer changes nobody's balance", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss, chai],
    items: [
      {
        id: "i-solo",
        name: "Own coffee",
        price_kip: 25000,
        paid_by: boss.id,
        sharer_ids: [boss.id],
      },
    ],
    payments: [],
  });

  assert.equal(result.totalKip, 25000);
  assert.equal(result.transfers.length, 0);
  assert.equal(result.allSettled, true);
  for (const b of result.balances) {
    assert.equal(b.balanceKip, 0);
  }
});

test("transfer that rounds down to 0 is hidden", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss],
    items: [
      {
        id: "i-tiny",
        name: "Gum",
        price_kip: 999,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
    ],
    payments: [],
  });

  assert.equal(roundDownToThousand(999), 0);
  assert.equal(result.transfers.length, 0);
  assert.equal(result.allSettled, true);
});

test("soft-deleted items and payments are excluded from calculations", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss],
    items: [
      {
        id: "i-live",
        name: "Coffee",
        price_kip: 30000,
        paid_by: ann.id,
        sharer_ids: [boss.id],
      },
      {
        id: "i-deleted",
        name: "Mistake",
        price_kip: 500000,
        paid_by: boss.id,
        sharer_ids: [ann.id],
        deleted_at: "2026-12-01T11:00:00.000Z",
      },
    ],
    payments: [
      {
        from_member: boss.id,
        to_member: ann.id,
        amount_kip: 30000,
        cleared_kip: 30000,
        deleted_at: "2026-12-01T12:00:00.000Z",
      },
    ],
  });

  assert.equal(result.totalKip, 30000);
  assert.equal(result.itemCount, 1);
  assert.equal(result.transfers.length, 1);
  assert.equal(result.transfers[0].amountKip, 30000);
});

test("splitItemPrice assigns remainder kip in member creation order", () => {
  const split = splitItemPrice(10, [ann.id, boss.id, chai.id, da.id]);
  assert.equal(split.get(ann.id), 3);
  assert.equal(split.get(boss.id), 3);
  assert.equal(split.get(chai.id), 2);
  assert.equal(split.get(da.id), 2);
});

test("multi-payer item with custom amounts credits each payer accurately", () => {
  const result = calculateHangoutSummary({
    members: [ann, boss, chai, da],
    attendeeIds: [ann.id, boss.id, chai.id, da.id],
    items: [
      {
        id: "i-multi",
        name: "Shopping cart",
        price_kip: 200000,
        paid_by: ann.id,
        payers: [
          { member_id: ann.id, amount_kip: 120000 },
          { member_id: boss.id, amount_kip: 80000 },
        ],
        sharer_ids: [ann.id, boss.id, chai.id, da.id],
      },
    ],
    payments: [],
  });

  assert.equal(result.totalKip, 200000);
  assert.equal(result.totalBalanceCheck, 0);

  const byId = new Map(result.balances.map((b) => [b.memberId, b]));
  assert.equal(byId.get(ann.id)?.paidKip, 120000);
  assert.equal(byId.get(ann.id)?.shareKip, 50000);
  assert.equal(byId.get(ann.id)?.balanceKip, 70000);

  assert.equal(byId.get(boss.id)?.paidKip, 80000);
  assert.equal(byId.get(boss.id)?.shareKip, 50000);
  assert.equal(byId.get(boss.id)?.balanceKip, 30000);

  assert.equal(byId.get(chai.id)?.paidKip, 0);
  assert.equal(byId.get(chai.id)?.shareKip, 50000);
  assert.equal(byId.get(chai.id)?.balanceKip, -50000);

  assert.equal(byId.get(da.id)?.paidKip, 0);
  assert.equal(byId.get(da.id)?.shareKip, 50000);
  assert.equal(byId.get(da.id)?.balanceKip, -50000);

  // Greedy: Chai pays Ann 50k; Da pays Ann 20k and Boss 30k
  assert.equal(result.transfers.length, 3);
  assert.deepEqual(result.transfers, [
    {
      fromMemberId: chai.id,
      toMemberId: ann.id,
      amountKip: 50000,
      clearedKip: 50000,
      roundingDiffKip: 0,
    },
    {
      fromMemberId: da.id,
      toMemberId: boss.id,
      amountKip: 30000,
      clearedKip: 30000,
      roundingDiffKip: 0,
    },
    {
      fromMemberId: da.id,
      toMemberId: ann.id,
      amountKip: 20000,
      clearedKip: 20000,
      roundingDiffKip: 0,
    },
  ]);

  const settled = calculateHangoutSummary({
    members: [ann, boss, chai, da],
    attendeeIds: [ann.id, boss.id, chai.id, da.id],
    items: [
      {
        id: "i-multi",
        name: "Shopping cart",
        price_kip: 200000,
        paid_by: ann.id,
        payers: [
          { member_id: ann.id, amount_kip: 120000 },
          { member_id: boss.id, amount_kip: 80000 },
        ],
        sharer_ids: [ann.id, boss.id, chai.id, da.id],
      },
    ],
    payments: result.transfers.map((tr) => ({
      from_member: tr.fromMemberId,
      to_member: tr.toMemberId,
      amount_kip: tr.amountKip,
      cleared_kip: tr.clearedKip,
    })),
  });
  assert.equal(settled.allSettled, true);
  assert.equal(settled.totalBalanceCheck, 0);
  for (const b of settled.balances) {
    assert.equal(b.balanceKip, 0);
  }
});
