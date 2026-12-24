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

export const createItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  price_kip: z.number().int().positive().max(100_000_000_000),
  paid_by: z.string().uuid(),
  sharer_ids: z.array(z.string().uuid()).min(1).max(50),
  actor_member_id: z.string().uuid().nullable().optional(),
});

export const updateItemSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    price_kip: z.number().int().positive().max(100_000_000_000).optional(),
    paid_by: z.string().uuid().optional(),
    sharer_ids: z.array(z.string().uuid()).min(1).max(50).optional(),
    actor_member_id: z.string().uuid().nullable().optional(),
    restore: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.name !== undefined ||
      v.price_kip !== undefined ||
      v.paid_by !== undefined ||
      v.sharer_ids !== undefined ||
      v.restore !== undefined,
    { message: "Nothing to update" },
  );

export const createPaymentSchema = z.object({
  from_member: z.string().uuid(),
  to_member: z.string().uuid(),
  amount_kip: z.number().int().min(0).optional(),
  cleared_kip: z.number().int().positive().optional(),
});
