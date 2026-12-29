// Command Centre analytics (Weekly Review, Revenue, Collections, Capacity, Quality, Client Health) and Finance.
import { z } from "zod";

// ---------------------------------------------------------------------------
// Shared bits

export type MonthPoint = { month: string; label: string; invoicedPaise: number; collectedPaise: number };
export type HealthRisk = "healthy" | "watch" | "at_risk";

// ---------------------------------------------------------------------------
// Weekly Review

export type WeeklyReviewView = {
  money: {
    revenueThisMonthPaise: number;
    revenueLastMonthPaise: number;
    collectedThisMonthPaise: number;
    outstandingPaise: number;
    byMonth: MonthPoint[];
  } | null;
  /**
   * "full": Founder, Branch Manager and the Sales department; everything, including leads, pipeline, forecast and
   * at-risk clients. "organisation": other Command Centre roles (Finance, CM Lead); the agency's week without those.
   * "department": any other Department Head; every figure is their department's own (clients, tasks, requests, QC).
   */
  scope: "full" | "organisation" | "department";
  activeClients: number;
  /** Full view only; null otherwise. */
  openLeads: number | null;
  /** Shown instead of open leads outside the full view (the department's own in the department view); null in the full view. */
  openTasks: number | null;
  overdueTasks: number;
  slaBreachesThisWeek: number;
  qcPassRate: number | null;
  qcChecksThisWeek: number;
  pipeline: { stage: string; label: string; count: number }[];
  attention: {
    overdueInvoices: { id: string; number: string; client: string; balancePaise: number; daysOverdue: number }[] | null;
    atRiskClients: { id: string; name: string; score: number; reasons: string[] }[];
    blockedTasks: { id: string; title: string; owner: string | null; reason: string | null; deliverableId: string | null }[];
    slaRequests: { id: string; client: string; type: string; description: string; slaDue: string }[];
  };
};

// ---------------------------------------------------------------------------
// Revenue

export const REVENUE_PERIODS = ["month", "quarter", "fy"] as const;
export type RevenuePeriod = (typeof REVENUE_PERIODS)[number];

export type RevenueView = {
  period: RevenuePeriod;
  periodLabel: string;
  invoicedPaise: number; // incl. GST, after credit notes
  revenuePaise: number; // before GST, after credit notes
  collectedPaise: number;
  gstPaise: number;
  creditNotesPaise: number;
  mrrPaise: number;
  activeRetainers: number;
  retainers: { engagementId: string; client: string; service: string; tier: string; pricePaise: number }[];
  byMonth: MonthPoint[];
  byService: { label: string; valuePaise: number }[];
  byClient: { id: string; label: string; valuePaise: number }[];
  split: { label: string; valuePaise: number }[];
};

// ---------------------------------------------------------------------------
// Collections

export type UnpaidInvoiceRow = {
  id: string;
  number: string;
  clientId: string | null;
  client: string;
  kind: string;
  dueDate: string;
  daysOverdue: number;
  totalPaise: number;
  paidPaise: number;
  balancePaise: number;
};

export type CollectionsView = {
  outstandingPaise: number;
  overduePaise: number;
  aging: { label: string; valuePaise: number; count: number }[];
  unpaid: UnpaidInvoiceRow[];
  collectedThisMonthPaise: number;
  avgDaysToPay: number | null;
  canAct: boolean;
};

// ---------------------------------------------------------------------------
// Capacity

export type CapacityPerson = {
  id: string;
  name: string;
  department: string | null;
  openTasks: number;
  dueThisWeek: number;
  overdue: number;
  hoursThisWeek: number;
  utilisation: number; // % of a 45h week
  checkedIn: boolean;
  flag: "overloaded" | "idle" | null;
};

export type CapacityView = {
  weekHours: number;
  overloadAt: number;
  departments: { id: string | null; name: string; people: number; openTasks: number; dueThisWeek: number; overdue: number; hoursThisWeek: number; utilisation: number; checkedIn: number }[];
  people: CapacityPerson[];
};

