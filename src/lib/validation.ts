import { z } from "zod";

export const createGroupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  members: z.array(z.string().trim().min(1).max(60)).min(1).max(50),
});

export const createMemberSchema = z.object({
  name: z.string().trim().min(1).max(60),
});

export const updateMemberSchema = z
  .object({
    name: z.string().trim().min(1).max(60).optional(),
    hidden: z.boolean().optional(),
  })
  .refine((v) => v.name !== undefined || v.hidden !== undefined, {
    message: "Nothing to update",
  });

export const createHangoutSchema = z.object({
  title: z.string().trim().min(1).max(100),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  attendeeIds: z.array(z.string().uuid()).min(1).max(50),
});

export const updateHangoutSchema = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional(),
    status: z.enum(["open", "settled"]).optional(),
    attendeeIds: z.array(z.string().uuid()).min(1).max(50).optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.date !== undefined ||
      v.status !== undefined ||
      v.attendeeIds !== undefined,
    { message: "Nothing to update" },
  );

export const itemPayerSchema = z.object({
  member_id: z.string().uuid(),
  amount_kip: z.number().int().positive().max(100_000_000_000),
});

export const createItemSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    price_kip: z.number().int().positive().max(100_000_000_000),
    paid_by: z.string().uuid(),
    payers: z.array(itemPayerSchema).min(1).max(50).optional(),
    sharer_ids: z.array(z.string().uuid()).min(1).max(50),
    actor_member_id: z.string().uuid().nullable().optional(),
  })
  .refine(
    (v) => {
      if (!v.payers || v.payers.length === 0) return true;
      const seen = new Set<string>();
      let sum = 0;
      for (const p of v.payers) {
        if (seen.has(p.member_id)) return false;
        seen.add(p.member_id);
        sum += p.amount_kip;
      }
      return sum === v.price_kip;
    },
    { message: "Payer amounts must be unique and sum to price_kip" },
  );

export const updateItemSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    price_kip: z.number().int().positive().max(100_000_000_000).optional(),
    paid_by: z.string().uuid().optional(),
    payers: z.array(itemPayerSchema).min(1).max(50).optional(),
    sharer_ids: z.array(z.string().uuid()).min(1).max(50).optional(),
    actor_member_id: z.string().uuid().nullable().optional(),
    restore: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.price_kip !== undefined ||
      v.paid_by !== undefined ||
      v.payers !== undefined ||
      v.sharer_ids !== undefined ||
      v.restore !== undefined,
    { message: "Nothing to update" },
  )
  .refine(
    (v) => {
      if (!v.payers || v.payers.length === 0) return true;
      const seen = new Set<string>();
      let sum = 0;
      for (const p of v.payers) {
        if (seen.has(p.member_id)) return false;
        seen.add(p.member_id);
        sum += p.amount_kip;
      }
      if (v.price_kip !== undefined && sum !== v.price_kip) return false;
      return true;
    },
    { message: "Payer amounts must be unique and sum to price_kip" },
  );

export const createPaymentSchema = z.object({
  from_member: z.string().uuid(),
  to_member: z.string().uuid(),
  amount_kip: z.number().int().min(0).optional(),
  cleared_kip: z.number().int().positive().optional(),
});
