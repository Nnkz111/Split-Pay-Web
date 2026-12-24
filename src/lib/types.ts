export type HangoutStatus = "open" | "settled";

export interface GroupRecord {
  id: string;
  name: string;
  token: string;
  created_at: string;
}

export interface MemberRecord {
  id: string;
  group_id: string;
  name: string;
  hidden: boolean;
  qr_path: string | null;
  qr_updated_at: string | null;
  created_at: string;
}

export interface MemberView extends MemberRecord {
  qr_url: string | null;
  has_history?: boolean;
}

export interface HangoutRecord {
  id: string;
  group_id: string;
  title: string;
  date: string; // YYYY-MM-DD
  status: HangoutStatus;
  created_at: string;
}

export interface HangoutSummaryCard extends HangoutRecord {
  attendee_ids: string[];
  attendee_count: number;
  item_count: number;
  total_kip: number;
  pending_transfer_count: number;
  my_share_by_member: Record<string, number>;
  my_balance_by_member: Record<string, number>;
}

export interface ItemPayer {
  member_id: string;
  amount_kip: number;
}

export interface ItemRecord {
  id: string;
  hangout_id: string;
  name: string;
  price_kip: number;
  paid_by: string;
  payers?: ItemPayer[];
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  sharer_ids: string[];
}

export interface PaymentRecord {
  id: string;
  hangout_id: string;
  from_member: string;
  to_member: string;
  amount_kip: number;
  cleared_kip: number;
  created_at: string;
  deleted_at: string | null;
}

export interface ReceiptRecord {
  id: string;
  hangout_id: string;
  file_path: string;
  uploaded_by: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface ReceiptView extends ReceiptRecord {
  url: string;
}

export interface ItemBreakdownEntry {
  itemId: string;
  itemName: string;
  priceKip: number;
  paidBy: string;
  shareKip: number;
  sharerCount: number;
}

export interface MemberBalance {
  memberId: string;
  paidKip: number;
  shareKip: number;
  clearedSentKip: number;
  clearedReceivedKip: number;
  rawBalanceKip: number;
  balanceKip: number;
  items: ItemBreakdownEntry[];
}

export interface TransferSuggestion {
  fromMemberId: string;
  toMemberId: string;
  amountKip: number; // rounded down to nearest 1,000 kip
  clearedKip: number; // exact kip cleared when marked paid
  roundingDiffKip: number; // clearedKip - amountKip
}

export interface HangoutCalculationResult {
  totalKip: number;
  itemCount: number;
  balances: MemberBalance[];
  transfers: TransferSuggestion[];
  totalBalanceCheck: number;
  allSettled: boolean;
}

export interface GroupDashboardResponse {
  group: GroupRecord;
  members: MemberView[];
  hangouts: HangoutSummaryCard[];
}

export interface HangoutDetailResponse {
  group: GroupRecord;
  hangout: HangoutRecord;
  members: MemberView[];
  attendeeIds: string[];
  items: ItemRecord[];
  payments: PaymentRecord[];
  receipts: ReceiptView[];
  calculation: HangoutCalculationResult;
}
