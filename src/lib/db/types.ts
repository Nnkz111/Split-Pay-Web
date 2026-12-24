import type {
  GroupDashboardResponse,
  GroupRecord,
  HangoutDetailResponse,
  HangoutRecord,
  HangoutStatus,
  ItemPayer,
  ItemRecord,
  MemberRecord,
  MemberView,
  PaymentRecord,
  ReceiptView,
} from "../types";

export interface CreateGroupResult {
  group: GroupRecord;
  members: MemberRecord[];
}

export interface UpdateHangoutResult {
  hangout: HangoutRecord;
  attendeeIds: string[];
  addedMemberIds: string[];
}

export interface DataStore {
  readonly mode: "supabase" | "local";
  keepAlive(): Promise<{ ok: boolean; count: number }>;

  createGroup(name: string, memberNames: string[]): Promise<CreateGroupResult>;
  getGroupByToken(token: string): Promise<GroupRecord | null>;
  getGroupDashboard(token: string): Promise<GroupDashboardResponse | null>;

  addMember(token: string, name: string): Promise<MemberView | null>;
  updateMember(
    token: string,
    memberId: string,
    patch: { name?: string; hidden?: boolean },
  ): Promise<MemberView | null>;

  setMemberQr(
    token: string,
    memberId: string,
    fileBuffer: Buffer,
    mimeType: string,
    ext: string,
  ): Promise<MemberView | null>;
  deleteMemberQr(token: string, memberId: string): Promise<MemberView | null>;

  createHangout(
    token: string,
    input: { title: string; date: string; attendeeIds: string[] },
  ): Promise<HangoutRecord | null>;
  getHangoutDetail(
    token: string,
    hangoutId: string,
  ): Promise<HangoutDetailResponse | null>;
  updateHangout(
    token: string,
    hangoutId: string,
    patch: {
      title?: string;
      date?: string;
      status?: HangoutStatus;
      attendeeIds?: string[];
    },
  ): Promise<UpdateHangoutResult | null>;

  createItem(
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
  ): Promise<ItemRecord | null>;
  updateItem(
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
  ): Promise<ItemRecord | null>;
  deleteItem(token: string, itemId: string): Promise<ItemRecord | null>;

  createReceipt(
    token: string,
    hangoutId: string,
    fileBuffer: Buffer,
    mimeType: string,
    ext: string,
    uploadedBy?: string | null,
  ): Promise<ReceiptView | null>;
  deleteReceipt(token: string, receiptId: string): Promise<boolean>;

  createPayment(
    token: string,
    hangoutId: string,
    input: {
      from_member: string;
      to_member: string;
      amount_kip?: number;
      cleared_kip?: number;
    },
  ): Promise<PaymentRecord | "CONFLICT" | null>;
  deletePayment(token: string, paymentId: string): Promise<boolean>;

  readLocalFile?(filePath: string): Promise<{ buffer: Buffer; mimeType: string } | null>;
}