// ---------------------------------------------------------------------------
// Quality

export type QualityView = {
  checks: number;
  passRate: number | null;
  firstTimeRight: number | null;
  avgRevisionRounds: number | null;
  clientChangeRequests: number;
  byDepartment: { label: string; checks: number; passRate: number }[];
  byFlow: { label: string; checks: number; passRate: number }[];
  topFailures: { label: string; count: number }[];
  trend: { week: string; label: string; checks: number; passRate: number | null }[];
};

// ---------------------------------------------------------------------------
// Client health

export type ClientHealthRow = {
  id: string;
  name: string;
  am: string | null;
  score: number;
  risk: HealthRisk;
  reasons: string[];
  activeEngagements: number;
  overdueInvoices: number;
  lastClientActivityAt: string | null;
};

// ---------------------------------------------------------------------------
// Finance

export const PAYMENT_METHODS = ["bank", "upi", "cash", "cheque"] as const;
export type OfflineMethod = (typeof PAYMENT_METHODS)[number];
export const paymentMethodLabels: Record<string, string> = { bank: "Bank transfer", upi: "UPI", cash: "Cash", cheque: "Cheque", razorpay: "Razorpay", test: "Test payment", tds: "TDS deducted by client" };
export const invoiceKindLabels: Record<string, string> = { first_payment: "First payment", retainer: "Retainer", project_balance: "Project balance", addon: "Add-on", standard: "Standard", quote_advance: "Quotation advance", quote_balance: "Quotation balance" };

/** What finance sees: "overdue" is worked out from the due date, "void" means cancelled. */
export type InvoiceDisplayStatus = "draft" | "issued" | "partially_paid" | "paid" | "overdue" | "void" | "credit_noted";
export const invoiceStatusLabels: Record<InvoiceDisplayStatus, string> = {
  draft: "Draft",
  issued: "Unpaid",
  partially_paid: "Part paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Cancelled",
  credit_noted: "Credited",
};

/** v30: who made or signed an invoice: Founder, Client Manager, Branch Manager, Finance, another team member, or the CRM itself (automatic). */
export const INVOICE_PERSON_ROLES = ["founder", "client_manager", "branch_manager", "finance", "team", "system"] as const;
export type InvoicePersonRole = (typeof INVOICE_PERSON_ROLES)[number];
export const invoicePersonRoleLabels: Record<InvoicePersonRole, string> = {
  founder: "Founder",
  client_manager: "Client Manager",
  branch_manager: "Branch Manager",
  finance: "Finance",
  team: "Team",
  system: "CRM (automatic)",
};
export type InvoicePerson = { id: string | null; name: string; role: InvoicePersonRole };

export type FinanceInvoiceRow = {
  id: string;
  number: string;
  clientId: string | null;
  client: string;
  kind: string;
  status: InvoiceDisplayStatus;
  createdAt: string;
  dueDate: string;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  paidPaise: number;
  creditedPaise: number;
  balancePaise: number;
  /** v30: who created it (null = the CRM made it automatically). */
  createdBy?: InvoicePerson | null;
  /** v30: who signed it (seal + signature), and as whom; null = not signed. */
  signedBy?: InvoicePerson | null;
  /** v30: waiting for a signature before it goes to the client. */
  held?: boolean;
  /** v30: who issued it: the signer, else the creator, else the CRM. */
  issuedBy?: InvoicePerson;
};

/** v30: one person's (or the CRM's) invoices in the list: count, billed, paid, still due and waiting for signature. */
export type InvoicePersonSummary = InvoicePerson & { count: number; totalPaise: number; paidPaise: number; balancePaise: number; waiting: number };

export type FinanceInvoiceList = {
  rows: FinanceInvoiceRow[];
  totals: { count: number; totalPaise: number; paidPaise: number; balancePaise: number };
  clients: { id: string; name: string }[];
  canEdit: boolean;
  /** v30: everyone who issued, created or signed invoices (for the Person filter). */
  people?: InvoicePerson[];
  /** v30: the shown invoices grouped by who issued them. */
  byPerson?: InvoicePersonSummary[];
};

export type PaymentRow = { id: string; invoiceId: string; invoiceNumber: string; client: string; amountPaise: number; method: string; ref: string | null; at: string };
/** Clients timeline: one client's payments by day, and unpaid invoices by due day (IST dates, YYYY-MM-DD). */
export type ClientPaymentDates = {
  /** `editable`: false for online (Razorpay) and test payments, which only the payment gateway changes. */
  paid: { id: string; invoiceId: string; date: string; amountPaise: number; invoiceNumber: string; method: string; ref: string | null; editable: boolean }[];
  due: { invoiceId: string; date: string; balancePaise: number; invoiceNumber: string; overdue: boolean }[];
  /** Founder, Branch Manager, Finance, HR and Client Managers record and correct payments and change due dates here. */
  canEdit: boolean;
  /** The client's invoices: issued (not cancelled) and drafts not yet issued, so an empty list can say why. */
  invoices: { issued: number; drafts: number };
  /** May open the new-invoice form (Finance and Client Managers). */
  canCreateInvoice: boolean;
  /** v85: payments received or due entered by hand, with no invoice behind them (not in invoices, GST or Collections). */
  entries: ClientPaymentEntryRow[];
};
export type ClientPaymentEntryRow = { id: string; kind: "paid" | "due"; date: string; amountPaise: number; method: string | null; ref: string | null; note: string | null; overdue: boolean; by: string | null };
export type CreditNoteRow = { id: string; number: string; invoiceId: string; invoiceNumber: string; client: string; amountPaise: number; gstPaise: number; totalPaise: number; reason: string; createdBy: string | null; createdAt: string };

export type FinanceInvoiceDetail = FinanceInvoiceRow & {
  lines: { label: string; amountPaise: number }[];
  service: string | null;
  payments: PaymentRow[];
  creditNotes: CreditNoteRow[];
  cancelReason: string | null;
  creditableTotalPaise: number;
  gstRatePct: number;
  canEdit: boolean;
};

export type PaymentsView = {
  rows: PaymentRow[];
  thisMonthPaise: number;
  totalPaise: number;
  byMethod: { method: string; label: string; valuePaise: number; count: number }[];
  razorpayPaise: number;
  offlinePaise: number;
};

export type CreditNotesView = {
  rows: CreditNoteRow[];
  totalPaise: number;
  gstRatePct: number;
  invoices: { id: string; number: string; client: string; creditableTotalPaise: number }[];
  canEdit: boolean;
};

export type PayoutRow = {
  id: string;
  creatorId: string;
  creator: string;
  brief: string | null;
  amountPaise: number;
  tdsPaise: number;
  netPaise: number;
  status: "pending" | "paid" | "on_hold";
  paidAt: string | null;
  ref: string | null;
  createdAt: string;
};

export type PayoutsView = {
  rows: PayoutRow[];
  pendingNetPaise: number;
  paidNetPaise: number;
  tdsPaise: number;
  creators: { id: string; name: string }[];
  canEdit: boolean;
};

export type GstSummaryView = {
  month: string;
  monthLabel: string;
  ratePct: number;
  invoiceCount: number;
  taxablePaise: number;
  gstPaise: number;
  totalPaise: number;
  creditNotes: { count: number; taxablePaise: number; gstPaise: number };
  rows: { id: string; number: string; date: string; client: string; gstin: string | null; taxablePaise: number; gstPaise: number; totalPaise: number; status: InvoiceDisplayStatus }[];
};

// ---------------------------------------------------------------------------
// Inputs

const paise = z.number().int("Amount must be in whole paise").positive("Enter an amount above zero").max(1_000_000_000_00, "Amount is too large");

export const recordPaymentSchema = z.object({
  amountPaise: paise,
  method: z.enum(PAYMENT_METHODS, { message: "Pick how it was paid" }),
  ref: z.string().trim().min(3, "Enter the bank, UPI or cheque reference").max(100),
  at: z.iso.date().optional(),
  /** v18: tax the client deducted (TDS). Recorded as its own "TDS" line and counts towards the invoice. */
  tdsPaise: z.number().int().min(0).max(1_00_00_00_000).optional(),
});
export type RecordPayment = z.infer<typeof recordPaymentSchema>;

/** Clients timeline: correct a recorded offline payment (amount, date, method or reference). */
export const editPaymentSchema = z.object({
  amountPaise: paise.optional(),
  method: z.enum([...PAYMENT_METHODS, "tds"], { message: "Pick how it was paid" }).optional(),
  ref: z.string().trim().min(3, "Enter the bank, UPI or cheque reference").max(100).optional(),
  at: z.iso.date().optional(),
  reason: z.string().trim().min(3, "Say why the payment is being corrected").max(300),
});
export type EditPayment = z.infer<typeof editPaymentSchema>;

/** Clients timeline: move an unpaid invoice's due date. */
export const changeDueDateSchema = z.object({
  dueDate: z.iso.date({ message: "Pick the new due date" }),
  reason: z.string().trim().min(3, "Say why the due date is changing").max(300),
});
export type ChangeDueDate = z.infer<typeof changeDueDateSchema>;

/** v85 Clients timeline: a payment received (paid) or due, entered by hand with no invoice. */
export const clientPaymentEntrySchema = z
  .object({
    kind: z.enum(["paid", "due"], { message: "Pick received or due" }),
    amountPaise: paise,
    date: z.iso.date({ message: "Pick the date" }),
    method: z.enum(PAYMENT_METHODS, { message: "Pick how it was paid" }).optional(),
    ref: z.string().trim().max(100).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.kind === "due" || !!v.method, { message: "Pick how it was paid", path: ["method"] });
export type ClientPaymentEntryInput = z.infer<typeof clientPaymentEntrySchema>;

export const cancelInvoiceSchema = z.object({ reason: z.string().trim().min(5, "Say why the invoice is cancelled").max(500) });

export const createCreditNoteSchema = z.object({
  invoiceId: z.string().min(1, "Pick an invoice"),
  amountPaise: paise,
  reason: z.string().trim().min(5, "Say why the credit note is issued").max(500),
});
export type CreateCreditNote = z.infer<typeof createCreditNoteSchema>;

export const createPayoutSchema = z.object({
  creatorId: z.string().min(1, "Pick a creator"),
  amountPaise: paise,
});
export type CreatePayout = z.infer<typeof createPayoutSchema>;

export const markPayoutPaidSchema = z.object({ ref: z.string().trim().min(3, "Enter the payment reference").max(100) });

/** v33: clients added recently, and by whom (Founder's Weekly Review). */
export type NewClientRow = {
  id: string;
  name: string;
  addedAt: string;
  how: "new" | "migrated" | "from_lead";
  addedBy: { id: string; name: string; role: string } | null;
  cm: { id: string; name: string } | null;
  services: number;
};
export type NewClientsView = { days: number; rows: NewClientRow[]; byCm: number; total: number };

/** v34: social content at a glance for the Founder: the next 7 days, what waits on clients, and what went wrong. */
export type ContentWeekPost = { id: string; title: string; client: string; channel: string | null; at: string | null; note?: string | null };
export type ContentWeekView = {
  scheduled: ContentWeekPost[];
  scheduledCount: number;
  publishedLast7: number;
  waitingOnClient: (ContentWeekPost & { days: number })[];
  waitingCount: number;
  dueToPost: ContentWeekPost[];
  failed: ContentWeekPost[];
};
