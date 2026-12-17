"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  ArrowUpRight,
  Bell,
  CalendarRange,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  HandCoins,
  Inbox,
  KeyRound,
  Landmark,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Pencil,
  Plus,
  Repeat,
  Search,
  Sparkles,
  Tags,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import {
  DonutChart,
  SixMonthTrendChart,
  WeeklyBarChart,
  YearlyBarChart,
  formatCompactVnd,
  formatVnd,
  type MonthTrendPoint,
  type WeeklyBucket,
} from "@/components/Charts";
import {
  AccountPicker,
  AccountTypeIcon,
  type UserAccountOption,
} from "@/components/AccountPicker";
import { CategoryIcon } from "@/components/CategoryIcon";
import { KashLogo } from "@/components/KashLogo";
import {
  TransactionModal,
  isDebtTransferKind,
  type CounterpartyHintOption,
  type EditableTransaction,
  type SplitTransactionPayload,
  type TransactionPrefill,
  type TransferKind,
} from "@/components/TransactionModal";
import {
  CATEGORY_COLORS,
  CATEGORY_ICON_OPTIONS,
  ICON_GROUPS,
  TOTAL_BUDGET_KEY,
  getSoftBgForColor,
  type CategoryDirection,
  type ExpenseCategory,
  type IconGroupId,
} from "@/lib/finance";
import { ACCOUNT_TYPE_LABELS, type AccountType } from "@/lib/sources";

type Account = { id: string; email: string };
type AuthMode = "login" | "register";
type NavPage =
  | "overview"
  | "transactions"
  | "categories"
  | "sources"
  | "budgets"
  | "recurring"
  | "lending"
  | "yearly";

type YearlyReportData = {
  year: number;
  summary: {
    totalIncome: number;
    totalExpenses: number;
    totalNet: number;
    savingsRate: number;
    avgMonthlyExpense: number;
    activeMonths: number;
    transactionCount: number;
  };
  months: Array<MonthTrendPoint & { count: number }>;
  topExpenseCategories: Array<{
    id: string;
    label: string;
    color: string;
    icon: string;
    amount: number;
    count: number;
    percentage: number;
  }>;
  topSources: SourceStat[];
};
type CategorySubTab = "expense" | "income" | "rules" | "manage";
type CompareMode = "mtd" | "prev" | "yoy";

type Transaction = {
  sourceEventId: string;
  source: string;
  amount: number;
  direction: "income" | "expense" | "transfer";
  currency: "VND";
  occurredAt: string;
  category?: ExpenseCategory;
  message?: string;
  note?: string;
  isManual?: boolean;
  isRecurring?: boolean;
  transferSide?: "in" | "out";
  transferKind?: TransferKind;
  counterpartySource?: string;
  counterpartyName?: string;
};

type LendingOverviewStats = {
  totalLent: number;
  totalRepaid: number;
  outstanding: number;
  netBalance: number;
  openCount: number;
  settledCount: number;
  overpaidCount: number;
  totalPeople: number;
  totalTransactions: number;
  totalBorrowed?: number;
  totalPaidBack?: number;
  debtOutstanding?: number;
  debtOpenCount?: number;
  debtSettledCount?: number;
  debtOverpaidCount?: number;
  debtPeopleCount?: number;
  debtTransactionsCount?: number;
  totalHeld?: number;
  totalDisbursed?: number;
  totalHeldKept?: number;
  holdingOutstanding?: number;
  holdingOpenCount?: number;
  holdingSettledCount?: number;
  holdingOverpaidCount?: number;
  holdingPeopleCount?: number;
  holdingTransactionsCount?: number;
};

type LendingTransactionItem = {
  sourceEventId: string;
  source: string;
  amount: number;
  transferKind: "lend" | "repay" | "borrow" | "payback" | "hold_in" | "hold_out" | "hold_keep";
  counterpartyName?: string;
  occurredAt: string;
  message?: string;
  note?: string;
  isManual: boolean;
};

type LendingPersonSummary = {
  key: string;
  name: string;
  isUnnamed: boolean;
  lent: number;
  repaid: number;
  kept?: number;
  remaining: number;
  status: "open" | "settled" | "overpaid";
  count: number;
  lastActivityAt: string;
  hasMoreTransactions?: boolean;
  transactions: LendingTransactionItem[];
};

type HoldingPersonSummary = {
  key: string;
  name: string;
  isUnnamed: boolean;
  held: number;
  disbursed: number;
  kept?: number;
  remaining: number;
  status: "open" | "settled" | "overpaid";
  count: number;
  lastActivityAt: string;
  hasMoreTransactions?: boolean;
  transactions: LendingTransactionItem[];
};

type LendingReportData = {
  summary: LendingOverviewStats;
  people: LendingPersonSummary[];
  debtPeople?: LendingPersonSummary[];
  holdingPeople?: HoldingPersonSummary[];
  counterpartyHints?: CounterpartyHintOption[];
  borrowingHints?: CounterpartyHintOption[];
  holdingHints?: CounterpartyHintOption[];
  counterpartySuggestions: string[];
};

type CategoryRow = {
  id: ExpenseCategory;
  label: string;
  color: string;
  icon?: string;
  direction?: CategoryDirection;
  system: boolean;
  spent: number;
  earned?: number;
  prevSpent?: number;
  prevEarned?: number;
  spentDeltaPct?: number | null;
  earnedDeltaPct?: number | null;
  count?: number;
};

type SourceStat = {
  source: string;
  income: number;
  expenses: number;
  net: number;
  count: number;
};

type RecurringItem = {
  id: string;
  title: string;
  source: string;
  amount: number;
  isVariable?: boolean;
  direction: "income" | "expense";
  category: string;
  dayOfMonth: number;
  note: string;
  active: boolean;
  appliedInMonth: boolean;
};

type CategoryRule = {
  id: string;
  keyword: string;
  category: string;
  direction: "income" | "expense" | "both";
};

type PeriodTotals = { income: number; expenses: number; net: number };

type DashboardData = {
  month: string;
  summary: {
    income: number;
    expenses: number;
    net?: number;
    savingsRate?: number;
    transactionCount: number;
    transferTotal?: number;
    transferCount?: number;
    lentTotal?: number;
    repaidTotal?: number;
    borrowedTotal?: number;
    paidBackTotal?: number;
  };
  prevSummary?: PeriodTotals & { month?: string; transactionCount: number };
  mtdComparison?: { dayCutoff: number; current: PeriodTotals; previous: PeriodTotals };
  yoySummary?: PeriodTotals & { month: string; transactionCount: number };
  trend6Months?: MonthTrendPoint[];
  categories: CategoryRow[];
  sources?: SourceStat[];
  accounts?: UserAccountOption[];
  budgets: Array<{ category: ExpenseCategory; monthlyLimit: number }>;
  rulesCount?: number;
  lendingSummary?: LendingOverviewStats;
  counterpartyHints?: CounterpartyHintOption[];
  borrowingHints?: CounterpartyHintOption[];
  holdingHints?: CounterpartyHintOption[];
  counterpartySuggestions?: string[];
  recurring?: RecurringItem[];
  transactions: Transaction[];
};

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

const timeOnlyFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
});

const SOURCE_PALETTE = [
  "#a50064",
  "#258750",
  "#2563eb",
  "#d97706",
  "#7c3aed",
  "#0891b2",
  "#dc2626",
  "#4f46e5",
];

function getSourceColor(source: string, idx: number): string {
  const low = source.toLowerCase();
  if (low.includes("momo")) return "#a50064";
  if (low.includes("vietcombank") || low.includes("vcb")) return "#1b7a43";
  if (low.includes("mbbank") || low.includes("mb bank")) return "#1d4ed8";
  if (low.includes("techcombank") || low.includes("tcb")) return "#dc2626";
  if (low.includes("zalopay")) return "#0284c7";
  if (low.includes("bidv")) return "#0f766e";
  if (low.includes("tpbank")) return "#7c3aed";
  if (low.includes("vpbank")) return "#15803d";
  if (low.includes("acb")) return "#2563eb";
  if (low.includes("shopeepay")) return "#ea580c";
  return SOURCE_PALETTE[idx % SOURCE_PALETTE.length];
}

function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y || 2026, (m || 1) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return "Tháng này";
  return `Tháng ${m}/${y}`;
}

function getRemainingDaysInMonth(monthKey: string, currentMonthKey: string, todayDay: number): number {
  const [y, m] = monthKey.split("-").map(Number);
  if (!y || !m) return 30;
  const totalDays = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (monthKey === currentMonthKey) {
    return Math.max(1, totalDays - todayDay + 1);
  }
  return totalDays;
}

function buildWeeklyBuckets(items: Transaction[], monthKey: string): WeeklyBucket[] {
  const [y, m] = monthKey.split("-").map(Number);
  const days = y && m ? new Date(Date.UTC(y, m, 0)).getUTCDate() : 30;
  const buckets: WeeklyBucket[] = [
    { label: "Tuần 1", range: "1–7", income: 0, expense: 0 },
    { label: "Tuần 2", range: "8–14", income: 0, expense: 0 },
    { label: "Tuần 3", range: "15–21", income: 0, expense: 0 },
    { label: "Tuần 4", range: `22–${days}`, income: 0, expense: 0 },
  ];
  for (const tx of items) {
    if (tx.direction === "transfer") continue;
    const d = new Date(tx.occurredAt);
    if (Number.isNaN(d.getTime())) continue;
    const day = d.getDate();
    const idx = day <= 7 ? 0 : day <= 14 ? 1 : day <= 21 ? 2 : 3;
    if (tx.direction === "income") buckets[idx].income += tx.amount;
    else buckets[idx].expense += tx.amount;
  }
  return buckets;
}

function calcDeltaPct(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

function getLocalDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function Home() {
  const [account, setAccount] = useState<Account | null>(null);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [initializing, setInitializing] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");

  // Navigation, month & privacy
  const [page, setPage] = useState<NavPage>("overview");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [loadedMonth, setLoadedMonth] = useState("");
  const [currentMonthKey, setCurrentMonthKey] = useState("");
  const [todayDay, setTodayDay] = useState(1);
  const [todayKey, setTodayKey] = useState("");
  const [yesterdayKey, setYesterdayKey] = useState("");
  const [todayLabel, setTodayLabel] = useState("");
  const [hideBalances, setHideBalances] = useState(false);

  // Dashboard data
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [monthlySummary, setMonthlySummary] = useState({
    income: 0,
    expenses: 0,
    savingsRate: 0,
    transactionCount: 0,
    transferTotal: 0,
    transferCount: 0,
    lentTotal: 0,
    repaidTotal: 0,
    borrowedTotal: 0,
    paidBackTotal: 0,
  });
  const [prevSummary, setPrevSummary] = useState<PeriodTotals>({ income: 0, expenses: 0, net: 0 });
  const [mtdComparison, setMtdComparison] = useState<{
    dayCutoff: number;
    current: PeriodTotals;
    previous: PeriodTotals;
  }>({
    dayCutoff: 1,
    current: { income: 0, expenses: 0, net: 0 },
    previous: { income: 0, expenses: 0, net: 0 },
  });
  const [yoySummary, setYoySummary] = useState<PeriodTotals & { month: string }>({
    month: "",
    income: 0,
    expenses: 0,
    net: 0,
  });
  const [trend6Months, setTrend6Months] = useState<MonthTrendPoint[]>([]);
  const [categorySummary, setCategorySummary] = useState<CategoryRow[]>([]);
  const [sources, setSources] = useState<SourceStat[]>([]);
  const [accounts, setAccounts] = useState<UserAccountOption[]>([
    { id: "acc_cash", name: "Tiền mặt", type: "cash", color: "#258750", isDefault: true },
  ]);
  const [lastUsedSource, setLastUsedSource] = useState<string>("Tiền mặt");
  const [editingAccBalId, setEditingAccBalId] = useState<string>("");
  const [accBalDraft, setAccBalDraft] = useState<string>("");
  const [reconcileAccId, setReconcileAccId] = useState<string>("");
  const [reconcileDraft, setReconcileDraft] = useState<string>("");
  const [budgetDrafts, setBudgetDrafts] = useState<Record<string, string>>({});
  const [recurringItems, setRecurringItems] = useState<RecurringItem[]>([]);
  const [rules, setRules] = useState<CategoryRule[]>([]);

  // Interactive states
  const [compareMode, setCompareMode] = useState<CompareMode>("mtd");
  const [overviewDonutMode, setOverviewDonutMode] = useState<"expense" | "income">("expense");
  const [catSubTab, setCatSubTab] = useState<CategorySubTab>("expense");
  const [selectedCategoryDetail, setSelectedCategoryDetail] = useState<{
    id: string;
    direction: "expense" | "income";
  } | null>(null);

  // Filters on Transactions page
  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"month" | "all">("month");
  const [globalTransactions, setGlobalTransactions] = useState<Transaction[]>([]);
  const [loadingGlobalSearch, setLoadingGlobalSearch] = useState(false);
  const [filterDir, setFilterDir] = useState<"all" | "expense" | "income" | "transfer">("all");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterSource, setFilterSource] = useState("all");

  // Yearly report state
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [yearlyData, setYearlyData] = useState<YearlyReportData | null>(null);
  const [loadingYearly, setLoadingYearly] = useState(false);

  // Lending & repayment (cross-month) state
  const [lendingSummary, setLendingSummary] = useState<LendingOverviewStats>({
    totalLent: 0,
    totalRepaid: 0,
    outstanding: 0,
    netBalance: 0,
    openCount: 0,
    settledCount: 0,
    overpaidCount: 0,
    totalPeople: 0,
    totalTransactions: 0,
    totalBorrowed: 0,
    totalPaidBack: 0,
    debtOutstanding: 0,
    debtOpenCount: 0,
    debtSettledCount: 0,
    debtOverpaidCount: 0,
    debtPeopleCount: 0,
    debtTransactionsCount: 0,
    totalHeld: 0,
    totalDisbursed: 0,
    holdingOutstanding: 0,
    holdingOpenCount: 0,
    holdingSettledCount: 0,
    holdingOverpaidCount: 0,
    holdingPeopleCount: 0,
    holdingTransactionsCount: 0,
  });
  const [counterpartyHints, setCounterpartyHints] = useState<CounterpartyHintOption[]>([]);
  const [borrowingHints, setBorrowingHints] = useState<CounterpartyHintOption[]>([]);
  const [holdingHints, setHoldingHints] = useState<CounterpartyHintOption[]>([]);
  const [counterpartySuggestions, setCounterpartySuggestions] = useState<string[]>([]);
  const [lendingReport, setLendingReport] = useState<LendingReportData | null>(null);
  const [loadingLending, setLoadingLending] = useState(false);
  const [loadingPersonKey, setLoadingPersonKey] = useState("");
  const [lendingMode, setLendingMode] = useState<"receivable" | "payable" | "holding">("receivable");
  const [lendingFilter, setLendingFilter] = useState<"all" | "open" | "settled">("open");
  const [lendingSearch, setLendingSearch] = useState("");
  const [lendingSearchFocused, setLendingSearchFocused] = useState(false);
  const [expandedLendingKey, setExpandedLendingKey] = useState<string>("");

  // Modals & forms
  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    editing: EditableTransaction | null;
    prefill?: TransactionPrefill | null;
    defaultCategory?: string;
    defaultDirection?: "income" | "expense" | "transfer";
  }>({ open: false, editing: null });

  const [categoryDrafts, setCategoryDrafts] = useState<
    Record<string, { label: string; color: string; icon: string; direction: CategoryDirection }>
  >({});
  const [editingIconCatId, setEditingIconCatId] = useState<string>("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryDirection, setNewCategoryDirection] = useState<"expense" | "income">("expense");
  const [newCategoryColor, setNewCategoryColor] = useState<string>(CATEGORY_COLORS[0].color);
  const [newCategoryIcon, setNewCategoryIcon] = useState<string>(CATEGORY_ICON_OPTIONS[0].id);
  const [newIconGroup, setNewIconGroup] = useState<IconGroupId>("all");
  const [editIconGroup, setEditIconGroup] = useState<IconGroupId>("all");
  const [savingCategoryDefinition, setSavingCategoryDefinition] = useState("");
  const [savingCategory, setSavingCategory] = useState("");
  const [savingBudget, setSavingBudget] = useState("");
  const [editingBudgetKey, setEditingBudgetKey] = useState("");

  // Rule form
  const [newRuleKeyword, setNewRuleKeyword] = useState("");
  const [newRuleCategory, setNewRuleCategory] = useState("food");
  const [savingRule, setSavingRule] = useState(false);
  const [applyingRules, setApplyingRules] = useState(false);

  // Recurring form
  const [editingRecurringId, setEditingRecurringId] = useState("");
  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recIsVariable, setRecIsVariable] = useState(false);
  const [recDirection, setRecDirection] = useState<"expense" | "income">("expense");
  const [recCategory, setRecCategory] = useState("bills");
  const [recSource, setRecSource] = useState("Vietcombank");
  const [recDay, setRecDay] = useState("1");
  const [savingRecurring, setSavingRecurring] = useState(false);
  const [varApplyId, setVarApplyId] = useState("");
  const [varApplyAmount, setVarApplyAmount] = useState("");

  // Change password modal
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [pwdCurrent, setPwdCurrent] = useState("");
  const [pwdNew, setPwdNew] = useState("");
  const [pwdConfirm, setPwdConfirm] = useState("");
  const [pwdRevokeOthers, setPwdRevokeOthers] = useState(true);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState("");

  const showMoney = useCallback(
    (amount: number, opts?: { signed?: "income" | "expense" | "net" }) => {
      if (hideBalances) return "•••••• ₫";
      if (opts?.signed === "income") return `+${formatVnd(amount)}`;
      if (opts?.signed === "expense") return `−${formatVnd(amount)}`;
      if (opts?.signed === "net") return amount > 0 ? `+${formatVnd(amount)}` : formatVnd(amount);
      return formatVnd(amount);
    },
    [hideBalances],
  );

  const showCompact = useCallback(
    (amount: number) => (hideBalances ? "•••" : formatCompactVnd(amount)),
    [hideBalances],
  );

  const maskEmail = useCallback(
    (email: string) => {
      if (!hideBalances) return email;
      const trimmed = email.trim();
      const atIdx = trimmed.indexOf("@");
      if (atIdx <= 0) return "••••••";
      return `${trimmed.slice(0, Math.min(2, atIdx))}••••@•••`;
    },
    [hideBalances],
  );

  const updateLastUsedSource = useCallback((name: string) => {
    const clean = name.trim().slice(0, 80);
    if (!clean) return;
    setLastUsedSource(clean);
    try {
      window.localStorage.setItem("kash-last-source-v1", clean);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const toggleHideBalances = useCallback(() => {
    setHideBalances((v) => {
      const next = !v;
      try {
        window.localStorage.setItem("kash-hide-balances-v1", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const loadRules = useCallback(async () => {
    try {
      const res = await fetch("/api/rules", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { rules?: CategoryRule[] };
      setRules(data.rules ?? []);
    } catch {
      // ignore
    }
  }, []);

  const applyDashboardSnapshot = useCallback((data: DashboardData) => {
    setLoadedMonth(data.month);
    setTransactions(data.transactions);
    setMonthlySummary({
      income: data.summary.income,
      expenses: data.summary.expenses,
      savingsRate: data.summary.savingsRate ?? 0,
      transactionCount: data.summary.transactionCount,
      transferTotal: data.summary.transferTotal ?? 0,
      transferCount: data.summary.transferCount ?? 0,
      lentTotal: data.summary.lentTotal ?? 0,
      repaidTotal: data.summary.repaidTotal ?? 0,
      borrowedTotal: data.summary.borrowedTotal ?? 0,
      paidBackTotal: data.summary.paidBackTotal ?? 0,
    });
    setPrevSummary({
      income: data.prevSummary?.income ?? 0,
      expenses: data.prevSummary?.expenses ?? 0,
      net: data.prevSummary?.net ?? 0,
    });
    if (data.mtdComparison) setMtdComparison(data.mtdComparison);
    if (data.yoySummary) {
      setYoySummary({
        month: data.yoySummary.month,
        income: data.yoySummary.income,
        expenses: data.yoySummary.expenses,
        net: data.yoySummary.net,
      });
    }
    setTrend6Months(data.trend6Months ?? []);
    setCategorySummary(data.categories);
    setSources(data.sources ?? []);
    if (data.accounts && data.accounts.length > 0) {
      setAccounts(data.accounts);
    }
    if (data.lendingSummary) {
      setLendingSummary(data.lendingSummary);
    }
    if (Array.isArray(data.counterpartyHints)) {
      setCounterpartyHints(data.counterpartyHints);
    }
    if (Array.isArray(data.borrowingHints)) {
      setBorrowingHints(data.borrowingHints);
    }
    if (Array.isArray(data.holdingHints)) {
      setHoldingHints(data.holdingHints);
    }
    if (Array.isArray(data.counterpartySuggestions)) {
      setCounterpartySuggestions(data.counterpartySuggestions);
    }
    setRecurringItems(data.recurring ?? []);
    setCategoryDrafts(
      Object.fromEntries(
        data.categories.map((c) => [
          c.id,
          {
            label: c.label,
            color: c.color,
            icon: c.icon ?? "pricetag-outline",
            direction: c.direction ?? "expense",
          },
        ]),
      ),
    );
    setBudgetDrafts(
      Object.fromEntries(data.budgets.map((b) => [b.category, String(b.monthlyLimit)])),
    );
  }, []);

  const loadDashboard = useCallback(
    async (monthKey: string) => {
      setLoading(true);
      setError("");
      try {
        const qs = monthKey ? `?month=${encodeURIComponent(monthKey)}` : "";
        const response = await fetch(`/api/dashboard${qs}`, { cache: "no-store" });
        if (response.status === 401) {
          setAccount(null);
          setLoadedMonth("");
          setTransactions([]);
          try {
            window.sessionStorage.removeItem("kash-dash-snap-v1");
          } catch {
            // ignore
          }
          return false;
        }
        if (!response.ok) throw new Error("Không tải được giao dịch. Kiểm tra kết nối máy chủ.");
        const data = (await response.json()) as DashboardData;
        applyDashboardSnapshot(data);
        if (!monthKey || monthKey === getCurrentMonthKey()) {
          try {
            window.sessionStorage.setItem(
              "kash-dash-snap-v1",
              JSON.stringify({ email: account?.email ?? "", data }),
            );
          } catch {
            // ignore storage quota errors
          }
        }
        return true;
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Có lỗi xảy ra.");
        return false;
      } finally {
        setLoading(false);
      }
    },
    [applyDashboardSnapshot, account],
  );

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) return;
        const data = (await response.json()) as { user: Account };
        if (!active) return;
        try {
          const cachedRaw = window.sessionStorage.getItem("kash-dash-snap-v1");
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw) as {
              email?: string;
              data?: Partial<DashboardData>;
            };
            if (
              parsed?.email &&
              parsed.email.toLowerCase() === data.user.email.toLowerCase() &&
              parsed.data?.month &&
              parsed.data?.summary &&
              Array.isArray(parsed.data.transactions)
            ) {
              applyDashboardSnapshot(parsed.data as DashboardData);
            }
          }
        } catch {
          // ignore cache parse errors
        }
        setLoading(true);
        setAccount(data.user);
      } catch {
        if (active) setError("Không thể khôi phục phiên đăng nhập.");
      } finally {
        if (active) setInitializing(false);
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, [applyDashboardSnapshot]);

  useEffect(() => {
    if (!account) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) {
        void loadDashboard(selectedMonth);
        void loadRules();
      }
    });
    // Auto-sync when returning to the browser tab so new Android notifications appear immediately
    let lastSync = Date.now();
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastSync < 8000) return;
      lastSync = now;
      if (active) void loadDashboard(selectedMonth);
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [account, selectedMonth, loadDashboard, loadRules]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem("kash-hide-balances-v1") === "1") {
          setHideBalances(true);
        }
        const savedSource = window.localStorage.getItem("kash-last-source-v1");
        if (savedSource && savedSource.trim()) {
          setLastUsedSource(savedSource.trim().slice(0, 80));
        }
      } catch {
        // Ignore storage errors
      }
      const now = new Date();
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      setCurrentMonthKey(getCurrentMonthKey());
      setSelectedYear(now.getFullYear());
      setTodayDay(now.getDate());
      setTodayKey(getLocalDayKey(now.toISOString()));
      setYesterdayKey(getLocalDayKey(yest.toISOString()));
      setTodayLabel(
        new Intl.DateTimeFormat("vi-VN", {
          weekday: "long",
          day: "numeric",
          month: "long",
        }).format(now),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(""), 3500);
  };

  const categoryById = useMemo(
    () => new Map(categorySummary.map((c) => [c.id, c])),
    [categorySummary],
  );

  const activeMonth = selectedMonth || loadedMonth || currentMonthKey;

  const sourceStats = useMemo<SourceStat[]>(() => {
    if (sources.length > 0) return sources;
    const map = new Map<string, SourceStat>();
    for (const tx of transactions) {
      if (tx.direction === "transfer") continue;
      const name = tx.source || "Khác";
      const cur = map.get(name) ?? { source: name, income: 0, expenses: 0, net: 0, count: 0 };
      if (tx.direction === "income") cur.income += tx.amount;
      else cur.expenses += tx.amount;
      cur.net = cur.income - cur.expenses;
      cur.count += 1;
      map.set(name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.expenses + b.income - (a.expenses + a.income));
  }, [sources, transactions]);

  const weeklyBuckets = useMemo(
    () => buildWeeklyBuckets(transactions, activeMonth),
    [transactions, activeMonth],
  );

  const expenseCategories = useMemo(
    () =>
      categorySummary
        .filter((c) => (c.direction ?? "expense") === "expense" || c.direction === "both")
        .sort((a, b) => b.spent - a.spent),
    [categorySummary],
  );

  const incomeCategories = useMemo(
    () =>
      categorySummary
        .filter(
          (c) =>
            c.direction === "income" ||
            c.direction === "both" ||
            (c.earned ?? 0) > 0,
        )
        .sort((a, b) => (b.earned ?? 0) - (a.earned ?? 0)),
    [categorySummary],
  );

  const loadYearlyReport = useCallback(async (year: number) => {
    setLoadingYearly(true);
    try {
      const res = await fetch(`/api/yearly?year=${year}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as YearlyReportData;
      setYearlyData(data);
    } catch {
      // ignore
    } finally {
      setLoadingYearly(false);
    }
  }, []);

  useEffect(() => {
    if (!account || page !== "yearly") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadYearlyReport(selectedYear);
    });
    return () => {
      active = false;
    };
  }, [account, page, selectedYear, loadYearlyReport]);

  const loadLendingReport = useCallback(async () => {
    setLoadingLending(true);
    try {
      const res = await fetch("/api/lending", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as LendingReportData;
      setLendingReport(data);
      setLendingSummary(data.summary);
      if (Array.isArray(data.counterpartyHints)) {
        setCounterpartyHints(data.counterpartyHints);
      }
      if (Array.isArray(data.borrowingHints)) {
        setBorrowingHints(data.borrowingHints);
      }
      if (Array.isArray(data.holdingHints)) {
        setHoldingHints(data.holdingHints);
      }
      setCounterpartySuggestions(data.counterpartySuggestions ?? []);
    } catch {
      // ignore
    } finally {
      setLoadingLending(false);
    }
  }, []);

  const loadFullPersonLendingHistory = useCallback(
    async (personKey: string, mode: "receivable" | "payable" | "holding") => {
      setLoadingPersonKey(`${mode}:${personKey}`);
      try {
        const res = await fetch(
          `/api/lending?person=${encodeURIComponent(personKey)}&mode=${mode}&limit=500`,
          { cache: "no-store" },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { transactions?: LendingTransactionItem[] };
        const fullTxs = data.transactions ?? [];
        setLendingReport((prev) => {
          if (!prev) return prev;
          if (mode === "payable") {
            return {
              ...prev,
              debtPeople: (prev.debtPeople ?? []).map((p) =>
                p.key === personKey
                  ? { ...p, transactions: fullTxs, hasMoreTransactions: false }
                  : p,
              ),
            };
          }
          if (mode === "holding") {
            return {
              ...prev,
              holdingPeople: (prev.holdingPeople ?? []).map((p) =>
                p.key === personKey
                  ? { ...p, transactions: fullTxs, hasMoreTransactions: false }
                  : p,
              ),
            };
          }
          return {
            ...prev,
            people: prev.people.map((p) =>
              p.key === personKey
                ? { ...p, transactions: fullTxs, hasMoreTransactions: false }
                : p,
            ),
          };
        });
      } catch {
        // ignore
      } finally {
        setLoadingPersonKey("");
      }
    },
    [],
  );

  useEffect(() => {
    if (!account || page !== "lending") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadLendingReport();
    });
    return () => {
      active = false;
    };
  }, [account, page, loadLendingReport]);

  useEffect(() => {
    if (!account || searchScope !== "all") return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingGlobalSearch(true);
      try {
        const q = searchQuery.trim();
        const url = q
          ? `/api/transactions?scope=all&q=${encodeURIComponent(q)}`
          : "/api/transactions?scope=all";
        const res = await fetch(url, { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as { transactions?: Transaction[] };
        if (active) setGlobalTransactions(data.transactions ?? []);
      } catch {
        // ignore
      } finally {
        if (active) setLoadingGlobalSearch(false);
      }
    }, 240);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [account, searchScope, searchQuery]);

  const visibleTransactions = useMemo(() => {
    const fold = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d");
    const baseList = searchScope === "all" ? globalTransactions : transactions;
    const q = fold(searchQuery.trim());
    return baseList.filter((item) => {
      if (filterDir !== "all" && item.direction !== filterDir) return false;
      if (filterCategory !== "all" && (item.category ?? "other") !== filterCategory) return false;
      if (filterSource !== "all" && item.source !== filterSource) return false;
      if (q && searchScope !== "all") {
        const catLabel = categoryById.get(item.category ?? "other")?.label ?? "";
        const hay = fold(`${item.source} ${catLabel} ${item.message ?? ""} ${item.note ?? ""} ${item.amount}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    searchScope,
    globalTransactions,
    transactions,
    filterDir,
    filterCategory,
    filterSource,
    searchQuery,
    categoryById,
  ]);

  // Daily grouped transactions for Transactions page!
  const dailyGroups = useMemo(() => {
    const map = new Map<
      string,
      { dayKey: string; label: string; income: number; expense: number; items: Transaction[] }
    >();
    const dayFmt = new Intl.DateTimeFormat("vi-VN", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });

    for (const tx of visibleTransactions) {
      const key = getLocalDayKey(tx.occurredAt);
      let group = map.get(key);
      if (!group) {
        const d = new Date(tx.occurredAt);
        let label = Number.isNaN(d.getTime()) ? key : dayFmt.format(d);
        if (key === todayKey) label = `Hôm nay · ${label}`;
        else if (key === yesterdayKey) label = `Hôm qua · ${label}`;
        group = { dayKey: key, label, income: 0, expense: 0, items: [] };
        map.set(key, group);
      }
      group.items.push(tx);
      if (tx.direction === "income") group.income += tx.amount;
      else if (tx.direction === "expense") group.expense += tx.amount;
    }
    return Array.from(map.values());
  }, [visibleTransactions, todayKey, yesterdayKey]);

  const filteredSummary = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of visibleTransactions) {
      if (tx.direction === "income") income += tx.amount;
      else if (tx.direction === "expense") expense += tx.amount;
    }
    return { income, expense };
  }, [visibleTransactions]);

  const createUserAccount = useCallback(
    async (payload: { name: string; type: AccountType; color: string }) => {
      const response = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { account?: UserAccountOption; error?: string };
      if (!response.ok || !data.account) {
        throw new Error(data.error ?? "Không thêm được tài khoản / ví.");
      }
      const added = data.account;
      setAccounts((prev) => {
        if (prev.some((a) => a.id === added.id || a.name.toLowerCase() === added.name.toLowerCase())) {
          return prev;
        }
        return [...prev, added];
      });
      return added;
    },
    [],
  );

  const deleteUserAccount = useCallback(async (id: string, name: string) => {
    if (!window.confirm(`Xóa “${name}” khỏi danh sách Ví của tôi? (Giao dịch cũ vẫn giữ nguyên)`)) {
      return;
    }
    const response = await fetch(`/api/accounts?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (response.ok) {
      setAccounts((prev) => prev.filter((a) => a.id !== id));
      flashToast(`Đã xóa “${name}” khỏi danh sách Ví của tôi.`);
    }
  }, []);

  const saveAccountInitialBalance = async (id: string) => {
    const raw = accBalDraft.trim() === "" ? 0 : Math.round(Number(accBalDraft));
    if (!Number.isSafeInteger(raw) || Math.abs(raw) > 100_000_000_000_000) {
      setError("Số dư ban đầu không hợp lệ.");
      return;
    }
    setError("");
    const res = await fetch("/api/accounts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, initialBalance: raw }),
    });
    if (!res.ok) {
      setError("Không lưu được số dư đầu kỳ.");
      return;
    }
    setEditingAccBalId("");
    await loadDashboard(selectedMonth);
    flashToast("Đã cập nhật số dư đầu kỳ cho ví.");
  };

  // API mutations
  const saveTransactionModal = async (payload: {
    sourceEventId?: string;
    source: string;
    toSource?: string;
    amount: number;
    direction: "income" | "expense" | "transfer";
    transferKind?: TransferKind;
    transferSide?: "in" | "out";
    counterpartyName?: string;
    category: string;
    occurredAt: string;
    message: string;
    note: string;
    ruleKeyword?: string;
  }) => {
    updateLastUsedSource(payload.source);
    const isEdit = Boolean(payload.sourceEventId);
    const response = await fetch("/api/transactions", {
      method: isEdit ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Không thể lưu giao dịch.");

    if (payload.ruleKeyword && payload.ruleKeyword.length >= 2 && payload.direction !== "transfer") {
      await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: payload.ruleKeyword,
          category: payload.category,
          direction: payload.direction,
        }),
      });
      await loadRules();
      flashToast(`Đã lưu giao dịch & ghi nhớ quy tắc "${payload.ruleKeyword}".`);
    }
    await loadDashboard(selectedMonth);
    if (page === "lending" || payload.direction === "transfer") {
      await loadLendingReport();
    }
  };

  const splitTransactionModal = async (payload: SplitTransactionPayload) => {
    const response = await fetch("/api/transactions/split", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Không thể tách giao dịch.");
    await loadDashboard(selectedMonth);
    await loadLendingReport();
    flashToast("Đã tách giao dịch thành 2 phần.");
  };

  const deleteTransaction = async (sourceEventId: string) => {
    const response = await fetch(
      `/api/transactions?sourceEventId=${encodeURIComponent(sourceEventId)}`,
      { method: "DELETE" },
    );
    const data = (await response.json()) as { error?: string };
    if (!response.ok) throw new Error(data.error ?? "Không thể xóa giao dịch.");
    await loadDashboard(selectedMonth);
    if (page === "lending") {
      await loadLendingReport();
    }
  };

  const quickUpdateCategory = async (sourceEventId: string, category: ExpenseCategory) => {
    setSavingCategory(sourceEventId);
    setError("");
    try {
      const response = await fetch("/api/transactions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceEventId, category }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Không lưu được danh mục.");
      await loadDashboard(selectedMonth);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không lưu được danh mục.");
    } finally {
      setSavingCategory("");
    }
  };

  const saveBudget = async (budgetKey: string, overrideLimit?: number) => {
    const raw = overrideLimit !== undefined ? String(overrideLimit) : budgetDrafts[budgetKey] ?? "";
    const monthlyLimit = raw.trim() === "" ? 0 : Math.round(Number(raw));
    if (!Number.isSafeInteger(monthlyLimit) || monthlyLimit < 0 || monthlyLimit > 1_000_000_000_000) {
      setError("Hạn mức phải là số tiền nguyên không âm.");
      return;
    }
    setSavingBudget(budgetKey);
    setError("");
    try {
      const response = await fetch("/api/budgets", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: budgetKey, monthlyLimit, month: activeMonth }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Không lưu được hạn mức.");
      await loadDashboard(selectedMonth);
      setEditingBudgetKey("");
      flashToast(`Đã lưu hạn mức riêng cho ${formatMonthLabel(activeMonth)}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không lưu được hạn mức.");
    } finally {
      setSavingBudget("");
    }
  };

  const createCategory = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSavingCategoryDefinition("new");
    setError("");
    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: newCategoryName,
          color: newCategoryColor,
          icon: newCategoryIcon,
          direction: newCategoryDirection,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Không tạo được danh mục.");
      setNewCategoryName("");
      await loadDashboard(selectedMonth);
      flashToast("Đã tạo danh mục mới (đồng bộ cả Web & Mobile).");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không tạo được danh mục.");
    } finally {
      setSavingCategoryDefinition("");
    }
  };

  const saveCategoryDefinition = async (id: string) => {
    const category = categoryDrafts[id];
    if (!category) return;
    setSavingCategoryDefinition(id);
    setError("");
    try {
      const response = await fetch(`/api/categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(category),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Không lưu được danh mục.");
      await loadDashboard(selectedMonth);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không lưu được danh mục.");
    } finally {
      setSavingCategoryDefinition("");
    }
  };

  const deleteCategory = async (id: string, label: string) => {
    if (!window.confirm(`Xóa danh mục “${label}”? Giao dịch cũ sẽ chuyển về “Khác”.`)) return;
    setSavingCategoryDefinition(id);
    setError("");
    try {
      const response = await fetch(`/api/categories/${id}`, { method: "DELETE" });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Không xóa được danh mục.");
      await loadDashboard(selectedMonth);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không xóa được danh mục.");
    } finally {
      setSavingCategoryDefinition("");
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newRuleKeyword.trim().length < 2) return;
    setSavingRule(true);
    setError("");
    try {
      const res = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          keyword: newRuleKeyword.trim(),
          category: newRuleCategory,
          direction: "both",
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Không lưu được quy tắc.");
      setNewRuleKeyword("");
      await loadRules();
      flashToast("Đã thêm quy tắc tự động phân loại.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu quy tắc.");
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    await fetch(`/api/rules?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadRules();
  };

  const handleApplyRules = async (scope: "month" | "all") => {
    if (rules.length === 0) return;
    setApplyingRules(true);
    setError("");
    try {
      const res = await fetch("/api/rules/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, month: activeMonth }),
      });
      const data = (await res.json()) as {
        updatedCount?: number;
        scannedCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Không áp dụng được quy tắc.");
      await loadDashboard(selectedMonth);
      if (data.updatedCount) {
        flashToast(
          `Đã tự phân loại lại ${data.updatedCount}/${data.scannedCount ?? data.updatedCount} giao dịch “Khác”.`,
        );
      } else {
        flashToast("Không có giao dịch “Khác” nào khớp từ khóa quy tắc hiện có.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi áp dụng quy tắc.");
    } finally {
      setApplyingRules(false);
    }
  };

  const startEditRecurring = (item: RecurringItem) => {
    setEditingRecurringId(item.id);
    setRecTitle(item.title);
    setRecAmount(item.amount > 0 ? String(item.amount) : "");
    setRecIsVariable(Boolean(item.isVariable));
    setRecDirection(item.direction);
    setRecCategory(item.category);
    setRecSource(item.source);
    setRecDay(String(item.dayOfMonth));
  };

  const cancelEditRecurring = () => {
    setEditingRecurringId("");
    setRecTitle("");
    setRecAmount("");
    setRecIsVariable(false);
    setRecDay("1");
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = recAmount.trim() ? Math.round(Number(recAmount)) : 0;
    if (!recTitle.trim() || (!recIsVariable && (!numAmount || numAmount <= 0))) {
      setError(
        recIsVariable
          ? "Nhập tên hóa đơn định kỳ."
          : "Nhập tên khoản định kỳ và số tiền lớn hơn 0 (hoặc chọn Hóa đơn số tiền linh hoạt).",
      );
      return;
    }
    setSavingRecurring(true);
    setError("");
    try {
      const isEdit = Boolean(editingRecurringId);
      const res = await fetch("/api/recurring", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(isEdit ? { id: editingRecurringId } : {}),
          title: recTitle.trim(),
          amount: numAmount,
          isVariable: recIsVariable,
          direction: recDirection,
          category: recCategory,
          source: recSource.trim() || "Tiền mặt",
          dayOfMonth: Number(recDay) || 1,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Không lưu được khoản định kỳ.");
      cancelEditRecurring();
      await loadDashboard(selectedMonth);
      flashToast(
        isEdit
          ? "Đã cập nhật khoản định kỳ."
          : recIsVariable
            ? "Đã thêm hóa đơn nhắc định kỳ (linh hoạt số tiền)."
            : "Đã thêm khoản thu/chi định kỳ.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi lưu khoản định kỳ.");
    } finally {
      setSavingRecurring(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError("");
    if (pwdNew.length < 10) {
      setPwdError("Mật khẩu mới cần ít nhất 10 ký tự.");
      return;
    }
    if (pwdNew !== pwdConfirm) {
      setPwdError("Mật khẩu xác nhận chưa khớp.");
      return;
    }
    setPwdSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword: pwdCurrent,
          newPassword: pwdNew,
          revokeOtherSessions: pwdRevokeOthers,
        }),
      });
      const data = (await res.json()) as { revokedOthers?: number; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Không thể đổi mật khẩu.");
      setPwdModalOpen(false);
      setPwdCurrent("");
      setPwdNew("");
      setPwdConfirm("");
      flashToast(
        data.revokedOthers
          ? `Đã đổi mật khẩu & đăng xuất ${data.revokedOthers} thiết bị khác.`
          : "Đã đổi mật khẩu thành công.",
      );
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : "Lỗi đổi mật khẩu.");
    } finally {
      setPwdSaving(false);
    }
  };

  const handleApplyRecurring = async (
    ids?: string[],
    amountOverrides?: Record<string, number>,
  ) => {
    setSavingRecurring(true);
    setError("");
    try {
      const res = await fetch("/api/recurring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "apply", month: activeMonth, ids, amountOverrides }),
      });
      const data = (await res.json()) as {
        createdCount?: number;
        skippedVariableCount?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? "Không ghi nhận được khoản định kỳ.");
      setVarApplyId("");
      setVarApplyAmount("");
      await loadDashboard(selectedMonth);
      flashToast(
        data.createdCount
          ? data.skippedVariableCount
            ? `Đã ghi ${data.createdCount} khoản cố định · Còn ${data.skippedVariableCount} hóa đơn linh hoạt cần nhập số tiền.`
            : `Đã ghi nhận ${data.createdCount} khoản định kỳ vào ${formatMonthLabel(activeMonth)}.`
          : data.skippedVariableCount
            ? `Có ${data.skippedVariableCount} hóa đơn linh hoạt cần nhập số tiền tháng này trước khi ghi.`
            : `Tất cả khoản định kỳ đã được ghi nhận trong ${formatMonthLabel(activeMonth)}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi ghi nhận định kỳ.");
    } finally {
      setSavingRecurring(false);
    }
  };

  const handleDeleteRecurring = async (id: string, title: string) => {
    if (!window.confirm(`Xóa khoản định kỳ “${title}”?`)) return;
    await fetch(`/api/recurring?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadDashboard(selectedMonth);
  };

  const downloadFileUrl = (url: string) => {
    const link = document.createElement("a");
    link.href = url;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const triggerCsvExport = (scope: "month" | "year") => {
    const year = (activeMonth || "2026").slice(0, 4);
    const url =
      scope === "year"
        ? `/api/transactions/export?year=${encodeURIComponent(year)}`
        : `/api/transactions/export?month=${encodeURIComponent(activeMonth)}`;
    downloadFileUrl(url);
  };

  const submitAuth = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (authMode === "register" && password.length < 10) {
      setError("Mật khẩu cần có ít nhất 10 ký tự.");
      return;
    }
    if (authMode === "register" && password !== confirmPassword) {
      setError("Hai mật khẩu chưa khớp.");
      return;
    }
    setLoading(true);
    try {
      const endpoint = authMode === "register" ? "register" : "login";
      const response = await fetch(`/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password, client: "web" }),
      });
      const data = (await response.json()) as { user?: Account; error?: string };
      if (!response.ok || !data.user) throw new Error(data.error ?? "Không thể đăng nhập.");
      setLoadedMonth("");
      setAccount(data.user);
      setPassword("");
      setConfirmPassword("");
      return;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Không thể kết nối máy chủ.");
      setLoading(false);
    }
  };

  const logout = async () => {
    if (!window.confirm("Đăng xuất khỏi tài khoản này?")) return;
    setLoading(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      try {
        window.sessionStorage.removeItem("kash-dash-snap-v1");
      } catch {
        // ignore
      }
      setAccount(null);
      setLoadedMonth("");
      setTransactions([]);
      setCategorySummary([]);
      setSources([]);
      setRecurringItems([]);
      setRules([]);
      setMonthlySummary({
        income: 0,
        expenses: 0,
        savingsRate: 0,
        transactionCount: 0,
        transferTotal: 0,
        transferCount: 0,
        lentTotal: 0,
        repaidTotal: 0,
        borrowedTotal: 0,
        paidBackTotal: 0,
      });
      setBudgetDrafts({});
      setEmail("");
      setPassword("");
      setLoading(false);
    }
  };

  const openCategoryDetail = (id: string, direction: "expense" | "income") => {
    setPage("categories");
    setSelectedCategoryDetail({ id, direction });
  };

  const openSourceTransactions = (sourceName: string) => {
    setFilterSource(sourceName);
    setFilterDir("all");
    setFilterCategory("all");
    setSearchQuery("");
    setPage("transactions");
  };

  if (initializing) {
    return (
      <main className="unlock-page">
        <section className="unlock-card">
          <KashLogo size={48} />
          <p className="eyebrow">KASH · SMART CASHFLOW</p>
          <h1>Đang mở sổ thu chi…</h1>
        </section>
      </main>
    );
  }

  if (!account) {
    return (
      <main className="unlock-page">
        <section className="unlock-card">
          <KashLogo size={48} />
          <p className="eyebrow">KASH · SMART CASHFLOW</p>
          <h1>{authMode === "login" ? "Chào mừng trở lại" : "Tạo tài khoản mới"}</h1>
          <p className="intro">
            Đăng nhập cùng một tài khoản trên web và app Android để tự động đồng bộ giao dịch ngân hàng & ví điện tử.
          </p>
          <div className="auth-switch">
            <button
              type="button"
              className={authMode === "login" ? "auth-tab active" : "auth-tab"}
              onClick={() => {
                setAuthMode("login");
                setError("");
              }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              className={authMode === "register" ? "auth-tab active" : "auth-tab"}
              onClick={() => {
                setAuthMode("register");
                setError("");
              }}
            >
              Tạo tài khoản
            </button>
          </div>
          <form onSubmit={submitAuth} className="unlock-form">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="ten@email.com"
              autoComplete="email"
              required
            />
            <label htmlFor="password">Mật khẩu</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={authMode === "register" ? "Ít nhất 10 ký tự" : "Mật khẩu"}
              autoComplete={authMode === "register" ? "new-password" : "current-password"}
              minLength={authMode === "register" ? 10 : undefined}
              required
            />
            {authMode === "register" ? (
              <>
                <label htmlFor="confirm-password">Nhập lại mật khẩu</label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu"
                  autoComplete="new-password"
                  minLength={10}
                  required
                />
              </>
            ) : null}
            <button type="submit" disabled={loading}>
              {loading ? "Đang xử lý…" : authMode === "login" ? "Đăng nhập" : "Tạo tài khoản"}
            </button>
          </form>
          {error ? (
            <p className="error-message" role="alert">
              {error}
            </p>
          ) : null}
        </section>
      </main>
    );
  }

  const accountMark = account.email.slice(0, 1).toUpperCase();
  const balance = monthlySummary.income - monthlySummary.expenses;
  const isCurrentMonth = !currentMonthKey || activeMonth === currentMonthKey;
  const monthLabel = formatMonthLabel(activeMonth);
  const remainingDays = getRemainingDaysInMonth(activeMonth, currentMonthKey, todayDay);

  // Active comparison figures (MTD vs Previous Month vs YoY)
  const cmpCurrent: PeriodTotals =
    compareMode === "mtd"
      ? mtdComparison.current
      : { income: monthlySummary.income, expenses: monthlySummary.expenses, net: balance };
  const cmpBase: PeriodTotals =
    compareMode === "mtd"
      ? mtdComparison.previous
      : compareMode === "prev"
        ? prevSummary
        : yoySummary;
  const cmpIncomePct = calcDeltaPct(cmpCurrent.income, cmpBase.income);
  const cmpExpensePct = calcDeltaPct(cmpCurrent.expenses, cmpBase.expenses);
  const cmpNetDiff = cmpCurrent.net - cmpBase.net;

  const heroDeltaPct = calcDeltaPct(mtdComparison.current.expenses, mtdComparison.previous.expenses);

  const totalBudgetLimit = Number(budgetDrafts[TOTAL_BUDGET_KEY] ?? 0);
  const totalBudgetRatio = totalBudgetLimit > 0 ? monthlySummary.expenses / totalBudgetLimit : 0;
  const dailySafeSpend =
    totalBudgetLimit > monthlySummary.expenses
      ? (totalBudgetLimit - monthlySummary.expenses) / remainingDays
      : 0;

  // Smart daily alerts: uncategorized ('other'), budget >=80%/100%, due recurring items
  const uncategorizedCount = transactions.filter(
    (tx) => tx.direction !== "transfer" && (tx.category ?? "other") === "other",
  ).length;
  const budgetedCategories = expenseCategories
    .map((c) => {
      const lim = Number(budgetDrafts[c.id] ?? 0);
      return lim > 0
        ? {
          id: c.id,
          label: c.label,
          color: c.color,
          icon: c.icon ?? "pricetag-outline",
          spent: c.spent,
          limit: lim,
          ratio: c.spent / lim,
        }
        : null;
    })
    .filter(
      (
        x,
      ): x is {
        id: string;
        label: string;
        color: string;
        icon: string;
        spent: number;
        limit: number;
        ratio: number;
      } => Boolean(x),
    )
    .sort((a, b) => b.ratio - a.ratio);
  const alertCategories = budgetedCategories.filter((x) => x.ratio >= 0.8);
  const budgetAlerts: {
    id: string;
    label: string;
    color: string;
    icon?: string;
    spent: number;
    limit: number;
    ratio: number;
    isTotal?: boolean;
  }[] = [
    ...(totalBudgetLimit > 0 && totalBudgetRatio >= 0.8
      ? [
        {
          id: TOTAL_BUDGET_KEY,
          label: "Ngân sách tổng",
          color: totalBudgetRatio >= 1 ? "#d45842" : "#b87a1e",
          spent: monthlySummary.expenses,
          limit: totalBudgetLimit,
          ratio: totalBudgetRatio,
          isTotal: true,
        },
      ]
      : []),
    ...alertCategories,
  ].sort((a, b) => b.ratio - a.ratio);
  const exceededBudgetsCount = budgetAlerts.filter((b) => b.ratio >= 1).length;
  const warningBudgetsCount = budgetAlerts.filter((b) => b.ratio >= 0.8 && b.ratio < 1).length;
  const fmtBudgetPct = (ratio: number) => {
    const pct = Math.round(ratio * 100);
    return pct > 999 ? ">999%" : `${pct}%`;
  };
  const dueRecurring = recurringItems.filter(
    (r) => r.active && !r.appliedInMonth && (!isCurrentMonth || r.dayOfMonth <= todayDay),
  );

  const maxFlow = Math.max(monthlySummary.income, monthlySummary.expenses, 1);
  const incomeBarPct =
    monthlySummary.income > 0 ? Math.max(8, Math.round((monthlySummary.income / maxFlow) * 100)) : 0;
  const expenseBarPct =
    monthlySummary.expenses > 0 ? Math.max(8, Math.round((monthlySummary.expenses / maxFlow) * 100)) : 0;

  const sparkMax = Math.max(1, ...weeklyBuckets.map((b) => Math.max(b.income, b.expense)));
  const sparkHeights = weeklyBuckets.flatMap((b) => [
    Math.max(18, Math.round((b.income / sparkMax) * 100)),
    Math.max(18, Math.round((b.expense / sparkMax) * 100)),
  ]);

  const expenseDonutSlices = expenseCategories.map((c) => ({
    id: c.id,
    label: c.label,
    color: c.color,
    amount: c.spent,
    percentage: monthlySummary.expenses > 0 ? (c.spent / monthlySummary.expenses) * 100 : 0,
  }));

  const incomeDonutSlices = incomeCategories.map((c) => ({
    id: c.id,
    label: c.label,
    color: c.color,
    amount: c.earned ?? 0,
    percentage: monthlySummary.income > 0 ? ((c.earned ?? 0) / monthlySummary.income) * 100 : 0,
  }));

  const sourceExpenseDonut = sourceStats.map((s, idx) => ({
    id: s.source,
    label: s.source,
    color: getSourceColor(s.source, idx),
    amount: s.expenses,
    percentage: monthlySummary.expenses > 0 ? (s.expenses / monthlySummary.expenses) * 100 : 0,
  }));

  const recurringFixedExpense = recurringItems
    .filter((r) => r.active && r.direction === "expense")
    .reduce((sum, r) => sum + r.amount, 0);
  const recurringFixedIncome = recurringItems
    .filter((r) => r.active && r.direction === "income")
    .reduce((sum, r) => sum + r.amount, 0);

  const detailCategory: CategoryRow | null = selectedCategoryDetail
    ? categoryById.get(selectedCategoryDetail.id) ?? {
      id: selectedCategoryDetail.id,
      label: selectedCategoryDetail.id,
      color: "#6b7c74",
      icon: "apps-outline",
      direction: selectedCategoryDetail.direction,
      system: true,
      spent: 0,
      earned: 0,
    }
    : null;

  const detailTransactions = selectedCategoryDetail
    ? transactions.filter(
      (tx) =>
        (tx.category ?? "other") === selectedCategoryDetail.id &&
        tx.direction === selectedCategoryDetail.direction,
    )
    : [];

  const detailTotal = detailTransactions.reduce((sum, tx) => sum + tx.amount, 0);
  const detailAvg = detailTransactions.length > 0 ? detailTotal / detailTransactions.length : 0;
  const detailGrand =
    selectedCategoryDetail?.direction === "income"
      ? monthlySummary.income
      : monthlySummary.expenses;
  const detailPct = detailGrand > 0 ? Math.round((detailTotal / detailGrand) * 100) : 0;
  const detailWeekly = buildWeeklyBuckets(detailTransactions, activeMonth);

  const openDebtCountTotal =
    lendingSummary.openCount +
    (lendingSummary.debtOpenCount ?? 0) +
    (lendingSummary.holdingOpenCount ?? 0);
  const navItems: { id: NavPage; label: string; icon: ReactNode; badge?: number }[] = [
    { id: "overview", label: "Tổng quan", icon: <LayoutDashboard size={17} strokeWidth={2} /> },
    { id: "yearly", label: "Tổng kết năm", icon: <CalendarRange size={17} strokeWidth={2} /> },
    { id: "transactions", label: "Giao dịch", icon: <ArrowUpDown size={17} strokeWidth={2} /> },
    { id: "categories", label: "Danh mục", icon: <LayoutGrid size={17} strokeWidth={2} /> },
    { id: "sources", label: "Ngân hàng & Ví", icon: <Landmark size={17} strokeWidth={2} /> },
    { id: "budgets", label: "Ngân sách", icon: <Target size={17} strokeWidth={2} /> },
    { id: "recurring", label: "Định kỳ", icon: <Repeat size={17} strokeWidth={2} /> },
    {
      id: "lending",
      label: "Vay · Cầm hộ",
      icon: <HandCoins size={17} strokeWidth={2} />,
      badge: openDebtCountTotal > 0 ? openDebtCountTotal : undefined,
    },
  ];

  const filteredNewIcons =
    newIconGroup === "all"
      ? CATEGORY_ICON_OPTIONS
      : CATEGORY_ICON_OPTIONS.filter((i) => i.group === newIconGroup);
  const filteredEditIcons =
    editIconGroup === "all"
      ? CATEGORY_ICON_OPTIONS
      : CATEGORY_ICON_OPTIONS.filter((i) => i.group === editIconGroup);

  const renderTxRow = (item: Transaction, showTimeOnly = false) => {
    const cat = categoryById.get(item.category ?? "other");
    const isTransfer = item.direction === "transfer";
    const isLend = isTransfer && item.transferKind === "lend";
    const isRepay = isTransfer && item.transferKind === "repay";
    const isBorrow = isTransfer && item.transferKind === "borrow";
    const isPayback = isTransfer && item.transferKind === "payback";
    const isHoldIn = isTransfer && item.transferKind === "hold_in";
    const isHoldOut = isTransfer && item.transferKind === "hold_out";
    const isHoldKeep = isTransfer && item.transferKind === "hold_keep";
    const isExclude = isTransfer && item.transferKind === "exclude";
    const isDebtItem = isTransfer && isDebtTransferKind(item.transferKind);
    return (
      <article className="mf-tx-row" key={item.sourceEventId}>
        <div
          className={`mf-tx-icon ${item.direction}`}
          style={{
            background: isLend
              ? "#fef3e7"
              : isRepay
                ? "#e7f6ee"
                : isBorrow
                  ? "#eef2ff"
                  : isPayback
                    ? "#fdeeee"
                    : isHoldKeep
                      ? "#ecfdf5"
                      : isHoldIn || isHoldOut
                        ? "#e6f6f7"
                        : isExclude
                          ? "#f1f4f2"
                          : isTransfer
                            ? "#eef2f8"
                            : getSoftBgForColor(cat?.color ?? "#6b7c74"),
          }}
        >
          {isTransfer ? (
            <ArrowLeftRight
              size={17}
              color={
                isLend
                  ? "#b86b14"
                  : isRepay
                    ? "#1f7a4a"
                    : isBorrow
                      ? "#4f46e5"
                      : isPayback
                        ? "#c53f2a"
                        : isHoldKeep
                          ? "#047857"
                          : isHoldIn || isHoldOut
                            ? "#0f766e"
                            : isExclude
                              ? "#5c6d64"
                              : "#3b6cb7"
              }
              strokeWidth={2}
            />
          ) : (
            <CategoryIcon name={cat?.icon ?? "apps-outline"} size={18} color={cat?.color ?? "#6b7c74"} />
          )}
        </div>
        <div className="mf-tx-info">
          <b>
            {item.source}
            {isTransfer ? (
              <span
                className={`mf-tag ${isLend
                  ? "lend"
                  : isRepay
                    ? "repay"
                    : isBorrow
                      ? "borrow"
                      : isPayback
                        ? "payback"
                        : isHoldKeep
                          ? "hold_keep"
                          : isHoldIn || isHoldOut
                            ? "hold"
                            : isExclude
                              ? "exclude"
                              : "transfer"
                  }`}
              >
                {isLend
                  ? "Ứng hộ / Cho vay"
                  : isRepay
                    ? "Hoàn tiền / Thu nợ"
                    : isBorrow
                      ? "Đi vay / Mượn"
                      : isPayback
                        ? "Trả nợ đã vay"
                        : isHoldIn
                          ? "Nhận cầm hộ"
                          : isHoldOut
                            ? "Giao / Chuyển hộ"
                            : isHoldKeep
                              ? "Giữ lại (của tôi)"
                              : isExclude
                                ? "Không tính Thu/Chi"
                              : item.transferSide === "out"
                                ? "Chuyển đi"
                                : item.transferSide === "in"
                                  ? "Nhận về"
                                  : "Chuyển nội bộ"}
              </span>
            ) : null}
            {isDebtItem && item.counterpartyName ? (
              <span className="mf-tag counterparty">{item.counterpartyName}</span>
            ) : null}
            {item.isRecurring ? <span className="mf-tag recurring">Định kỳ</span> : null}
            {item.isManual && !item.isRecurring ? <span className="mf-tag">Thủ công</span> : null}
          </b>
          {item.message ? <p className="mf-tx-msg">{item.message}</p> : null}
          <small>
            {isHoldKeep
              ? "Không trừ ví · Không tính Thu/Chi"
              : isLend || isPayback || isHoldOut
                ? "Không tính vào Chi tháng"
                : isRepay || isBorrow || isHoldIn
                  ? "Không tính vào Thu tháng"
                  : isTransfer
                    ? "Không tính vào Thu/Chi"
                    : cat?.label ?? "Khác"}{" "}
            ·{" "}
            {showTimeOnly
              ? timeOnlyFormat.format(new Date(item.occurredAt))
              : dateFormat.format(new Date(item.occurredAt))}
            {item.note ? ` · ${item.note}` : ""}
          </small>
        </div>
        {!isTransfer ? (
          <select
            className="mf-inline-select"
            aria-label={`Đổi danh mục cho ${item.source}`}
            value={item.category ?? "other"}
            disabled={savingCategory === item.sourceEventId}
            onChange={(e) => void quickUpdateCategory(item.sourceEventId, e.target.value)}
          >
            {categorySummary.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : null}
        <strong className={`mf-tx-amount ${item.direction}`}>
          {hideBalances
            ? "•••••• ₫"
            : isTransfer
              ? `${item.transferSide === "in" ? "+" : item.transferSide === "out" ? "−" : ""}${formatVnd(item.amount)}`
              : `${item.direction === "income" ? "+" : "−"}${formatVnd(item.amount)}`}
        </strong>
        <div className="mf-row-actions">
          <button
            type="button"
            className="mf-icon-btn"
            title="Chỉnh sửa"
            onClick={() =>
              setTxModalState({
                open: true,
                editing: {
                  sourceEventId: item.sourceEventId,
                  source: item.source,
                  amount: item.amount,
                  direction: item.direction,
                  transferKind: item.transferKind,
                  counterpartyName: item.counterpartyName,
                  category: item.category ?? "other",
                  occurredAt: item.occurredAt,
                  message: item.message,
                  note: item.note,
                },
              })
            }
          >
            <Pencil size={15} />
          </button>
          <button
            type="button"
            className="mf-icon-btn danger"
            title="Xóa"
            onClick={async () => {
              if (!window.confirm(`Xóa giao dịch ${item.source} (${formatVnd(item.amount)})?`)) return;
              try {
                await deleteTransaction(item.sourceEventId);
              } catch (err) {
                setError(err instanceof Error ? err.message : "Không xóa được.");
              }
            }}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </article>
    );
  };

  return (
    <main className="mf-shell">
      <aside className="mf-sidebar">
        <div className="mf-brand">
          <KashLogo size={36} />
          <span className="mf-brand-wordmark">
            KASH<i className="mf-brand-dot">.</i>
          </span>
        </div>

        <div className="mf-nav-label">SỔ CHI TIÊU HẰNG NGÀY</div>
        <nav className="mf-nav" aria-label="Điều hướng">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`mf-nav-item ${page === item.id ? "active" : ""}`}
              onClick={() => {
                setPage(item.id);
                if (item.id !== "categories") setSelectedCategoryDetail(null);
              }}
            >
              <span className="mf-nav-icon">{item.icon}</span>
              <span>{item.label}</span>
              {item.badge ? <em className="mf-nav-badge">{item.badge}</em> : null}
            </button>
          ))}
        </nav>

        <div className="mf-sidebar-bottom">
          <div className="mf-sync-badge">
            <i /> Tự đồng bộ thông báo Android
          </div>
          <div className="mf-account-row">
            <span className="mf-avatar">{hideBalances ? "•" : accountMark}</span>
            <div className="mf-account-info">
              <b title={hideBalances ? undefined : account.email}>{maskEmail(account.email)}</b>
              <small>Đã đồng bộ MongoDB</small>
            </div>
            <button
              type="button"
              className="mf-logout-icon"
              onClick={logout}
              title="Đăng xuất"
              aria-label="Đăng xuất"
            >
              <LogOut size={16} />
            </button>
          </div>
          <div className="mf-sidebar-sec-actions">
            <button
              type="button"
              className="mf-revoke-others-btn"
              onClick={() => {
                setPwdError("");
                setPwdCurrent("");
                setPwdNew("");
                setPwdConfirm("");
                setPwdModalOpen(true);
              }}
            >
              <KeyRound size={13} /> Đổi mật khẩu
            </button>
            <button
              type="button"
              className="mf-revoke-others-btn"
              onClick={async () => {
                if (
                  !window.confirm(
                    "Thu hồi toàn bộ phiên đăng nhập trên các thiết bị khác (điện thoại / trình duyệt khác)? Phiên hiện tại vẫn giữ nguyên.",
                  )
                ) {
                  return;
                }
                const res = await fetch("/api/auth/logout", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ scope: "others" }),
                });
                if (res.ok) {
                  const data = (await res.json()) as { revokedCount?: number };
                  flashToast(
                    data.revokedCount
                      ? `Đã đăng xuất ${data.revokedCount} thiết bị khác.`
                      : "Không có thiết bị nào khác đang đăng nhập.",
                  );
                }
              }}
            >
              Đăng xuất thiết bị khác
            </button>
          </div>
        </div>
      </aside>

      <section className="mf-content">
        {/* Mobile-only top brand + account/logout bar (visible <= 780px when sidebar hides) */}
        <div className="mf-mobile-brandbar">
          <div className="mf-mobile-brand-left">
            <KashLogo size={30} />
            <div className="mf-mobile-brand-text">
              <span className="mf-brand-wordmark sm">
                KASH<i className="mf-brand-dot">.</i>
              </span>
              <small title={hideBalances ? undefined : account.email}>
                {maskEmail(account.email)}
              </small>
            </div>
          </div>
          <div className="mf-mobile-brand-actions">
            <button
              type="button"
              className={`mf-icon-btn ${hideBalances ? "privacy-on" : ""}`}
              onClick={toggleHideBalances}
              title={hideBalances ? "Hiện số tiền" : "Ẩn số tiền"}
              aria-label={hideBalances ? "Hiện số tiền" : "Ẩn số tiền"}
            >
              {hideBalances ? <Eye size={16} /> : <EyeOff size={16} />}
            </button>
            <button
              type="button"
              className="mf-icon-btn"
              onClick={() => {
                setPwdError("");
                setPwdCurrent("");
                setPwdNew("");
                setPwdConfirm("");
                setPwdModalOpen(true);
              }}
              title="Đổi mật khẩu"
              aria-label="Đổi mật khẩu"
            >
              <KeyRound size={16} />
            </button>
            <button
              type="button"
              className="mf-icon-btn danger"
              onClick={logout}
              title="Đăng xuất"
              aria-label="Đăng xuất"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>

        <header className="mf-topbar">
          <div>
            <span className="mf-eyebrow">{todayLabel.toLocaleUpperCase("vi-VN")}</span>
            <h1>
              {page === "overview" && (
                <>
                  Tổng quan thu chi{" "}
                  <span className="mf-sparkle">
                    <Sparkles size={19} strokeWidth={2} />
                  </span>
                </>
              )}
              {page === "transactions" && "Sổ giao dịch"}
              {page === "categories" &&
                (detailCategory ? `Danh mục: ${detailCategory.label}` : "Danh mục & Quy tắc")}
              {page === "sources" && "Thống kê Ngân hàng & Ví"}
              {page === "budgets" && "Ngân sách chi tiêu"}
              {page === "recurring" && "Khoản thu chi định kỳ"}
              {page === "lending" && "Theo dõi Vay, Cho vay & Cầm hộ"}
              {page === "yearly" && `Tổng kết năm ${selectedYear}`}
            </h1>
          </div>

          <div className="mf-topbar-controls">
            <div className="mf-month-switcher">
              <button
                type="button"
                aria-label="Tháng trước"
                onClick={() => setSelectedMonth(shiftMonthKey(activeMonth || currentMonthKey, -1))}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                className="mf-month-label"
                onClick={() => {
                  if (!isCurrentMonth && currentMonthKey) setSelectedMonth(currentMonthKey);
                }}
              >
                <span>{monthLabel}</span>
                {!isCurrentMonth ? <em>Hôm nay</em> : null}
              </button>
              <button
                type="button"
                aria-label="Tháng sau"
                disabled={isCurrentMonth}
                onClick={() => setSelectedMonth(shiftMonthKey(activeMonth || currentMonthKey, 1))}
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <button
              type="button"
              className={`mf-btn-ghost mf-hide-mobile-privacy ${hideBalances ? "privacy-on" : ""}`}
              onClick={toggleHideBalances}
              title="Ẩn / hiện số tiền"
            >
              {hideBalances ? (
                <>
                  <Eye size={15} /> Hiện số
                </>
              ) : (
                <>
                  <EyeOff size={15} /> Ẩn số
                </>
              )}
            </button>

            <button
              type="button"
              className="mf-btn-ghost"
              onClick={() => triggerCsvExport("month")}
              title="Xuất file CSV mở bằng Excel"
            >
              <Download size={15} /> CSV
            </button>

            <button
              type="button"
              className="mf-btn-primary"
              onClick={() =>
                setTxModalState({
                  open: true,
                  editing: null,
                  defaultCategory: selectedCategoryDetail?.id,
                  defaultDirection: selectedCategoryDetail?.direction,
                })
              }
            >
              <Plus size={16} /> Thêm GD
            </button>
          </div>
        </header>

        <nav className="mf-mobile-nav" aria-label="Điều hướng di động">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={page === item.id ? "active" : ""}
              onClick={() => {
                setPage(item.id);
                if (item.id !== "categories") setSelectedCategoryDetail(null);
              }}
            >
              <span>{item.icon}</span>
              <small>{item.label}</small>
            </button>
          ))}
        </nav>

        {toast ? <div className="mf-toast">{toast}</div> : null}

        {error ? (
          <div className="mf-notice" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => void loadDashboard(selectedMonth)}>
              Thử lại
            </button>
          </div>
        ) : null}

        {/* ==================== PAGE 1: OVERVIEW ==================== */}
        {page === "overview" ? (() => {
          const isInitialLoading = !loadedMonth && loading;
          return (
            <>
              <section className="mf-summary-grid">
                <article className="mf-balance-card">
                  <div className="mf-balance-top">
                    <span>SỐ DƯ {monthLabel.toUpperCase()}</span>
                    <span className="mf-period-tag">
                      {isInitialLoading
                        ? "Đang tải…"
                        : loading
                          ? `${monthlySummary.transactionCount} GD · Đang đồng bộ…`
                          : `${monthlySummary.transactionCount} GD thu/chi${monthlySummary.income > 0 ? ` · Tiết kiệm ${monthlySummary.savingsRate}%` : ""}`}
                    </span>
                  </div>
                  <strong>
                    {isInitialLoading ? "Đang tải dữ liệu…" : showMoney(balance, { signed: "net" })}
                  </strong>
                  <div className="mf-balance-bottom">
                    <div className="mf-balance-meta-col">
                      {isInitialLoading ? (
                        <span className="mf-balance-foot">Đang đồng bộ giao dịch từ máy chủ…</span>
                      ) : heroDeltaPct !== null ? (
                        <span className={`mf-delta-pill ${heroDeltaPct <= 0 ? "good" : "warn"}`}>
                          {heroDeltaPct <= 0 ? (
                            <>
                              <TrendingDown size={13} /> Chi cùng kỳ giảm
                            </>
                          ) : (
                            <>
                              <TrendingUp size={13} /> Chi cùng kỳ tăng
                            </>
                          )}{" "}
                          {Math.abs(heroDeltaPct)}% (ngày 1–{mtdComparison.dayCutoff})
                        </span>
                      ) : (
                        <span className="mf-balance-foot">Thu nhập trừ chi tiêu</span>
                      )}
                      {!isInitialLoading &&
                        (monthlySummary.transferCount > 0 ||
                          monthlySummary.lentTotal > 0 ||
                          monthlySummary.repaidTotal > 0 ||
                          monthlySummary.borrowedTotal > 0 ||
                          monthlySummary.paidBackTotal > 0) ? (
                        <p className="mf-balance-foot mf-balance-transfer-note">
                          {[
                            monthlySummary.transferCount > 0
                              ? `Đã tách riêng ${monthlySummary.transferCount} lượt chuyển nội bộ`
                              : "",
                            monthlySummary.lentTotal > 0
                              ? `Ứng hộ ${showCompact(monthlySummary.lentTotal)}`
                              : "",
                            monthlySummary.repaidTotal > 0
                              ? `Thu hoàn ${showCompact(monthlySummary.repaidTotal)}`
                              : "",
                            monthlySummary.borrowedTotal > 0
                              ? `Đi vay ${showCompact(monthlySummary.borrowedTotal)}`
                              : "",
                            monthlySummary.paidBackTotal > 0
                              ? `Trả nợ ${showCompact(monthlySummary.paidBackTotal)}`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="mf-sparkline" aria-hidden="true">
                      {sparkHeights.map((h, i) => (
                        <i key={i} style={{ height: `${h}%` }} />
                      ))}
                    </div>
                  </div>
                </article>

                <article
                  className="mf-stat-card clickable"
                  onClick={() => {
                    setCatSubTab("income");
                    setSelectedCategoryDetail(null);
                    setPage("categories");
                  }}
                >
                  <div className="mf-stat-head">
                    <span>Tiền vào (Thu)</span>
                    <span className="mf-stat-icon income">
                      <ArrowDownLeft size={16} />
                    </span>
                  </div>
                  <strong className="income">
                    {isInitialLoading ? "Đang tải…" : showMoney(monthlySummary.income, { signed: "income" })}
                  </strong>
                  <small>Tổng thu nhập trong {monthLabel}</small>
                  <div className="mf-mini-bar">
                    <i style={{ width: `${isInitialLoading ? 0 : incomeBarPct}%`, background: "#258750" }} />
                  </div>
                </article>

                <article
                  className="mf-stat-card clickable"
                  onClick={() => {
                    setCatSubTab("expense");
                    setSelectedCategoryDetail(null);
                    setPage("categories");
                  }}
                >
                  <div className="mf-stat-head">
                    <span>Tiền ra (Chi)</span>
                    <span className="mf-stat-icon expense">
                      <ArrowUpRight size={16} />
                    </span>
                  </div>
                  <strong className="expense">
                    {isInitialLoading ? "Đang tải…" : showMoney(monthlySummary.expenses, { signed: "expense" })}
                  </strong>
                  <small>
                    {isInitialLoading
                      ? "Đang đồng bộ…"
                      : recurringFixedExpense > 0
                        ? `Chi cố định ~${showCompact(recurringFixedExpense)}/tháng`
                        : "Tổng chi đã phân loại"}
                  </small>
                  <div className="mf-mini-bar">
                    <i style={{ width: `${isInitialLoading ? 0 : expenseBarPct}%`, background: "#d45842" }} />
                  </div>
                </article>
              </section>

              {/* OVERVIEW WALLET BALANCES STRIP */}
              {isInitialLoading ? (
                <section className="mf-panel mf-ov-wallets-loading">
                  <span className="mf-spinner" aria-hidden="true" />
                  <span>Đang tải danh sách ví & số dư…</span>
                </section>
              ) : accounts.length > 0 ? (
                <section className="mf-panel mf-ov-wallets">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Số dư các ví & ngân hàng ({accounts.length})</h2>
                      <small className="mf-ov-wallet-total">
                        Tổng số dư các ví:{" "}
                        <b>
                          {hideBalances
                            ? "•••••• ₫"
                            : formatVnd(
                              accounts.reduce(
                                (sum, a) => sum + (a.currentBalance ?? a.initialBalance ?? 0),
                                0,
                              ),
                            )}
                        </b>
                      </small>
                    </div>
                    <button
                      type="button"
                      className="mf-btn-soft"
                      onClick={() => setPage("sources")}
                    >
                      Khớp & Quản lý →
                    </button>
                  </div>
                  <div className="mf-ov-wallet-grid">
                    {accounts.map((acc) => {
                      const curBal = acc.currentBalance ?? acc.initialBalance ?? 0;
                      return (
                        <button
                          key={acc.id}
                          type="button"
                          className="mf-ov-wallet-card"
                          onClick={() => {
                            setFilterSource(acc.name);
                            setPage("transactions");
                          }}
                        >
                          <div className="mf-ov-wallet-top">
                            <span
                              className="mf-acc-preset-badge"
                              style={{ background: `${acc.color}1c`, color: acc.color }}
                            >
                              <AccountTypeIcon type={acc.type} size={15} color={acc.color} />
                            </span>
                            <small>{ACCOUNT_TYPE_LABELS[acc.type]}</small>
                          </div>
                          <b className="mf-ov-wallet-name" title={acc.name}>
                            {acc.name}
                          </b>
                          <strong className={`mf-ov-wallet-bal ${curBal < 0 ? "expense" : ""}`}>
                            {hideBalances ? "•••••• ₫" : formatVnd(curBal)}
                          </strong>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {/* SMART DAILY ALERTS: Uncategorized Triage, Budget Warnings, Due Recurring, Open Lending/Payable */}
              {uncategorizedCount > 0 ||
                budgetAlerts.length > 0 ||
                dueRecurring.length > 0 ||
                lendingSummary.outstanding > 0 ||
                (lendingSummary.debtOutstanding ?? 0) > 0 ||
                (lendingSummary.holdingOutstanding ?? 0) > 0 ? (
                <section className="mf-alerts-stack">
                  {lendingSummary.outstanding > 0 ? (
                    <div className="mf-alert-banner lending">
                      <HandCoins size={17} />
                      <div className="mf-alert-text">
                        <b>
                          Còn phải thu {showMoney(lendingSummary.outstanding)} ({lendingSummary.openCount}{" "}
                          đối tượng chưa trả đủ)
                        </b>
                        <small>
                          Tổng đã ứng xuyên tháng {showMoney(lendingSummary.totalLent)} · Đã thu hoàn{" "}
                          {showMoney(lendingSummary.totalRepaid)}.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="mf-btn-soft"
                        onClick={() => {
                          setLendingMode("receivable");
                          setPage("lending");
                        }}
                      >
                        Theo dõi & Thu nợ <ArrowRight size={13} />
                      </button>
                    </div>
                  ) : null}
                  {(lendingSummary.debtOutstanding ?? 0) > 0 ? (
                    <div className="mf-alert-banner payable">
                      <HandCoins size={17} />
                      <div className="mf-alert-text">
                        <b>
                          Bạn đang vay {showMoney(lendingSummary.debtOutstanding ?? 0)} (
                          {lendingSummary.debtOpenCount ?? 0} khoản chưa trả hết)
                        </b>
                        <small>
                          Tổng đã vay {showMoney(lendingSummary.totalBorrowed ?? 0)} · Đã trả{" "}
                          {showMoney(lendingSummary.totalPaidBack ?? 0)}.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="mf-btn-soft"
                        onClick={() => {
                          setLendingMode("payable");
                          setPage("lending");
                        }}
                      >
                        Xem & Trả nợ <ArrowRight size={13} />
                      </button>
                    </div>
                  ) : null}
                  {(lendingSummary.holdingOutstanding ?? 0) > 0 ? (
                    <div className="mf-alert-banner holding">
                      <HandCoins size={17} />
                      <div className="mf-alert-text">
                        <b>
                          Đang cầm hộ {showMoney(lendingSummary.holdingOutstanding ?? 0)} (
                          {lendingSummary.holdingOpenCount ?? 0} khoản chưa giao đủ)
                        </b>
                        <small>
                          Tổng đã nhận cầm hộ {showMoney(lendingSummary.totalHeld ?? 0)} · Đã giao / chuyển hộ{" "}
                          {showMoney(lendingSummary.totalDisbursed ?? 0)}.
                        </small>
                      </div>
                      <button
                        type="button"
                        className="mf-btn-soft"
                        onClick={() => {
                          setLendingMode("holding");
                          setPage("lending");
                        }}
                      >
                        Xem & Giao hộ <ArrowRight size={13} />
                      </button>
                    </div>
                  ) : null}
                  {uncategorizedCount > 0 ? (
                    <div className="mf-alert-banner info">
                      <Tags size={17} />
                      <div className="mf-alert-text">
                        <b>Có {uncategorizedCount} giao dịch chưa phân loại (“Khác”)</b>
                        <small>Gán đúng danh mục để biểu đồ và so sánh tháng chính xác 100%.</small>
                      </div>
                      <button
                        type="button"
                        className="mf-btn-soft"
                        onClick={() => {
                          setFilterDir("all");
                          setFilterSource("all");
                          setSearchQuery("");
                          setFilterCategory("other");
                          setPage("transactions");
                        }}
                      >
                        Phân loại nhanh <ArrowRight size={13} />
                      </button>
                    </div>
                  ) : null}

                  {budgetAlerts.length > 0 ? (
                    <div
                      className={`mf-alert-banner mf-alert-budget ${exceededBudgetsCount > 0 ? "danger" : "warn"
                        }`}
                    >
                      <div className="mf-alert-budget-top">
                        <AlertTriangle size={17} />
                        <div className="mf-alert-text">
                          <b>
                            {exceededBudgetsCount > 0 && warningBudgetsCount > 0
                              ? `${exceededBudgetsCount} ngân sách vượt mức · ${warningBudgetsCount} sắp chạm ngưỡng`
                              : exceededBudgetsCount > 1
                                ? `Có ${exceededBudgetsCount} ngân sách đang vượt hạn mức`
                                : exceededBudgetsCount === 1
                                  ? `${budgetAlerts[0].label} đã dùng ${fmtBudgetPct(budgetAlerts[0].ratio)} hạn mức`
                                  : warningBudgetsCount > 1
                                    ? `Có ${warningBudgetsCount} ngân sách đã dùng ≥80% hạn mức`
                                    : `${budgetAlerts[0].label} đã dùng ${fmtBudgetPct(budgetAlerts[0].ratio)} hạn mức`}
                          </b>
                          <small>Bấm vào từng ngân sách bên dưới để xem chi tiết hoặc điều chỉnh hạn mức.</small>
                        </div>
                        <button
                          type="button"
                          className="mf-btn-soft"
                          onClick={() => setPage("budgets")}
                        >
                          Quản lý ngân sách <ArrowRight size={13} />
                        </button>
                      </div>
                      <div className="mf-alert-budget-chips">
                        {budgetAlerts.map((item) => {
                          const over = item.ratio >= 1;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              className={`mf-alert-chip ${over ? "danger" : "warn"}`}
                              onClick={() => {
                                if (item.isTotal) setPage("budgets");
                                else openCategoryDetail(item.id, "expense");
                              }}
                            >
                              {item.isTotal ? (
                                <Target size={13} />
                              ) : (
                                <CategoryIcon
                                  name={item.icon ?? "pricetag-outline"}
                                  size={13}
                                  color={over ? "#b83b27" : "#946218"}
                                />
                              )}
                              <span>{item.label}</span>
                              <strong>{fmtBudgetPct(item.ratio)}</strong>
                              <em>
                                ({showCompact(item.spent)}/{showCompact(item.limit)})
                              </em>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {dueRecurring.length > 0 ? (
                    <div className="mf-alert-banner warn">
                      <Bell size={17} />
                      <div className="mf-alert-text">
                        <b>
                          {dueRecurring.length} khoản định kỳ đến ngày chưa ghi vào {monthLabel}
                        </b>
                        <small>
                          {dueRecurring
                            .slice(0, 3)
                            .map((r) => `${r.title} (ngày ${r.dayOfMonth})`)
                            .join(", ")}
                          {dueRecurring.length > 3 ? "…" : ""}
                        </small>
                      </div>
                      {dueRecurring.some((r) => !r.isVariable && r.amount > 0) ? (
                        <button
                          type="button"
                          className="mf-btn-primary"
                          disabled={savingRecurring}
                          onClick={() =>
                            void handleApplyRecurring(
                              dueRecurring
                                .filter((r) => !r.isVariable && r.amount > 0)
                                .map((r) => r.id),
                            )
                          }
                        >
                          <CheckCheck size={14} /> Ghi khoản cố định
                        </button>
                      ) : null}
                      {dueRecurring.some((r) => r.isVariable || r.amount <= 0) ? (
                        <button
                          type="button"
                          className="mf-btn-soft"
                          onClick={() => setPage("recurring")}
                        >
                          Nhập tiền hóa đơn <ArrowRight size={13} />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </section>
              ) : null}

              {/* PACKAGE A: Multi-period Comparison Panel (MTD / Previous Month / YoY) */}
              <section className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>So sánh với các kỳ trước</h2>
                    <p>
                      {compareMode === "mtd"
                        ? `Cùng kỳ ngày 1–${mtdComparison.dayCutoff} tháng này so với ngày 1–${mtdComparison.dayCutoff} tháng trước`
                        : compareMode === "prev"
                          ? `Toàn bộ ${monthLabel} so với cả tháng trước`
                          : `Cùng kỳ năm trước: ${monthLabel} so với ${formatMonthLabel(yoySummary.month)}`}
                    </p>
                  </div>
                  <div className="mf-mini-toggle">
                    <button
                      type="button"
                      className={compareMode === "mtd" ? "active" : ""}
                      onClick={() => setCompareMode("mtd")}
                    >
                      Cùng kỳ (MTD)
                    </button>
                    <button
                      type="button"
                      className={compareMode === "prev" ? "active" : ""}
                      onClick={() => setCompareMode("prev")}
                    >
                      Tháng trước
                    </button>
                    <button
                      type="button"
                      className={compareMode === "yoy" ? "active" : ""}
                      onClick={() => setCompareMode("yoy")}
                    >
                      Năm trước
                    </button>
                  </div>
                </div>

                <div className="mf-compare-grid">
                  <div className="mf-compare-box">
                    <span>Tiền vào</span>
                    <strong className="income">{showMoney(cmpCurrent.income)}</strong>
                    <div className="mf-compare-foot">
                      <small>Kỳ trước: {showCompact(cmpBase.income)}</small>
                      {cmpIncomePct !== null ? (
                        <em className={cmpIncomePct >= 0 ? "good" : "bad"}>
                          {cmpIncomePct >= 0 ? `+${cmpIncomePct}%` : `${cmpIncomePct}%`}
                        </em>
                      ) : (
                        <em className="neutral">Mới</em>
                      )}
                    </div>
                  </div>

                  <div className="mf-compare-box">
                    <span>Tiền ra</span>
                    <strong className="expense">{showMoney(cmpCurrent.expenses)}</strong>
                    <div className="mf-compare-foot">
                      <small>Kỳ trước: {showCompact(cmpBase.expenses)}</small>
                      {cmpExpensePct !== null ? (
                        <em className={cmpExpensePct <= 0 ? "good" : "bad"}>
                          {cmpExpensePct > 0 ? `+${cmpExpensePct}%` : `${cmpExpensePct}%`}
                        </em>
                      ) : (
                        <em className="neutral">Mới</em>
                      )}
                    </div>
                  </div>

                  <div className="mf-compare-box">
                    <span>Tiết kiệm ròng (Thu − Chi)</span>
                    <strong className={cmpCurrent.net >= 0 ? "income" : "expense"}>
                      {showMoney(cmpCurrent.net, { signed: "net" })}
                    </strong>
                    <div className="mf-compare-foot">
                      <small>Kỳ trước: {showCompact(cmpBase.net)}</small>
                      <em className={cmpNetDiff >= 0 ? "good" : "bad"}>
                        {cmpNetDiff >= 0 ? `+${showCompact(cmpNetDiff)}` : showCompact(cmpNetDiff)}
                      </em>
                    </div>
                  </div>
                </div>
              </section>

              {/* PACKAGE A: 6-Month Trend Chart + Donut Chart */}
              <section className="mf-two-col">
                <div className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Xu hướng 6 tháng gần nhất</h2>
                      <p>Bấm vào từng tháng để chuyển nhanh sang tháng đó</p>
                    </div>
                  </div>
                  <SixMonthTrendChart
                    points={trend6Months}
                    activeMonth={activeMonth}
                    masked={hideBalances}
                    onSelectMonth={(m) => setSelectedMonth(m)}
                  />
                </div>

                <div className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Cơ cấu theo danh mục</h2>
                      <p>Bấm vào danh mục để mở trang chi tiết riêng</p>
                    </div>
                    <div className="mf-mini-toggle">
                      <button
                        type="button"
                        className={overviewDonutMode === "expense" ? "active" : ""}
                        onClick={() => setOverviewDonutMode("expense")}
                      >
                        Chi tiêu
                      </button>
                      <button
                        type="button"
                        className={overviewDonutMode === "income" ? "active" : ""}
                        onClick={() => setOverviewDonutMode("income")}
                      >
                        Thu nhập
                      </button>
                    </div>
                  </div>
                  <DonutChart
                    items={overviewDonutMode === "expense" ? expenseDonutSlices : incomeDonutSlices}
                    total={
                      overviewDonutMode === "expense"
                        ? monthlySummary.expenses
                        : monthlySummary.income
                    }
                    centerLabel={overviewDonutMode === "expense" ? "Tổng chi" : "Tổng thu"}
                    maxLegend={5}
                    masked={hideBalances}
                    onSelect={(id) => openCategoryDetail(id, overviewDonutMode)}
                  />
                </div>
              </section>

              {/* Weekly Bar Chart + Bank/E-Wallet Stats */}
              <section className="mf-two-col">
                <div className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Biểu đồ thu chi theo tuần</h2>
                      <p>Dòng tiền từng tuần trong {monthLabel}</p>
                    </div>
                  </div>
                  <WeeklyBarChart buckets={weeklyBuckets} mode="both" masked={hideBalances} />
                </div>

                <div className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Ngân hàng & Ví điện tử</h2>
                      <p>Tổng thu chi từng nguồn tiền trong {monthLabel}</p>
                    </div>
                    <button type="button" className="mf-text-btn" onClick={() => setPage("sources")}>
                      Chi tiết <ArrowRight size={14} />
                    </button>
                  </div>

                  {sourceStats.length === 0 ? (
                    <div className="mf-empty-compact">
                      <p>Chưa có giao dịch từ ngân hàng hoặc ví điện tử nào trong {monthLabel}.</p>
                    </div>
                  ) : (
                    <div className="mf-source-mini-list">
                      {sourceStats.slice(0, 4).map((src, idx) => (
                        <button
                          key={src.source}
                          type="button"
                          className="mf-source-mini-row"
                          onClick={() => openSourceTransactions(src.source)}
                        >
                          <span
                            className="mf-source-badge"
                            style={{ background: getSourceColor(src.source, idx) }}
                          >
                            {src.source.slice(0, 2).toUpperCase()}
                          </span>
                          <span className="mf-source-mid">
                            <b>{src.source}</b>
                            <small>{src.count} giao dịch</small>
                          </span>
                          <span className="mf-source-nums">
                            {src.income > 0 ? <em className="income">+{showCompact(src.income)}</em> : null}
                            {src.expenses > 0 ? (
                              <em className="expense">−{showCompact(src.expenses)}</em>
                            ) : null}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>

              {/* Overview Monthly Budgets Summary (Total + All Tracked Category Budgets) */}
              <section className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Ngân sách chi tháng</h2>
                    <p>
                      {totalBudgetLimit > 0 || budgetedCategories.length > 0
                        ? `Đang theo dõi ${(totalBudgetLimit > 0 ? 1 : 0) + budgetedCategories.length} hạn mức${exceededBudgetsCount > 0 ? ` · ${exceededBudgetsCount} vượt mức` : ""
                        }`
                        : `Đặt giới hạn chi tiêu cho ${monthLabel} để theo dõi sát hơn`}
                    </p>
                  </div>
                  <button type="button" className="mf-text-btn" onClick={() => setPage("budgets")}>
                    {totalBudgetLimit > 0 || budgetedCategories.length > 0 ? "Quản lý ngân sách" : "+ Đặt ngân sách"}{" "}
                    <ArrowRight size={14} />
                  </button>
                </div>

                {totalBudgetLimit === 0 && budgetedCategories.length === 0 ? (
                  <div className="mf-empty-compact">
                    <p>Chưa thiết lập ngân sách tháng hoặc hạn mức từng danh mục.</p>
                  </div>
                ) : (
                  <div className="mf-ov-budget-wrap">
                    {totalBudgetLimit > 0 ? (
                      <div
                        className={`mf-ov-budget-total ${totalBudgetRatio >= 1 ? "danger" : totalBudgetRatio >= 0.8 ? "warn" : ""
                          }`}
                        onClick={() => setPage("budgets")}
                      >
                        <div className="mf-ov-budget-head">
                          <div className="mf-ov-budget-title">
                            <Target size={16} />
                            <b>Ngân sách tổng tháng</b>
                            <span
                              className={`mf-ov-pct ${totalBudgetRatio >= 1
                                ? "danger"
                                : totalBudgetRatio >= 0.8
                                  ? "warn"
                                  : "ok"
                                }`}
                            >
                              Đã dùng {fmtBudgetPct(totalBudgetRatio)}
                            </span>
                          </div>
                          <span className="mf-ov-budget-nums">
                            <strong>{showMoney(monthlySummary.expenses)}</strong> /{" "}
                            {showMoney(totalBudgetLimit)}
                          </span>
                        </div>
                        <div className="mf-progress-track">
                          <i
                            style={{
                              width: `${Math.min(100, Math.round(totalBudgetRatio * 100))}%`,
                              background:
                                totalBudgetRatio >= 1
                                  ? "#d45842"
                                  : totalBudgetRatio >= 0.8
                                    ? "#d99026"
                                    : "#258750",
                            }}
                          />
                        </div>
                        <div className="mf-ov-budget-foot">
                          <small
                            className={
                              totalBudgetRatio >= 1
                                ? "expense"
                                : totalBudgetRatio >= 0.8
                                  ? "warn-txt"
                                  : "income"
                            }
                          >
                            {totalBudgetRatio >= 1
                              ? `Vượt ${showMoney(monthlySummary.expenses - totalBudgetLimit)} (+${Math.round((totalBudgetRatio - 1) * 100)}%)`
                              : `Còn ${showMoney(totalBudgetLimit - monthlySummary.expenses)}`}
                          </small>
                          {dailySafeSpend > 0 ? (
                            <small>An toàn ~{showCompact(dailySafeSpend)}/ngày</small>
                          ) : null}
                        </div>
                      </div>
                    ) : null}

                    {budgetedCategories.length > 0 ? (
                      <div className="mf-ov-budget-grid">
                        {budgetedCategories.map((b) => {
                          const over = b.ratio >= 1;
                          const warn = b.ratio >= 0.8 && b.ratio < 1;
                          const barColor = over ? "#d45842" : warn ? "#d99026" : b.color;
                          return (
                            <button
                              key={b.id}
                              type="button"
                              className={`mf-ov-budget-item ${over ? "danger" : warn ? "warn" : ""}`}
                              onClick={() => openCategoryDetail(b.id, "expense")}
                            >
                              <div className="mf-ov-budget-item-top">
                                <span
                                  className="mf-ov-budget-ico"
                                  style={{ background: getSoftBgForColor(b.color) }}
                                >
                                  <CategoryIcon name={b.icon} size={15} color={b.color} />
                                </span>
                                <div className="mf-ov-budget-item-title">
                                  <b>{b.label}</b>
                                  <small>
                                    {showCompact(b.spent)} / {showCompact(b.limit)}
                                  </small>
                                </div>
                                <span
                                  className={`mf-ov-pct ${over ? "danger" : warn ? "warn" : "ok"}`}
                                >
                                  Đã dùng {fmtBudgetPct(b.ratio)}
                                </span>
                              </div>
                              <div className="mf-progress-track">
                                <i
                                  style={{
                                    width: `${Math.min(100, Math.round(b.ratio * 100))}%`,
                                    background: barColor,
                                  }}
                                />
                              </div>
                              <div className="mf-ov-budget-foot">
                                <small className={over ? "expense" : warn ? "warn-txt" : ""}>
                                  {over
                                    ? `Vượt ${showMoney(b.spent - b.limit)} (+${Math.round((b.ratio - 1) * 100)}%)`
                                    : `Còn ${showMoney(b.limit - b.spent)}`}
                                </small>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                )}
              </section>

              {/* Recent Transactions */}
              <section className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Giao dịch gần đây</h2>
                    <p>6 giao dịch mới nhất trong {monthLabel}</p>
                  </div>
                  <button
                    type="button"
                    className="mf-text-btn"
                    onClick={() => setPage("transactions")}
                  >
                    Xem tất cả ({transactions.length}) <ArrowRight size={14} />
                  </button>
                </div>
                {isInitialLoading ? (
                  <div className="mf-empty-state">
                    <span className="mf-spinner" aria-hidden="true" />
                    <b>Đang tải giao dịch…</b>
                    <small>Đang đồng bộ dữ liệu thu chi từ máy chủ.</small>
                  </div>
                ) : transactions.length === 0 ? (
                  <div className="mf-empty-state">
                    <span className="mf-empty-icon">
                      <Inbox size={26} />
                    </span>
                    <b>Chưa có giao dịch trong {monthLabel}</b>
                    <small>Bật quyền đọc thông báo trên app Android hoặc bấm “Thêm GD”.</small>
                  </div>
                ) : (
                  <div className="mf-tx-list">
                    {transactions.slice(0, 6).map((item) => renderTxRow(item, false))}
                  </div>
                )}
              </section>
            </>
          );
        })() : null}

        {/* ==================== PAGE 2: TRANSACTIONS (GROUPED BY DAY + CSV EXPORT) ==================== */}
        {page === "transactions" ? (
          <section className="mf-panel">
            <div className="mf-panel-head">
              <div>
                <h2>
                  Sổ giao dịch · {searchScope === "all" ? "Tất cả các tháng" : monthLabel}
                </h2>
                <p>
                  {searchScope === "all"
                    ? loadingGlobalSearch
                      ? "Đang tìm kiếm trên toàn bộ lịch sử…"
                      : "Đang tìm kiếm xuyên suốt mọi tháng (tối đa 500 giao dịch gần nhất)"
                    : "Gom nhóm theo từng ngày để xem nhanh mức chi trong ngày"}
                </p>
              </div>
              <div className="mf-export-row">
                <div className="mf-mini-toggle">
                  <button
                    type="button"
                    className={searchScope === "month" ? "active" : ""}
                    onClick={() => setSearchScope("month")}
                  >
                    Tháng này
                  </button>
                  <button
                    type="button"
                    className={searchScope === "all" ? "active" : ""}
                    onClick={() => setSearchScope("all")}
                  >
                    Tất cả các tháng
                  </button>
                </div>
                <button
                  type="button"
                  className="mf-btn-soft"
                  onClick={() => triggerCsvExport("month")}
                >
                  <Download size={14} /> Xuất CSV tháng
                </button>
                <button
                  type="button"
                  className="mf-btn-ghost"
                  onClick={() => triggerCsvExport("year")}
                >
                  <Download size={14} /> Xuất cả năm
                </button>
              </div>
            </div>

            <div className="mf-filters-grid">
              <label>
                Tìm kiếm
                <input
                  type="search"
                  placeholder="Ngân hàng, tin nhắn, danh mục, ghi chú…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </label>
              <label>
                Loại giao dịch
                <select
                  value={filterDir}
                  onChange={(e) =>
                    setFilterDir(e.target.value as "all" | "expense" | "income" | "transfer")
                  }
                >
                  <option value="all">Tất cả</option>
                  <option value="expense">Tiền ra (Chi)</option>
                  <option value="income">Tiền vào (Thu)</option>
                  <option value="transfer">Chuyển nội bộ</option>
                </select>
              </label>
              <label>
                Danh mục
                <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
                  <option value="all">Mọi danh mục</option>
                  {categorySummary.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ngân hàng / Ví
                <select value={filterSource} onChange={(e) => setFilterSource(e.target.value)}>
                  <option value="all">Tất cả nguồn</option>
                  {sourceStats.map((s) => (
                    <option key={s.source} value={s.source}>
                      {s.source} ({s.count})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mf-filter-summary">
              <span>
                Hiển thị <b>{visibleTransactions.length}</b> giao dịch
                {filterDir !== "all" || filterCategory !== "all" || filterSource !== "all" || searchQuery ? (
                  <button
                    type="button"
                    className="mf-reset-btn"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterDir("all");
                      setFilterCategory("all");
                      setFilterSource("all");
                    }}
                  >
                    Xóa bộ lọc
                  </button>
                ) : null}
              </span>
              <span className="mf-filter-totals">
                <b className="income">{showMoney(filteredSummary.income, { signed: "income" })}</b>
                <i>·</i>
                <b className="expense">{showMoney(filteredSummary.expense, { signed: "expense" })}</b>
              </span>
            </div>

            {!loadedMonth && loading ? (
              <div className="mf-empty-state">
                <span className="mf-spinner" aria-hidden="true" />
                <b>Đang tải danh sách giao dịch…</b>
                <small>Đang đồng bộ dữ liệu thu chi từ máy chủ.</small>
              </div>
            ) : dailyGroups.length === 0 ? (
              <div className="mf-empty-state">
                <span className="mf-empty-icon">
                  <Inbox size={26} />
                </span>
                <b>Không có giao dịch phù hợp</b>
                <small>Thử đổi bộ lọc hoặc chọn tháng khác.</small>
              </div>
            ) : (
              <div className="mf-daily-groups">
                {dailyGroups.map((group) => (
                  <div className="mf-day-block" key={group.dayKey}>
                    <div className="mf-day-header">
                      <b>{group.label}</b>
                      <div className="mf-day-totals">
                        {group.income > 0 ? (
                          <span className="income">+{showCompact(group.income)}</span>
                        ) : null}
                        {group.expense > 0 ? (
                          <span className="expense">−{showCompact(group.expense)}</span>
                        ) : null}
                      </div>
                    </div>
                    <div className="mf-tx-list">
                      {group.items.map((item) => renderTxRow(item, true))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* ==================== PAGE 3: CATEGORIES (WITH PREV-MONTH DELTA + RULES + DETAIL) ==================== */}
        {page === "categories" && selectedCategoryDetail && detailCategory ? (
          <>
            <button
              type="button"
              className="mf-back-btn"
              onClick={() => setSelectedCategoryDetail(null)}
            >
              <ArrowLeft size={15} /> Quay lại tất cả danh mục
            </button>

            <section className="mf-two-col">
              <div
                className="mf-panel mf-cat-detail-hero"
                style={{ borderLeft: `5px solid ${detailCategory.color}` }}
              >
                <div className="mf-cat-detail-head">
                  <span
                    className="mf-cat-big-icon"
                    style={{ background: getSoftBgForColor(detailCategory.color) }}
                  >
                    <CategoryIcon
                      name={detailCategory.icon ?? "apps-outline"}
                      size={22}
                      color={detailCategory.color}
                    />
                  </span>
                  <div>
                    <h2>{detailCategory.label}</h2>
                    <p>
                      {selectedCategoryDetail.direction === "income"
                        ? "Danh mục Thu nhập"
                        : "Danh mục Chi tiêu"}{" "}
                      · {monthLabel}
                    </p>
                  </div>
                  <span
                    className="mf-pct-pill"
                    style={{
                      color: detailCategory.color,
                      background: `${detailCategory.color}1c`,
                    }}
                  >
                    {detailPct}% tổng {selectedCategoryDetail.direction === "income" ? "thu" : "chi"}
                  </span>
                </div>
                <strong className="mf-cat-detail-total">{showMoney(detailTotal)}</strong>
                <div className="mf-cat-detail-stats">
                  <div>
                    <span>Số giao dịch</span>
                    <b>{detailTransactions.length} GD</b>
                  </div>
                  <div>
                    <span>Trung bình / GD</span>
                    <b>{showCompact(detailAvg)}</b>
                  </div>
                  <div>
                    <span>So với tháng trước</span>
                    <b>
                      {selectedCategoryDetail.direction === "expense"
                        ? detailCategory.spentDeltaPct !== null && detailCategory.spentDeltaPct !== undefined
                          ? `${detailCategory.spentDeltaPct > 0 ? "+" : ""}${detailCategory.spentDeltaPct}% (${showCompact(detailCategory.prevSpent ?? 0)})`
                          : "Tháng trước 0 ₫"
                        : detailCategory.earnedDeltaPct !== null && detailCategory.earnedDeltaPct !== undefined
                          ? `${detailCategory.earnedDeltaPct > 0 ? "+" : ""}${detailCategory.earnedDeltaPct}%`
                          : "Tháng trước 0 ₫"}
                    </b>
                  </div>
                </div>
              </div>

              <div className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Biểu đồ theo tuần · {detailCategory.label}</h2>
                    <p>Phân bổ trong {monthLabel}</p>
                  </div>
                </div>
                <WeeklyBarChart
                  buckets={detailWeekly}
                  mode={selectedCategoryDetail.direction}
                  accentColor={detailCategory.color}
                  masked={hideBalances}
                />
              </div>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>Giao dịch thuộc “{detailCategory.label}”</h2>
                  <p>
                    {detailTransactions.length} giao dịch trong {monthLabel}
                  </p>
                </div>
                <button
                  type="button"
                  className="mf-btn-soft"
                  onClick={() =>
                    setTxModalState({
                      open: true,
                      editing: null,
                      defaultCategory: detailCategory.id,
                      defaultDirection: selectedCategoryDetail.direction,
                    })
                  }
                >
                  <Plus size={15} /> Thêm vào {detailCategory.label}
                </button>
              </div>
              {detailTransactions.length === 0 ? (
                <div className="mf-empty-state">
                  <span style={{ color: detailCategory.color }}>
                    <CategoryIcon
                      name={detailCategory.icon ?? "apps-outline"}
                      size={28}
                      color={detailCategory.color}
                    />
                  </span>
                  <b>Chưa có giao dịch trong danh mục này</b>
                  <small>Bấm “+ Thêm” hoặc đổi danh mục cho một giao dịch hiện có.</small>
                </div>
              ) : (
                <div className="mf-tx-list">
                  {detailTransactions.map((item) => renderTxRow(item, false))}
                </div>
              )}
            </section>
          </>
        ) : page === "categories" ? (
          <>
            <div className="mf-subtabs">
              <button
                type="button"
                className={catSubTab === "expense" ? "active" : ""}
                onClick={() => setCatSubTab("expense")}
              >
                Chi tiêu ({expenseCategories.length})
              </button>
              <button
                type="button"
                className={catSubTab === "income" ? "active" : ""}
                onClick={() => setCatSubTab("income")}
              >
                Thu nhập ({incomeCategories.length})
              </button>
              <button
                type="button"
                className={catSubTab === "rules" ? "active" : ""}
                onClick={() => setCatSubTab("rules")}
              >
                Quy tắc tự động ({rules.length})
              </button>
              <button
                type="button"
                className={catSubTab === "manage" ? "active" : ""}
                onClick={() => setCatSubTab("manage")}
              >
                Quản lý danh mục
              </button>
            </div>

            {catSubTab === "expense" ? (
              <>
                <section className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Phân bổ chi tiêu theo danh mục</h2>
                      <p>Tổng chi {showMoney(monthlySummary.expenses)} · Bấm danh mục để mở trang riêng</p>
                    </div>
                  </div>
                  <DonutChart
                    items={expenseDonutSlices}
                    total={monthlySummary.expenses}
                    centerLabel="Tổng chi"
                    masked={hideBalances}
                    onSelect={(id) => openCategoryDetail(id, "expense")}
                  />
                </section>

                <section className="mf-cat-grid">
                  {expenseCategories.map((cat) => {
                    const pct =
                      monthlySummary.expenses > 0
                        ? Math.round((cat.spent / monthlySummary.expenses) * 100)
                        : 0;
                    const limit = Number(budgetDrafts[cat.id] ?? 0);
                    const over = limit > 0 && cat.spent > limit;
                    const delta = cat.spentDeltaPct;

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className="mf-cat-tile"
                        onClick={() => openCategoryDetail(cat.id, "expense")}
                      >
                        <div className="mf-cat-tile-top">
                          <span
                            className="mf-cat-tile-icon"
                            style={{ background: getSoftBgForColor(cat.color) }}
                          >
                            <CategoryIcon name={cat.icon ?? "apps-outline"} size={20} color={cat.color} />
                          </span>
                          <div className="mf-cat-badges">
                            {delta !== null && delta !== undefined ? (
                              <span className={`mf-delta-chip ${delta <= 0 ? "good" : "bad"}`}>
                                {delta > 0 ? `+${delta}%` : `${delta}%`}
                              </span>
                            ) : null}
                            {pct > 0 ? (
                              <span
                                className="mf-pct-pill"
                                style={{ color: cat.color, background: `${cat.color}1a` }}
                              >
                                {pct}% tổng chi
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <b>{cat.label}</b>
                        <strong>{showMoney(cat.spent)}</strong>
                        <small>
                          {limit > 0
                            ? over
                              ? `Hạn mức ${showCompact(limit)} · Vượt +${Math.round(((cat.spent / limit) - 1) * 100)}%`
                              : `Hạn mức ${showCompact(limit)} · Đã dùng ${Math.round((cat.spent / limit) * 100)}%`
                            : cat.prevSpent && cat.prevSpent > 0
                              ? `Tháng trước ${showCompact(cat.prevSpent)}`
                              : "Mở trang chi tiết"}
                        </small>
                        {limit > 0 ? (
                          <div className="mf-progress-bar slim">
                            <i
                              style={{
                                width: `${Math.min(100, Math.round((cat.spent / limit) * 100))}%`,
                                background: over ? "#d45842" : cat.color,
                              }}
                            />
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </section>
              </>
            ) : null}

            {catSubTab === "income" ? (
              <>
                <section className="mf-panel">
                  <div className="mf-panel-head">
                    <div>
                      <h2>Phân bổ thu nhập theo danh mục</h2>
                      <p>Tổng thu {showMoney(monthlySummary.income, { signed: "income" })}</p>
                    </div>
                  </div>
                  <DonutChart
                    items={incomeDonutSlices}
                    total={monthlySummary.income}
                    centerLabel="Tổng thu"
                    masked={hideBalances}
                    onSelect={(id) => openCategoryDetail(id, "income")}
                  />
                </section>

                <section className="mf-cat-grid">
                  {incomeCategories.map((cat) => {
                    const earned = cat.earned ?? 0;
                    const pct =
                      monthlySummary.income > 0
                        ? Math.round((earned / monthlySummary.income) * 100)
                        : 0;
                    const delta = cat.earnedDeltaPct;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        className="mf-cat-tile"
                        onClick={() => openCategoryDetail(cat.id, "income")}
                      >
                        <div className="mf-cat-tile-top">
                          <span
                            className="mf-cat-tile-icon"
                            style={{ background: getSoftBgForColor(cat.color) }}
                          >
                            <CategoryIcon name={cat.icon ?? "briefcase-outline"} size={20} color={cat.color} />
                          </span>
                          <div className="mf-cat-badges">
                            {delta !== null && delta !== undefined ? (
                              <span className={`mf-delta-chip ${delta >= 0 ? "good" : "bad"}`}>
                                {delta > 0 ? `+${delta}%` : `${delta}%`}
                              </span>
                            ) : null}
                            {pct > 0 ? (
                              <span
                                className="mf-pct-pill"
                                style={{ color: cat.color, background: `${cat.color}1a` }}
                              >
                                {pct}% tổng thu
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <b>{cat.label}</b>
                        <strong className="income">{showMoney(earned, { signed: "income" })}</strong>
                        <small>Mở trang chi tiết</small>
                      </button>
                    );
                  })}
                </section>
              </>
            ) : null}

            {catSubTab === "rules" ? (
              <section className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Quy tắc tự động phân loại</h2>
                    <p>
                      Khi thông báo ngân hàng/ví chứa từ khóa bên dưới, hệ thống tự động gán đúng danh mục bạn chọn
                    </p>
                  </div>
                  {rules.length > 0 ? (
                    <div className="mf-rule-apply-actions">
                      <button
                        type="button"
                        className="mf-btn-soft"
                        disabled={applyingRules}
                        onClick={() => void handleApplyRules("month")}
                      >
                        <Sparkles size={14} />
                        {applyingRules ? "Đang áp dụng…" : `Áp dụng cho GD “Khác” (${monthLabel})`}
                      </button>
                      <button
                        type="button"
                        className="mf-btn-ghost sm"
                        disabled={applyingRules}
                        onClick={() => void handleApplyRules("all")}
                      >
                        Áp dụng mọi tháng
                      </button>
                    </div>
                  ) : null}
                </div>

                <form className="mf-rule-create" onSubmit={handleAddRule}>
                  <label>
                    Từ khóa trong tin nhắn / tên nguồn
                    <input
                      value={newRuleKeyword}
                      onChange={(e) => setNewRuleKeyword(e.target.value)}
                      placeholder="VD: Highlands, Xanh SM, EVN, Tiền nhà..."
                      minLength={2}
                      maxLength={60}
                      required
                    />
                  </label>
                  <label>
                    Tự gán vào danh mục
                    <select
                      value={newRuleCategory}
                      onChange={(e) => setNewRuleCategory(e.target.value)}
                    >
                      {categorySummary.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="submit" className="mf-btn-primary" disabled={savingRule}>
                    {savingRule ? "Đang lưu…" : "+ Thêm quy tắc"}
                  </button>
                </form>

                {rules.length === 0 ? (
                  <div className="mf-empty-state">
                    <span className="mf-empty-icon">
                      <Zap size={26} />
                    </span>
                    <b>Chưa có quy tắc tự động nào</b>
                    <small>
                      Thêm từ khóa quen thuộc (vd: tên quán ăn, công ty trả lương, nhà cung cấp) để hệ thống tự phân loại chuẩn 100%.
                    </small>
                  </div>
                ) : (
                  <div className="mf-rules-list">
                    {rules.map((r) => {
                      const cat = categoryById.get(r.category);
                      return (
                        <div className="mf-rule-row" key={r.id}>
                          <span className="mf-rule-kw">“{r.keyword}”</span>
                          <span className="mf-rule-arrow">
                            <ArrowRight size={14} />
                          </span>
                          <span
                            className="mf-pct-pill"
                            style={{
                              color: cat?.color ?? "#3b8756",
                              background: `${cat?.color ?? "#3b8756"}1a`,
                            }}
                          >
                            {cat?.label ?? r.category}
                          </span>
                          <button
                            type="button"
                            className="mf-icon-btn danger"
                            onClick={() => void handleDeleteRule(r.id)}
                            title="Xóa quy tắc"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : null}

            {catSubTab === "manage" ? (
              <section className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Tạo & Quản lý danh mục</h2>
                    <p>Chọn loại, màu sắc và biểu tượng đồng bộ 100% giữa Web & ứng dụng điện thoại</p>
                  </div>
                </div>

                <form className="mf-cat-creator" onSubmit={createCategory}>
                  <div className="mf-cat-creator-top">
                    <div className="mf-cat-dir-switch">
                      <button
                        type="button"
                        className={newCategoryDirection === "expense" ? "active expense" : ""}
                        onClick={() => setNewCategoryDirection("expense")}
                      >
                        Danh mục Chi tiêu
                      </button>
                      <button
                        type="button"
                        className={newCategoryDirection === "income" ? "active income" : ""}
                        onClick={() => setNewCategoryDirection("income")}
                      >
                        Danh mục Thu nhập
                      </button>
                    </div>

                    <div className="mf-cat-preview">
                      <span
                        className="mf-cat-tile-icon sm"
                        style={{ background: getSoftBgForColor(newCategoryColor) }}
                      >
                        <CategoryIcon name={newCategoryIcon} size={18} color={newCategoryColor} />
                      </span>
                      <div>
                        <b>{newCategoryName.trim() || "Xem trước danh mục"}</b>
                        <small>
                          {newCategoryDirection === "income" ? "Danh mục Thu nhập" : "Danh mục Chi tiêu"}
                        </small>
                      </div>
                    </div>
                  </div>

                  <div className="mf-cat-creator-fields">
                    <label>
                      Tên danh mục
                      <input
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        minLength={2}
                        maxLength={32}
                        placeholder="VD: Cà phê, Thú cưng, Đầu tư..."
                        required
                      />
                    </label>
                    <button
                      type="submit"
                      className="mf-btn-primary"
                      disabled={savingCategoryDefinition === "new"}
                    >
                      {savingCategoryDefinition === "new" ? "Đang thêm…" : "+ Tạo danh mục"}
                    </button>
                  </div>

                  <div className="mf-picker-section">
                    <span className="mf-picker-label">Màu sắc</span>
                    <div className="mf-swatch-row">
                      {CATEGORY_COLORS.map((swatch) => {
                        const active = newCategoryColor.toLowerCase() === swatch.color.toLowerCase();
                        return (
                          <button
                            key={swatch.color}
                            type="button"
                            className={`mf-swatch-btn ${active ? "active" : ""}`}
                            style={{ background: swatch.color }}
                            title={swatch.name}
                            onClick={() => setNewCategoryColor(swatch.color)}
                          >
                            {active ? <Check size={14} strokeWidth={2.8} /> : null}
                          </button>
                        );
                      })}
                      <label className="mf-swatch-custom" title="Chọn màu tùy chỉnh">
                        <input
                          type="color"
                          value={newCategoryColor}
                          onChange={(e) => setNewCategoryColor(e.target.value)}
                        />
                        <Plus size={15} />
                      </label>
                    </div>
                  </div>

                  <div className="mf-picker-section">
                    <div className="mf-picker-head">
                      <span className="mf-picker-label">
                        Biểu tượng ({filteredNewIcons.length}/{CATEGORY_ICON_OPTIONS.length})
                      </span>
                      <div className="mf-icon-group-tabs">
                        {ICON_GROUPS.map((g) => (
                          <button
                            key={g.id}
                            type="button"
                            className={newIconGroup === g.id ? "active" : ""}
                            onClick={() => setNewIconGroup(g.id)}
                          >
                            {g.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="mf-icon-picker-grid">
                      {filteredNewIcons.map((opt) => {
                        const active = newCategoryIcon === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            title={opt.label}
                            className={`mf-icon-pick-btn ${active ? "active" : ""}`}
                            style={
                              active
                                ? {
                                  background: getSoftBgForColor(newCategoryColor),
                                  borderColor: newCategoryColor,
                                  color: newCategoryColor,
                                }
                                : undefined
                            }
                            onClick={() => setNewCategoryIcon(opt.id)}
                          >
                            <CategoryIcon
                              name={opt.id}
                              size={19}
                              color={active ? newCategoryColor : "#5c6d63"}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </form>

                <div className="mf-cat-manage-grid">
                  {categorySummary.map((cat) => {
                    const draft = categoryDrafts[cat.id] ?? {
                      label: cat.label,
                      color: cat.color,
                      icon: cat.icon ?? "pricetag-outline",
                      direction: cat.direction ?? "expense",
                    };
                    const iconPickerOpen = editingIconCatId === cat.id;
                    return (
                      <div className="mf-cat-manage-card" key={cat.id}>
                        <div className="mf-cat-manage-row">
                          <button
                            type="button"
                            className="mf-cat-icon-trigger"
                            title="Đổi biểu tượng"
                            style={{
                              background: getSoftBgForColor(draft.color),
                              borderColor: iconPickerOpen ? draft.color : "transparent",
                            }}
                            onClick={() => setEditingIconCatId(iconPickerOpen ? "" : cat.id)}
                          >
                            <CategoryIcon name={draft.icon} size={18} color={draft.color} />
                          </button>
                          <input
                            value={draft.label}
                            maxLength={32}
                            onChange={(e) =>
                              setCategoryDrafts((cur) => ({
                                ...cur,
                                [cat.id]: { ...draft, label: e.target.value },
                              }))
                            }
                          />
                          <select
                            className="mf-cat-dir-select"
                            value={draft.direction}
                            onChange={(e) =>
                              setCategoryDrafts((cur) => ({
                                ...cur,
                                [cat.id]: {
                                  ...draft,
                                  direction: e.target.value as CategoryDirection,
                                },
                              }))
                            }
                          >
                            <option value="expense">Chi</option>
                            <option value="income">Thu</option>
                            <option value="both">Cả 2</option>
                          </select>
                          <input
                            type="color"
                            value={draft.color}
                            title="Đổi màu"
                            onChange={(e) =>
                              setCategoryDrafts((cur) => ({
                                ...cur,
                                [cat.id]: { ...draft, color: e.target.value },
                              }))
                            }
                          />
                          <button
                            type="button"
                            className="mf-btn-soft"
                            disabled={savingCategoryDefinition === cat.id}
                            onClick={async () => {
                              await saveCategoryDefinition(cat.id);
                              setEditingIconCatId("");
                            }}
                          >
                            Lưu
                          </button>
                          {!cat.system ? (
                            <button
                              type="button"
                              className="mf-icon-btn danger"
                              disabled={savingCategoryDefinition === cat.id}
                              onClick={() => void deleteCategory(cat.id, cat.label)}
                              title="Xóa danh mục"
                            >
                              <Trash2 size={15} />
                            </button>
                          ) : null}
                        </div>

                        {iconPickerOpen ? (
                          <div className="mf-inline-picker">
                            <div className="mf-swatch-row compact">
                              {CATEGORY_COLORS.map((sw) => (
                                <button
                                  key={sw.color}
                                  type="button"
                                  className={`mf-swatch-btn sm ${draft.color.toLowerCase() === sw.color.toLowerCase() ? "active" : ""}`}
                                  style={{ background: sw.color }}
                                  onClick={() =>
                                    setCategoryDrafts((cur) => ({
                                      ...cur,
                                      [cat.id]: { ...draft, color: sw.color },
                                    }))
                                  }
                                />
                              ))}
                            </div>
                            <div className="mf-icon-group-tabs compact">
                              {ICON_GROUPS.map((g) => (
                                <button
                                  key={g.id}
                                  type="button"
                                  className={editIconGroup === g.id ? "active" : ""}
                                  onClick={() => setEditIconGroup(g.id)}
                                >
                                  {g.label}
                                </button>
                              ))}
                            </div>
                            <div className="mf-icon-picker-grid compact">
                              {filteredEditIcons.map((opt) => {
                                const active = draft.icon === opt.id;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    title={opt.label}
                                    className={`mf-icon-pick-btn sm ${active ? "active" : ""}`}
                                    style={
                                      active
                                        ? {
                                          background: getSoftBgForColor(draft.color),
                                          borderColor: draft.color,
                                        }
                                        : undefined
                                    }
                                    onClick={() =>
                                      setCategoryDrafts((cur) => ({
                                        ...cur,
                                        [cat.id]: { ...draft, icon: opt.id },
                                      }))
                                    }
                                  >
                                    <CategoryIcon
                                      name={opt.id}
                                      size={16}
                                      color={active ? draft.color : "#5c6d63"}
                                    />
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </>
        ) : null}

        {/* ==================== PAGE 4: BANKS & E-WALLETS ==================== */}
        {page === "sources" ? (
          <>
            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>Tài khoản & Ví của tôi ({accounts.length})</h2>
                  <p>
                    Danh sách nguồn tiền hiển thị 1 chạm khi ghi giao dịch (tự động cập nhật khi có thông báo ngân hàng mới)
                  </p>
                </div>
              </div>

              <div className="mf-my-acc-grid">
                {accounts.map((acc) => {
                  const isEditingBal = editingAccBalId === acc.id;
                  const curBal = acc.currentBalance ?? acc.initialBalance ?? 0;
                  return (
                    <div className="mf-my-acc-card" key={acc.id}>
                      <div className="mf-my-acc-top">
                        <span
                          className="mf-acc-preset-badge lg"
                          style={{ background: `${acc.color}1c`, color: acc.color }}
                        >
                          <AccountTypeIcon type={acc.type} size={17} color={acc.color} />
                        </span>
                        <div className="mf-my-acc-info">
                          <b title={acc.name}>{acc.name}</b>
                          <small>{ACCOUNT_TYPE_LABELS[acc.type]}</small>
                        </div>
                        {!acc.isDefault ? (
                          <button
                            type="button"
                            className="mf-icon-btn danger"
                            title="Xóa khỏi danh sách ví"
                            onClick={() => void deleteUserAccount(acc.id, acc.name)}
                          >
                            <Trash2 size={15} />
                          </button>
                        ) : (
                          <span className="mf-tag">Mặc định</span>
                        )}
                      </div>

                      <div className="mf-my-acc-bal">
                        <div>
                          <small>Số dư ước tính</small>
                          <strong className={curBal < 0 ? "expense" : ""}>
                            {showMoney(curBal)}
                          </strong>
                        </div>
                        <div className="mf-my-acc-btns">
                          <button
                            type="button"
                            className="mf-btn-soft"
                            onClick={() => {
                              setEditingAccBalId("");
                              if (reconcileAccId === acc.id) {
                                setReconcileAccId("");
                              } else {
                                setReconcileAccId(acc.id);
                                setReconcileDraft(curBal !== 0 ? String(curBal) : "");
                              }
                            }}
                          >
                            {reconcileAccId === acc.id ? "Đóng" : "Khớp số dư"}
                          </button>
                          <button
                            type="button"
                            className="mf-btn-ghost sm"
                            onClick={() => {
                              setReconcileAccId("");
                              if (isEditingBal) {
                                setEditingAccBalId("");
                              } else {
                                setEditingAccBalId(acc.id);
                                const initBal = acc.initialBalance ?? 0;
                                setAccBalDraft(initBal !== 0 ? String(initBal) : "");
                              }
                            }}
                          >
                            {isEditingBal ? "Hủy" : "Đầu kỳ"}
                          </button>
                        </div>
                      </div>

                      {reconcileAccId === acc.id ? (() => {
                        const actualNum =
                          reconcileDraft.trim() === "" ? NaN : Math.round(Number(reconcileDraft));
                        const diff = Number.isFinite(actualNum) ? actualNum - curBal : 0;
                        return (
                          <div className="mf-reconcile-box">
                            <label>
                              Số dư thực tế hiện có trên {acc.name} (VNĐ)
                              <input
                                type="number"
                                step={1}
                                value={reconcileDraft}
                                placeholder="Nhập số dư thật trên app ngân hàng/ví"
                                onChange={(e) => setReconcileDraft(e.target.value)}
                              />
                            </label>
                            {Number.isFinite(actualNum) ? (
                              diff === 0 ? (
                                <p className="mf-reconcile-msg ok">
                                  Số dư KASH đã khớp 100% với {acc.name}!
                                </p>
                              ) : (
                                <>
                                  <p className={`mf-reconcile-msg ${diff < 0 ? "expense" : "income"}`}>
                                    {diff < 0
                                      ? `Thiếu ${formatVnd(Math.abs(diff))} (khoản chi chưa được ghi nhận)`
                                      : `Dư ${formatVnd(diff)} (khoản thu chưa được ghi nhận)`}
                                  </p>
                                  <div className="mf-reconcile-actions">
                                    <button
                                      type="button"
                                      className="mf-btn-primary"
                                      onClick={() => {
                                        setReconcileAccId("");
                                        setTxModalState({
                                          open: true,
                                          editing: null,
                                          prefill: {
                                            direction: diff < 0 ? "expense" : "income",
                                            amount: Math.abs(diff),
                                            source: acc.name,
                                            category: diff < 0 ? "bills" : "other",
                                            message:
                                              diff < 0
                                                ? `Khoản chi bổ sung (khớp số dư ${acc.name})`
                                                : `Khoản thu bổ sung (khớp số dư ${acc.name})`,
                                            note: `Khớp từ ${formatVnd(curBal)} → ${formatVnd(actualNum)}`,
                                          },
                                        });
                                      }}
                                    >
                                      Ghi khoản {diff < 0 ? "chi" : "thu"} bù {showCompact(Math.abs(diff))}
                                    </button>
                                    <button
                                      type="button"
                                      className="mf-btn-soft"
                                      onClick={async () => {
                                        const nextInit = (acc.initialBalance ?? 0) + diff;
                                        await fetch("/api/accounts", {
                                          method: "PATCH",
                                          headers: { "Content-Type": "application/json" },
                                          body: JSON.stringify({ id: acc.id, initialBalance: nextInit }),
                                        });
                                        setReconcileAccId("");
                                        await loadDashboard(selectedMonth);
                                        flashToast(`Đã điều chỉnh số dư đầu kỳ cho ${acc.name}.`);
                                      }}
                                    >
                                      Đổi số dư đầu
                                    </button>
                                  </div>
                                </>
                              )
                            ) : null}
                          </div>
                        );
                      })() : null}

                      {isEditingBal ? (
                        <div className="mf-my-acc-edit">
                          <input
                            type="number"
                            step={1}
                            value={accBalDraft}
                            placeholder="VD: 5000000"
                            onChange={(e) => setAccBalDraft(e.target.value)}
                          />
                          <button
                            type="button"
                            className="mf-btn-primary"
                            onClick={() => void saveAccountInitialBalance(acc.id)}
                          >
                            Lưu
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              <div className="mf-my-acc-add-wrap">
                <AccountPicker
                  value={lastUsedSource}
                  accounts={accounts}
                  onChange={(name) => {
                    updateLastUsedSource(name);
                    flashToast(`Đặt mặc định nguồn gần nhất: ${name}`);
                  }}
                  onCreateAccount={async (payload) => {
                    const added = await createUserAccount(payload);
                    if (added) flashToast(`Đã thêm “${added.name}” vào Ví của tôi.`);
                    return added;
                  }}
                />
              </div>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>Phân bổ chi tiêu theo Ngân hàng & Ví điện tử</h2>
                  <p>
                    {sourceStats.length} nguồn tiền phát sinh giao dịch trong {monthLabel}
                  </p>
                </div>
              </div>
              <DonutChart
                items={sourceExpenseDonut}
                total={monthlySummary.expenses}
                centerLabel="Chi nguồn"
                maxLegend={8}
                masked={hideBalances}
                onSelect={(src) => openSourceTransactions(src)}
              />
            </section>

            {sourceStats.length === 0 ? (
              <section className="mf-panel">
                <div className="mf-empty-state">
                  <span className="mf-empty-icon">
                    <Landmark size={26} />
                  </span>
                  <b>Chưa có dữ liệu ngân hàng hoặc ví điện tử</b>
                  <small>
                    Khi app Android đọc được thông báo từ MoMo, Vietcombank, MBBank, ZaloPay… thống kê chi tiết sẽ hiển thị tại đây.
                  </small>
                </div>
              </section>
            ) : (
              <section className="mf-source-grid">
                {sourceStats.map((src, idx) => {
                  const color = getSourceColor(src.source, idx);
                  const flow = Math.max(src.income + src.expenses, 1);
                  const inPct = Math.round((src.income / flow) * 100);
                  const shareOfExp =
                    monthlySummary.expenses > 0
                      ? Math.round((src.expenses / monthlySummary.expenses) * 100)
                      : 0;

                  return (
                    <article className="mf-source-card" key={src.source}>
                      <div className="mf-source-card-top">
                        <span className="mf-source-badge lg" style={{ background: color }}>
                          {src.source.slice(0, 2).toUpperCase()}
                        </span>
                        <div className="mf-source-card-title">
                          <h3>{src.source}</h3>
                          <small>
                            {src.count} giao dịch · Chiếm {shareOfExp}% tổng chi
                          </small>
                        </div>
                        <button
                          type="button"
                          className="mf-text-btn"
                          onClick={() => openSourceTransactions(src.source)}
                        >
                          Xem GD <ArrowRight size={14} />
                        </button>
                      </div>

                      <div className="mf-source-metrics">
                        <div>
                          <span>Tiền vào</span>
                          <b className="income">{showMoney(src.income, { signed: "income" })}</b>
                        </div>
                        <div>
                          <span>Tiền ra</span>
                          <b className="expense">{showMoney(src.expenses, { signed: "expense" })}</b>
                        </div>
                        <div>
                          <span>Chênh lệch</span>
                          <b className={src.net >= 0 ? "income" : "expense"}>
                            {showMoney(src.net, { signed: "net" })}
                          </b>
                        </div>
                      </div>

                      <div className="mf-ratio-bar">
                        <i style={{ width: `${inPct}%`, background: "#258750" }} />
                        <i style={{ width: `${100 - inPct}%`, background: "#d45842" }} />
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        ) : null}

        {/* ==================== PAGE 5: BUDGETS ==================== */}
        {page === "budgets" ? (
          <>
            <section className="mf-balance-card mf-budget-hero">
              <div className="mf-balance-top">
                <span>NGÂN SÁCH TỔNG · {monthLabel.toUpperCase()}</span>
                <button
                  type="button"
                  className="mf-hero-btn"
                  onClick={() =>
                    setEditingBudgetKey(editingBudgetKey === TOTAL_BUDGET_KEY ? "" : TOTAL_BUDGET_KEY)
                  }
                >
                  {totalBudgetLimit > 0 ? "Điều chỉnh" : "+ Đặt mức tổng"}
                </button>
              </div>
              <strong>
                {totalBudgetLimit > 0 ? showMoney(totalBudgetLimit) : "Chưa đặt ngân sách tổng"}
              </strong>
              {totalBudgetLimit > 0 ? (
                <>
                  <div className="mf-dark-progress">
                    <i
                      style={{
                        width: `${Math.min(100, Math.round(totalBudgetRatio * 100))}%`,
                        background: totalBudgetRatio >= 1 ? "#ff8e7b" : "#88e0a8",
                      }}
                    />
                  </div>
                  <div className="mf-budget-hero-foot">
                    <span>
                      Đã chi {showMoney(monthlySummary.expenses)} (
                      {Math.round(totalBudgetRatio * 100)}%)
                    </span>
                    {dailySafeSpend > 0 ? (
                      <span>
                        Gợi ý chi an toàn: ~{showCompact(dailySafeSpend)}/ngày ({remainingDays} ngày)
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="mf-balance-foot">
                  Thiết lập giới hạn tổng chi tiêu tháng để theo dõi tiến độ mỗi ngày.
                </p>
              )}

              <p className="mf-balance-foot" style={{ marginTop: 6 }}>
                Hạn mức được lưu riêng cho {monthLabel} — thay đổi không làm ảnh hưởng lịch sử các tháng cũ.
              </p>

              {editingBudgetKey === TOTAL_BUDGET_KEY ? (
                <div className="mf-inline-budget-form dark">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="VD: 10000000 (0 để xóa)"
                    value={budgetDrafts[TOTAL_BUDGET_KEY] ?? ""}
                    onChange={(e) =>
                      setBudgetDrafts((cur) => ({ ...cur, [TOTAL_BUDGET_KEY]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    disabled={savingBudget === TOTAL_BUDGET_KEY}
                    onClick={() => void saveBudget(TOTAL_BUDGET_KEY)}
                  >
                    {savingBudget === TOTAL_BUDGET_KEY ? "Đang lưu…" : "Lưu mức tổng"}
                  </button>
                </div>
              ) : null}
            </section>

            <section className="mf-budget-list-grid">
              {expenseCategories.map((cat) => {
                const limit = Number(budgetDrafts[cat.id] ?? 0);
                const ratio = limit > 0 ? cat.spent / limit : 0;
                const over = limit > 0 && ratio >= 1;
                const warn = limit > 0 && ratio >= 0.8 && ratio < 1;
                const safeDaily = limit > cat.spent ? (limit - cat.spent) / remainingDays : 0;

                return (
                  <article className="mf-budget-item" key={cat.id}>
                    <div className="mf-budget-item-top">
                      <button
                        type="button"
                        className="mf-budget-cat-btn"
                        onClick={() => openCategoryDetail(cat.id, "expense")}
                      >
                        <span
                          className="mf-cat-tile-icon sm"
                          style={{ background: getSoftBgForColor(cat.color) }}
                        >
                          <CategoryIcon name={cat.icon ?? "apps-outline"} size={17} color={cat.color} />
                        </span>
                        <div>
                          <b>{cat.label}</b>
                          <small>
                            {showMoney(cat.spent)}
                            {limit > 0 ? ` / ${showMoney(limit)}` : " · Chưa đặt mức"}
                          </small>
                        </div>
                      </button>

                      <button
                        type="button"
                        className="mf-btn-soft"
                        onClick={() =>
                          setEditingBudgetKey(editingBudgetKey === cat.id ? "" : cat.id)
                        }
                      >
                        {limit > 0 ? "Sửa" : "Đặt mức"}
                      </button>
                    </div>

                    {limit > 0 ? (
                      <>
                        <div className="mf-progress-bar">
                          <i
                            style={{
                              width: `${Math.min(100, Math.round(ratio * 100))}%`,
                              background: over ? "#d45842" : warn ? "#d68820" : cat.color,
                            }}
                          />
                        </div>
                        <div className="mf-budget-meta-row">
                          <span className={over ? "expense" : warn ? "warn" : "income"}>
                            {over
                              ? `Vượt ${showMoney(cat.spent - limit)} (+${Math.round((ratio - 1) * 100)}%)`
                              : warn
                                ? `Đã dùng ${Math.round(ratio * 100)}% · Sắp chạm mức · Còn ${showMoney(limit - cat.spent)}`
                                : `Đã dùng ${Math.round(ratio * 100)}% · Còn ${showMoney(limit - cat.spent)}`}
                          </span>
                          {safeDaily > 0 ? <small>~{showCompact(safeDaily)}/ngày</small> : null}
                        </div>
                      </>
                    ) : null}

                    {editingBudgetKey === cat.id ? (
                      <div className="mf-inline-budget-form">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          placeholder="Nhập hạn mức (0 để tắt)"
                          value={budgetDrafts[cat.id] ?? ""}
                          onChange={(e) =>
                            setBudgetDrafts((cur) => ({ ...cur, [cat.id]: e.target.value }))
                          }
                        />
                        <button
                          type="button"
                          className="mf-btn-primary"
                          disabled={savingBudget === cat.id}
                          onClick={() => void saveBudget(cat.id)}
                        >
                          {savingBudget === cat.id ? "Đang lưu…" : "Lưu"}
                        </button>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </section>
          </>
        ) : null}

        {/* ==================== PAGE 6: RECURRING FIXED EXPENSES / INCOME ==================== */}
        {page === "recurring" ? (
          <>
            <section className="mf-summary-grid">
              <article className="mf-balance-card">
                <div className="mf-balance-top">
                  <span>CHI CỐ ĐỊNH HÀNG THÁNG</span>
                  <span className="mf-period-tag">{recurringItems.length} khoản</span>
                </div>
                <strong>{showMoney(recurringFixedExpense)}</strong>
                <div className="mf-balance-bottom">
                  <span className="mf-balance-foot">
                    Thu nhập cố định: {showMoney(recurringFixedIncome)}
                  </span>
                  <button
                    type="button"
                    className="mf-hero-btn"
                    disabled={savingRecurring || recurringItems.length === 0}
                    onClick={() => void handleApplyRecurring()}
                  >
                    {savingRecurring ? (
                      "Đang ghi…"
                    ) : (
                      <>
                        <CheckCheck size={15} /> Ghi tất cả vào {monthLabel}
                      </>
                    )}
                  </button>
                </div>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>Chi linh hoạt {monthLabel}</span>
                  <span className="mf-stat-icon expense">
                    <ArrowUpRight size={16} />
                  </span>
                </div>
                <strong>
                  {showMoney(Math.max(0, monthlySummary.expenses - recurringFixedExpense))}
                </strong>
                <small>Tổng chi tháng trừ phần chi cố định</small>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>Đã ghi nhận trong tháng</span>
                  <span className="mf-stat-icon income">
                    <Check size={16} />
                  </span>
                </div>
                <strong>
                  {recurringItems.filter((r) => r.appliedInMonth).length}/{recurringItems.length}
                </strong>
                <small>Không bao giờ bị ghi trùng trong cùng 1 tháng</small>
              </article>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>{editingRecurringId ? "Chỉnh sửa khoản định kỳ" : "Thêm khoản thu/chi định kỳ"}</h2>
                  <p>
                    {editingRecurringId
                      ? "Cập nhật số tiền, ngày nhắc hoặc ví mặc định cho khoản định kỳ này"
                      : "VD: Tiền thuê nhà, Điện nước, Internet, Gym, Netflix, Lương tháng…"}
                  </p>
                </div>
                {editingRecurringId ? (
                  <button type="button" className="mf-btn-ghost sm" onClick={cancelEditRecurring}>
                    Hủy sửa
                  </button>
                ) : null}
              </div>

              <form className="mf-recurring-form" onSubmit={handleCreateRecurring}>
                <div className="mf-recurring-top-grid">
                  <label>
                    Tên khoản định kỳ
                    <input
                      value={recTitle}
                      onChange={(e) => setRecTitle(e.target.value)}
                      placeholder="VD: Tiền thuê nhà, Internet FPT..."
                      maxLength={80}
                      required
                    />
                  </label>
                  <label>
                    {recIsVariable ? "Số tiền dự kiến (tùy chọn)" : "Số tiền (VNĐ)"}
                    <input
                      type="number"
                      min={recIsVariable ? 0 : 1}
                      step={1}
                      value={recAmount}
                      onChange={(e) => setRecAmount(e.target.value)}
                      placeholder={recIsVariable ? "Bỏ trống nếu thay đổi mỗi tháng" : "3500000"}
                      required={!recIsVariable}
                    />
                  </label>
                  <label>
                    Loại
                    <select
                      value={recDirection}
                      onChange={(e) => {
                        const next = e.target.value as "expense" | "income";
                        setRecDirection(next);
                        const match = categorySummary.find(
                          (c) => (c.direction ?? "expense") === next || c.direction === "both",
                        );
                        if (match) setRecCategory(match.id);
                      }}
                    >
                      <option value="expense">Chi cố định</option>
                      <option value="income">Thu cố định</option>
                    </select>
                  </label>
                  <label>
                    Ngày hàng tháng
                    <input
                      type="number"
                      min={1}
                      max={31}
                      value={recDay}
                      onChange={(e) => setRecDay(e.target.value)}
                    />
                  </label>
                </div>

                <label className="mf-var-bill-toggle">
                  <input
                    type="checkbox"
                    checked={recIsVariable}
                    onChange={(e) => setRecIsVariable(e.target.checked)}
                  />
                  <span>
                    <b>Hóa đơn số tiền linh hoạt</b> (VD: Tiền nước, Tiền điện, Cước mạng — nhắc nhập số tiền thực tế mỗi tháng)
                  </span>
                </label>

                <div className="mf-cat-select-wrap">
                  <span className="mf-picker-label">Danh mục</span>
                  <div className="mf-cat-chip-grid">
                    {categorySummary
                      .filter(
                        (c) =>
                          (c.direction ?? "expense") === recDirection || c.direction === "both",
                      )
                      .map((cat) => {
                        const active = recCategory === cat.id;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            className={`mf-cat-chip ${active ? "active" : ""}`}
                            style={
                              active
                                ? { background: cat.color, borderColor: cat.color, color: "#fff" }
                                : undefined
                            }
                            onClick={() => setRecCategory(cat.id)}
                          >
                            <span
                              className="mf-cat-chip-ico"
                              style={{
                                background: active
                                  ? "rgba(255,255,255,0.22)"
                                  : getSoftBgForColor(cat.color),
                              }}
                            >
                              <CategoryIcon
                                name={cat.icon ?? "apps-outline"}
                                size={14}
                                color={active ? "#fff" : cat.color}
                              />
                            </span>
                            <span>{cat.label}</span>
                            {active ? <Check size={13} strokeWidth={2.5} /> : null}
                          </button>
                        );
                      })}
                  </div>
                </div>

                <AccountPicker
                  value={recSource}
                  accounts={accounts}
                  onChange={setRecSource}
                  onCreateAccount={createUserAccount}
                />

                <div className="mf-recurring-submit-row">
                  <button type="submit" className="mf-btn-primary" disabled={savingRecurring}>
                    {editingRecurringId ? (
                      <>
                        <Check size={15} /> Lưu thay đổi
                      </>
                    ) : (
                      <>
                        <Plus size={15} /> Lưu khoản định kỳ
                      </>
                    )}
                  </button>
                  {editingRecurringId ? (
                    <button type="button" className="mf-btn-soft" onClick={cancelEditRecurring}>
                      Hủy sửa
                    </button>
                  ) : null}
                </div>
              </form>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>Danh sách khoản định kỳ ({recurringItems.length})</h2>
                  <p>Bấm “Ghi tháng này” để tự thêm giao dịch vào {monthLabel}</p>
                </div>
              </div>

              {recurringItems.length === 0 ? (
                <div className="mf-empty-state">
                  <span className="mf-empty-icon">
                    <Repeat size={26} />
                  </span>
                  <b>Chưa có khoản định kỳ nào</b>
                  <small>Thêm các khoản cố định mỗi tháng để quản lý ngân sách chính xác hơn.</small>
                </div>
              ) : (
                <div className="mf-tx-list">
                  {recurringItems.map((item) => {
                    const cat = categoryById.get(item.category);
                    return (
                      <div className="mf-tx-row" key={item.id}>
                        <div
                          className={`mf-tx-icon ${item.direction}`}
                          style={{ background: getSoftBgForColor(cat?.color ?? "#6b7c74") }}
                        >
                          <CategoryIcon
                            name={cat?.icon ?? "apps-outline"}
                            size={18}
                            color={cat?.color ?? "#6b7c74"}
                          />
                        </div>
                        <div className="mf-tx-info">
                          <b>
                            {item.title}
                            {item.isVariable ? <span className="mf-tag">Linh hoạt</span> : null}
                            {item.appliedInMonth ? (
                              <span className="mf-tag recurring">Đã ghi {monthLabel}</span>
                            ) : null}
                          </b>
                          <small>
                            Ngày {item.dayOfMonth} hàng tháng · {cat?.label ?? item.category} ·{" "}
                            {item.source}
                          </small>
                        </div>
                        <strong className={`mf-tx-amount ${item.direction}`}>
                          {item.isVariable && item.amount <= 0
                            ? "Tùy tháng"
                            : showMoney(item.amount, { signed: item.direction })}
                        </strong>
                        <div className="mf-row-actions">
                          {!item.appliedInMonth ? (
                            item.isVariable ? (
                              varApplyId === item.id ? (
                                <div className="mf-var-apply-inline">
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={varApplyAmount}
                                    placeholder="Số tiền tháng này"
                                    onChange={(e) => setVarApplyAmount(e.target.value)}
                                  />
                                  <button
                                    type="button"
                                    className="mf-btn-primary"
                                    disabled={savingRecurring || Number(varApplyAmount) <= 0}
                                    onClick={() =>
                                      void handleApplyRecurring([item.id], {
                                        [item.id]: Math.round(Number(varApplyAmount)),
                                      })
                                    }
                                  >
                                    Ghi
                                  </button>
                                  <button
                                    type="button"
                                    className="mf-btn-ghost sm"
                                    onClick={() => {
                                      setVarApplyId("");
                                      setVarApplyAmount("");
                                    }}
                                  >
                                    Hủy
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="mf-btn-soft"
                                  disabled={savingRecurring}
                                  onClick={() => {
                                    setVarApplyId(item.id);
                                    setVarApplyAmount(item.amount > 0 ? String(item.amount) : "");
                                  }}
                                >
                                  Nhập tiền & ghi
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                className="mf-btn-soft"
                                disabled={savingRecurring}
                                onClick={() => void handleApplyRecurring([item.id])}
                              >
                                Ghi tháng này
                              </button>
                            )
                          ) : null}
                          <button
                            type="button"
                            className="mf-icon-btn"
                            onClick={() => startEditRecurring(item)}
                            title="Sửa khoản định kỳ"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="mf-icon-btn danger"
                            onClick={() => void handleDeleteRecurring(item.id, item.title)}
                            title="Xóa khoản định kỳ"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        ) : null}

        {/* ==================== PAGE 8: LENDING, BORROWING & HOLDING TRACKER (3-WAY) ==================== */}
        {page === "lending" ? (() => {
          const isPayable = lendingMode === "payable";
          const isHolding = lendingMode === "holding";
          const normalizedHoldingPeople: LendingPersonSummary[] = (
            lendingReport?.holdingPeople ?? []
          ).map((p) => ({
            key: p.key,
            name: p.name,
            isUnnamed: p.isUnnamed,
            lent: p.held,
            repaid: p.disbursed,
            kept: p.kept ?? 0,
            remaining: p.remaining,
            status: p.status,
            count: p.count,
            lastActivityAt: p.lastActivityAt,
            hasMoreTransactions: p.hasMoreTransactions,
            transactions: p.transactions,
          }));
          const activePeople = isHolding
            ? normalizedHoldingPeople
            : isPayable
              ? (lendingReport?.debtPeople ?? [])
              : (lendingReport?.people ?? []);
          const activeOutstanding = isHolding
            ? (lendingSummary.holdingOutstanding ?? 0)
            : isPayable
              ? (lendingSummary.debtOutstanding ?? 0)
              : lendingSummary.outstanding;
          const activeOpenCount = isHolding
            ? (lendingSummary.holdingOpenCount ?? 0)
            : isPayable
              ? (lendingSummary.debtOpenCount ?? 0)
              : lendingSummary.openCount;
          const activeSettledCount = isHolding
            ? (lendingSummary.holdingSettledCount ?? 0)
            : isPayable
              ? (lendingSummary.debtSettledCount ?? 0)
              : lendingSummary.settledCount;
          const activeTotalPrincipal = isHolding
            ? (lendingSummary.totalHeld ?? 0)
            : isPayable
              ? (lendingSummary.totalBorrowed ?? 0)
              : lendingSummary.totalLent;
          const activeTotalSettled = isHolding
            ? (lendingSummary.totalDisbursed ?? 0)
            : isPayable
              ? (lendingSummary.totalPaidBack ?? 0)
              : lendingSummary.totalRepaid;
          const activeTotalKept = isHolding ? (lendingSummary.totalHeldKept ?? 0) : 0;
          const activePeopleCount = isHolding
            ? (lendingSummary.holdingPeopleCount ?? activePeople.length)
            : isPayable
              ? (lendingSummary.debtPeopleCount ?? activePeople.length)
              : lendingSummary.totalPeople;
          const activeTxCount = isHolding
            ? (lendingSummary.holdingTransactionsCount ?? 0)
            : isPayable
              ? (lendingSummary.debtTransactionsCount ?? 0)
              : lendingSummary.totalTransactions;
          const activePct =
            activeTotalPrincipal > 0
              ? Math.min(
                  100,
                  Math.round(((activeTotalSettled + activeTotalKept) / activeTotalPrincipal) * 100),
                )
              : 0;
          return (
          <>
            <div className="mf-debt-mode-tabs three" role="tablist" aria-label="Chiều vay, cho vay và cầm hộ">
              <button
                type="button"
                role="tab"
                aria-selected={!isPayable && !isHolding}
                className={!isPayable && !isHolding ? "active receivable" : ""}
                onClick={() => {
                  setLendingMode("receivable");
                  setExpandedLendingKey("");
                }}
              >
                <span>Cần thu (Ứng hộ / Cho vay)</span>
                {lendingSummary.openCount > 0 ? (
                  <em className="mf-debt-tab-badge receivable">{lendingSummary.openCount}</em>
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isPayable}
                className={isPayable ? "active payable" : ""}
                onClick={() => {
                  setLendingMode("payable");
                  setExpandedLendingKey("");
                }}
              >
                <span>Cần trả (Tôi đi vay)</span>
                {(lendingSummary.debtOpenCount ?? 0) > 0 ? (
                  <em className="mf-debt-tab-badge payable">{lendingSummary.debtOpenCount}</em>
                ) : null}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={isHolding}
                className={isHolding ? "active holding" : ""}
                onClick={() => {
                  setLendingMode("holding");
                  setExpandedLendingKey("");
                }}
              >
                <span>Cầm hộ / Chuyển hộ</span>
                {(lendingSummary.holdingOpenCount ?? 0) > 0 ? (
                  <em className="mf-debt-tab-badge holding">{lendingSummary.holdingOpenCount}</em>
                ) : null}
              </button>
            </div>

            <section className="mf-summary-grid">
              <article
                className={`mf-balance-card ${
                  isHolding ? "holding-hero" : isPayable ? "payable-hero" : ""
                }`}
              >
                <div className="mf-balance-top">
                  <span>
                    {isHolding
                      ? "ĐANG CẦM HỘ (CẦN GIAO / CHUYỂN)"
                      : isPayable
                        ? "CẦN TRẢ NỢ (TOÀN THỜI GIAN)"
                        : "CÒN PHẢI THU (TOÀN THỜI GIAN)"}
                  </span>
                  <span className="mf-period-tag">
                    {activeOpenCount > 0
                      ? isHolding
                        ? `${activeOpenCount} khoản chưa giao đủ`
                        : isPayable
                          ? `${activeOpenCount} khoản chưa trả xong`
                          : `${activeOpenCount} chưa trả đủ`
                      : isHolding
                        ? "Đã giao đủ ✓"
                        : isPayable
                          ? "Không còn nợ ✓"
                          : "Đã thu đủ ✓"}
                  </span>
                </div>
                <strong>{showMoney(activeOutstanding)}</strong>
                <div className="mf-balance-bottom">
                  <span className="mf-balance-foot">
                    Tính cộng dồn xuyên tất cả các tháng · {activeTxCount} giao dịch
                  </span>
                  <div className="mf-lending-hero-btns">
                    <button
                      type="button"
                      className="mf-hero-btn"
                      onClick={() =>
                        setTxModalState({
                          open: true,
                          editing: null,
                          prefill: {
                            direction: "transfer",
                            transferKind: isHolding ? "hold_in" : isPayable ? "borrow" : "lend",
                          },
                        })
                      }
                    >
                      <Plus size={14} />{" "}
                      {isHolding ? "Nhận cầm hộ" : isPayable ? "Ghi đi vay" : "Ghi ứng hộ"}
                    </button>
                    <button
                      type="button"
                      className="mf-hero-btn ghost"
                      onClick={() =>
                        setTxModalState({
                          open: true,
                          editing: null,
                          prefill: {
                            direction: "transfer",
                            transferKind: isHolding ? "hold_out" : isPayable ? "payback" : "repay",
                          },
                        })
                      }
                    >
                      <Check size={14} />{" "}
                      {isHolding ? "Giao / Chuyển hộ" : isPayable ? "Ghi trả nợ" : "Ghi thu hoàn"}
                    </button>
                  </div>
                </div>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>
                    {isHolding
                      ? "Tổng đã nhận cầm hộ"
                      : isPayable
                        ? "Tổng đã đi vay"
                        : "Tổng đã ứng / cho vay"}
                  </span>
                  <span className={`mf-stat-icon ${isHolding || isPayable ? "income" : "expense"}`}>
                    {isHolding || isPayable ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                  </span>
                </div>
                <strong>{showMoney(activeTotalPrincipal)}</strong>
                <small>{activePeopleCount} đối tượng đã ghi nhận</small>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>
                    {isHolding
                      ? "Đã giao / Chuyển hộ"
                      : isPayable
                        ? "Đã trả nợ"
                        : "Đã thu hoàn"}
                  </span>
                  <span className="mf-stat-icon income">
                    <CheckCircle2 size={16} />
                  </span>
                </div>
                <strong className="income">{showMoney(activeTotalSettled)}</strong>
                <small>
                  {activeTotalPrincipal > 0
                    ? `${isHolding ? (activeTotalKept > 0 ? `Giữ lại ${showMoney(activeTotalKept)} · ` : "") + "Đã xử lý" : isPayable ? "Đã trả" : "Đã thu lại"} ${activePct}% · ${activeSettledCount} đã xong`
                    : isHolding
                      ? "Chưa có khoản cầm hộ"
                      : isPayable
                        ? "Chưa có khoản đi vay"
                        : "Chưa có khoản ứng hộ"}
                </small>
              </article>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>
                    {isHolding
                      ? "Chi tiết khoản cầm hộ / rút hộ"
                      : isPayable
                        ? "Chi tiết người bạn đang vay"
                        : "Chi tiết theo từng người / đối tượng"}
                  </h2>
                  <p>
                    {isHolding ? (
                      <>
                        Bấm <b>Giao đủ</b> hoặc <b>Giao 1 phần</b> để trừ tiền đã rút đưa / chuyển hộ mà
                        không làm lệch Thu/Chi tháng và tách riêng khỏi sổ vay nợ.
                      </>
                    ) : isPayable ? (
                      <>
                        Bấm <b>Trả đủ</b> hoặc <b>Trả 1 phần</b> để trừ tiền từ ví trả nợ mà không làm
                        đội Chi tiêu tháng.
                      </>
                    ) : (
                      <>
                        Bấm <b>Thu đủ</b> hoặc <b>Thu 1 phần</b> để ghi nhận tiền hoàn về ví mà không làm
                        lệch Thu/Chi tháng.
                      </>
                    )}
                  </p>
                </div>
                {loadingLending ? <span className="mf-tag">Đang tải…</span> : null}
              </div>

              <div className="mf-lending-toolbar">
                <div className="mf-filter-pills" role="tablist" aria-label="Lọc trạng thái">
                  {(
                    [
                      [
                        "open",
                        `${isHolding ? "Đang cầm" : isPayable ? "Cần trả" : "Còn nợ"} (${activeOpenCount})`,
                      ],
                      [
                        "settled",
                        `${isHolding ? "Đã giao đủ" : isPayable ? "Đã trả xong" : "Đã trả đủ"} (${activeSettledCount})`,
                      ],
                      ["all", `Tất cả (${activePeople.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={lendingFilter === key}
                      className={lendingFilter === key ? "active" : ""}
                      onClick={() => setLendingFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {(() => {
                  const foldVi = (s: string) =>
                    s
                      .toLowerCase()
                      .normalize("NFD")
                      .replace(/[\u0300-\u036f]/g, "")
                      .replace(/đ/g, "d")
                      .trim();
                  const qFold = foldVi(lendingSearch);
                  const suggestions = activePeople
                    .filter((p) => !qFold || foldVi(p.name).includes(qFold))
                    .slice(0, 8);
                  return (
                    <div className="mf-lending-search-wrap">
                      <Search size={15} className="mf-lending-search-ico" />
                      <input
                        type="text"
                        className="mf-lending-search"
                        placeholder={
                          isHolding
                            ? "Tìm người nhờ cầm hộ..."
                            : isPayable
                              ? "Tìm tên người cho vay..."
                              : "Tìm tên người vay..."
                        }
                        value={lendingSearch}
                        onFocus={() => setLendingSearchFocused(true)}
                        onBlur={() => {
                          window.setTimeout(() => setLendingSearchFocused(false), 140);
                        }}
                        onChange={(e) => {
                          setLendingSearch(e.target.value);
                          setLendingSearchFocused(true);
                        }}
                      />
                      {lendingSearch ? (
                        <button
                          type="button"
                          className="mf-lending-search-clear"
                          aria-label="Xóa từ khóa tìm kiếm"
                          onClick={() => setLendingSearch("")}
                        >
                          <X size={14} />
                        </button>
                      ) : null}
                      {lendingSearchFocused && suggestions.length > 0 ? (
                        <div className="mf-lending-suggest-menu" role="listbox">
                          {suggestions.map((p) => (
                            <button
                              key={p.key}
                              type="button"
                              className="mf-lending-suggest-item"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setLendingSearch(p.name);
                                setExpandedLendingKey(p.key);
                                if (
                                  (lendingFilter === "open" && p.status !== "open") ||
                                  (lendingFilter === "settled" && p.status !== "settled")
                                ) {
                                  setLendingFilter("all");
                                }
                                setLendingSearchFocused(false);
                              }}
                            >
                              <span className={`mf-lending-suggest-dot ${p.status}`} />
                              <span className="mf-lending-suggest-name">{p.name}</span>
                              <em className={`mf-lending-suggest-meta ${p.status}`}>
                                {p.status === "open"
                                  ? `${isHolding ? "Cầm hộ" : isPayable ? "Cần trả" : "Nợ"} ${showCompact(p.remaining)}`
                                  : p.status === "settled"
                                    ? isHolding
                                      ? "Đã giao đủ ✓"
                                      : isPayable
                                        ? "Đã trả xong ✓"
                                        : "Đã trả đủ ✓"
                                    : `${isHolding ? "Giao dư" : isPayable ? "Trả dư" : "Thu dư"} ${showCompact(Math.abs(p.remaining))}`}
                              </em>
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  );
                })()}
              </div>

              {(() => {
                const foldVi = (s: string) =>
                  s
                    .toLowerCase()
                    .normalize("NFD")
                    .replace(/[\u0300-\u036f]/g, "")
                    .replace(/đ/g, "d")
                    .trim();
                const q = foldVi(lendingSearch);
                const visiblePeople = activePeople.filter((p) => {
                  if (lendingFilter === "open" && p.status !== "open") return false;
                  if (lendingFilter === "settled" && p.status !== "settled") return false;
                  if (q && !foldVi(p.name).includes(q)) return false;
                  return true;
                });

                if (visiblePeople.length === 0) {
                  return (
                    <div className="mf-empty-compact">
                      <p>
                        {activePeople.length === 0
                          ? isHolding
                            ? "Chưa có khoản cầm hộ / rút hộ nào. Bấm “+ Nhận cầm hộ” ở trên hoặc tách từ giao dịch nhận tiền ngân hàng."
                            : isPayable
                              ? "Chưa có khoản đi vay nào. Bấm “+ Ghi đi vay” ở trên để ghi nhận tiền vay vào ví và theo dõi trả nợ."
                              : "Chưa có giao dịch Ứng hộ hoặc Thu nợ nào. Bấm “+ Ghi ứng hộ” ở trên để bắt đầu theo dõi."
                          : lendingFilter === "open" && !q
                            ? isHolding
                              ? "Mọi khoản cầm hộ đều đã giao / chuyển lại đủ ✓"
                              : isPayable
                                ? "Tuyệt vời! Bạn đã trả hết mọi khoản vay — không còn khoản nợ nào ✓"
                                : "Tuyệt vời! Hiện không có ai đang nợ — mọi khoản ứng hộ đều đã thu đủ ✓"
                            : "Không có đối tượng nào khớp bộ lọc hiện tại."}
                      </p>
                      {lendingFilter === "open" && activePeople.length > 0 && !q ? (
                        <button
                          type="button"
                          className="mf-btn-soft sm"
                          style={{ marginTop: 8 }}
                          onClick={() => setLendingFilter("settled")}
                        >
                          Xem lịch sử{" "}
                          {isHolding ? "đã giao đủ" : isPayable ? "đã trả xong" : "đã trả đủ"} (
                          {activeSettledCount})
                        </button>
                      ) : null}
                    </div>
                  );
                }

                return (
                  <div className="mf-lending-list">
                    {visiblePeople.map((person) => {
                      const resolvedAmt = person.repaid + (person.kept ?? 0);
                      const pct =
                        person.lent > 0
                          ? Math.min(100, Math.round((resolvedAmt / person.lent) * 100))
                          : resolvedAmt > 0
                            ? 100
                            : 0;
                      const expanded = expandedLendingKey === person.key;
                      return (
                        <article
                          key={`${lendingMode}:${person.key}`}
                          className={`mf-lending-card ${person.status} ${
                            isHolding ? "is-holding" : isPayable ? "is-payable" : ""
                          }`}
                        >
                          <div className="mf-lending-card-top">
                            <button
                              type="button"
                              className="mf-lending-person-head"
                              onClick={() =>
                                setExpandedLendingKey(expanded ? "" : person.key)
                              }
                            >
                              <span className={`mf-lending-avatar ${person.status}`}>
                                {person.isUnnamed ? "?" : person.name.slice(0, 1).toUpperCase()}
                              </span>
                              <div className="mf-lending-person-info">
                                <div className="mf-lending-title-row">
                                  <b>{person.name}</b>
                                  <span className={`mf-lending-status ${person.status}`}>
                                    {person.status === "open" ? (
                                      <>
                                        {isHolding ? "Đang cầm" : isPayable ? "Cần trả" : "Còn nợ"}{" "}
                                        {showMoney(person.remaining)}
                                      </>
                                    ) : person.status === "settled" ? (
                                      <>
                                        <CheckCircle2 size={13} />{" "}
                                        {isHolding
                                          ? "Đã giao đủ"
                                          : isPayable
                                            ? "Đã trả xong"
                                            : "Đã trả đủ"}
                                      </>
                                    ) : (
                                      <>
                                        {isHolding ? "Giao dư" : isPayable ? "Trả dư" : "Thu dư"}{" "}
                                        {showMoney(Math.abs(person.remaining))}
                                      </>
                                    )}
                                  </span>
                                </div>
                                <small>
                                  {isHolding ? "Đã nhận cầm" : isPayable ? "Đã vay" : "Đã ứng"}{" "}
                                  {showMoney(person.lent)} · {isHolding ? "Đã giao" : "Đã trả"}{" "}
                                  {showMoney(person.repaid)}
                                  {isHolding && (person.kept ?? 0) > 0
                                    ? ` · Giữ lại ${showMoney(person.kept ?? 0)}`
                                    : ""}{" "}
                                  · {person.count} giao dịch
                                </small>
                              </div>
                            </button>

                            <div className="mf-lending-actions">
                              {person.status === "open" ? (
                                <>
                                  <button
                                    type="button"
                                    className="mf-btn-primary sm"
                                    onClick={() =>
                                      setTxModalState({
                                        open: true,
                                        editing: null,
                                        prefill: {
                                          direction: "transfer",
                                          transferKind: isHolding
                                            ? "hold_out"
                                            : isPayable
                                              ? "payback"
                                              : "repay",
                                          amount: person.remaining,
                                          counterpartyName: person.isUnnamed ? "" : person.name,
                                          message: isHolding
                                            ? person.isUnnamed
                                              ? "Giao lại / chuyển hộ"
                                              : `Giao lại / chuyển hộ cho ${person.name}`
                                            : isPayable
                                              ? person.isUnnamed
                                                ? "Trả nợ đã vay"
                                                : `Trả nợ cho ${person.name}`
                                              : person.isUnnamed
                                                ? "Thu hoàn tiền ứng hộ"
                                                : `Thu hoàn từ ${person.name}`,
                                        },
                                      })
                                    }
                                  >
                                    <Check size={14} />{" "}
                                    {isHolding ? "Giao đủ" : isPayable ? "Trả đủ" : "Thu đủ"}
                                  </button>
                                  <button
                                    type="button"
                                    className="mf-btn-soft sm"
                                    onClick={() =>
                                      setTxModalState({
                                        open: true,
                                        editing: null,
                                        prefill: {
                                          direction: "transfer",
                                          transferKind: isHolding
                                            ? "hold_out"
                                            : isPayable
                                              ? "payback"
                                              : "repay",
                                          counterpartyName: person.isUnnamed ? "" : person.name,
                                          message: isHolding
                                            ? person.isUnnamed
                                              ? "Giao 1 phần tiền cầm hộ"
                                              : `Giao 1 phần cầm hộ cho ${person.name}`
                                            : isPayable
                                              ? person.isUnnamed
                                                ? "Trả nợ 1 phần"
                                                : `Trả nợ 1 phần cho ${person.name}`
                                              : person.isUnnamed
                                                ? "Thu hoàn 1 phần ứng hộ"
                                                : `Thu hoàn 1 phần từ ${person.name}`,
                                        },
                                      })
                                    }
                                  >
                                    {isHolding
                                      ? "Giao 1 phần"
                                      : isPayable
                                        ? "Trả 1 phần"
                                        : "Thu 1 phần"}
                                  </button>
                                  {isHolding ? (
                                    <button
                                      type="button"
                                      className="mf-btn-soft sm"
                                      title="Chốt phần tiền dư thuộc về bạn — giữ nguyên số gốc đã nhận và KHÔNG trừ ví"
                                      onClick={() =>
                                        setTxModalState({
                                          open: true,
                                          editing: null,
                                          prefill: {
                                            direction: "transfer",
                                            transferKind: "hold_keep",
                                            amount: person.remaining,
                                            source:
                                              person.transactions.find(
                                                (t) => t.transferKind === "hold_in",
                                              )?.source ?? person.transactions[0]?.source,
                                            counterpartyName: person.isUnnamed ? "" : person.name,
                                            message: person.isUnnamed
                                              ? "Giữ lại phần dư (của tôi)"
                                              : `Giữ lại phần dư từ ${person.name}`,
                                          },
                                        })
                                      }
                                    >
                                      Giữ phần dư
                                    </button>
                                  ) : null}
                                </>
                              ) : null}
                              <button
                                type="button"
                                className="mf-btn-soft sm"
                                onClick={() =>
                                  setTxModalState({
                                    open: true,
                                    editing: null,
                                    prefill: {
                                      direction: "transfer",
                                      transferKind: isHolding
                                        ? "hold_in"
                                        : isPayable
                                          ? "borrow"
                                          : "lend",
                                      counterpartyName: person.isUnnamed ? "" : person.name,
                                      message: isHolding
                                        ? person.isUnnamed
                                          ? "Nhận cầm hộ / rút hộ"
                                          : `Nhận cầm hộ từ ${person.name}`
                                        : isPayable
                                          ? person.isUnnamed
                                            ? "Đi vay / Mượn tiền"
                                            : `Vay thêm từ ${person.name}`
                                          : person.isUnnamed
                                            ? "Ứng hộ / Cho vay"
                                            : `Ứng hộ cho ${person.name}`,
                                    },
                                  })
                                }
                              >
                                <Plus size={13} />{" "}
                                {isHolding ? "Nhận thêm" : isPayable ? "Vay thêm" : "Ứng thêm"}
                              </button>
                              <button
                                type="button"
                                className="mf-icon-btn"
                                aria-label={expanded ? "Thu gọn" : "Xem lịch sử"}
                                onClick={() =>
                                  setExpandedLendingKey(expanded ? "" : person.key)
                                }
                              >
                                {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                              </button>
                            </div>
                          </div>

                          <div className="mf-lending-progress-wrap">
                            <div className="mf-progress-bar slim">
                              <i
                                style={{
                                  width: `${pct}%`,
                                  background:
                                    person.status === "settled"
                                      ? "#258750"
                                      : person.status === "overpaid"
                                        ? "#2563eb"
                                        : isHolding
                                          ? "#0f766e"
                                          : isPayable
                                            ? "#4f46e5"
                                            : "#d97706",
                                }}
                              />
                            </div>
                            <span>{pct}%</span>
                          </div>

                          {person.isUnnamed && person.status === "open" ? (
                            <p className="mf-lending-unnamed-hint">
                              Mẹo: Mở rộng danh sách bên dưới rồi bấm biểu tượng sửa (bút chì) để gắn tên
                              {isHolding
                                ? " người nhờ cầm hộ"
                                : isPayable
                                  ? " người cho vay"
                                  : " người vay"}{" "}
                              cho các giao dịch cũ.
                            </p>
                          ) : null}

                          {expanded ? (
                            <div className="mf-lending-tx-list">
                              {person.transactions.map((tx) => {
                                const isKeep = tx.transferKind === "hold_keep";
                                const isOutflow =
                                  tx.transferKind === "lend" ||
                                  tx.transferKind === "payback" ||
                                  tx.transferKind === "hold_out";
                                const tagLabel =
                                  tx.transferKind === "lend"
                                    ? "Ứng hộ"
                                    : tx.transferKind === "repay"
                                      ? "Thu hoàn"
                                      : tx.transferKind === "borrow"
                                        ? "Đi vay"
                                        : tx.transferKind === "payback"
                                          ? "Trả nợ"
                                          : tx.transferKind === "hold_in"
                                            ? "Nhận cầm hộ"
                                            : tx.transferKind === "hold_keep"
                                              ? "Giữ lại (của tôi)"
                                              : "Giao / Chuyển hộ";
                                return (
                                  <div className="mf-lending-tx-row" key={tx.sourceEventId}>
                                    <span className={`mf-tag ${tx.transferKind}`}>
                                      {tagLabel}
                                    </span>
                                    <div className="mf-lending-tx-mid">
                                      <b>{tx.message || tagLabel}</b>
                                      <small>
                                        {tx.source}
                                        {isKeep ? " · Không trừ ví" : ""} ·{" "}
                                        {dateFormat.format(new Date(tx.occurredAt))}
                                        {tx.note ? ` · ${tx.note}` : ""}
                                      </small>
                                    </div>
                                    <strong
                                      className={isKeep ? "" : isOutflow ? "expense" : "income"}
                                    >
                                      {hideBalances
                                        ? "•••••• ₫"
                                        : isKeep
                                          ? formatVnd(tx.amount)
                                          : `${isOutflow ? "−" : "+"}${formatVnd(tx.amount)}`}
                                    </strong>
                                    <div className="mf-row-actions">
                                      <button
                                        type="button"
                                        className="mf-icon-btn"
                                        title="Sửa / gắn tên người"
                                        onClick={() =>
                                          setTxModalState({
                                            open: true,
                                            editing: {
                                              sourceEventId: tx.sourceEventId,
                                              source: tx.source,
                                              amount: tx.amount,
                                              direction: "transfer",
                                              transferKind: tx.transferKind,
                                              transferSide: isKeep
                                                ? undefined
                                                : isOutflow
                                                  ? "out"
                                                  : "in",
                                              counterpartyName: tx.counterpartyName,
                                              category: "other",
                                              occurredAt: tx.occurredAt,
                                              message: tx.message,
                                              note: tx.note,
                                            },
                                          })
                                        }
                                      >
                                        <Pencil size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        className="mf-icon-btn danger"
                                        title="Xóa"
                                        onClick={async () => {
                                          if (
                                            !window.confirm(
                                              `Xóa giao dịch ${tagLabel.toLowerCase()} (${formatVnd(tx.amount)})?`,
                                            )
                                          ) {
                                            return;
                                          }
                                          try {
                                            await deleteTransaction(tx.sourceEventId);
                                          } catch (err) {
                                            setError(
                                              err instanceof Error ? err.message : "Không xóa được.",
                                            );
                                          }
                                        }}
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                              {person.hasMoreTransactions ? (
                                <button
                                  type="button"
                                  className="mf-btn-soft sm mf-lending-load-more"
                                  disabled={loadingPersonKey === `${lendingMode}:${person.key}`}
                                  onClick={() =>
                                    void loadFullPersonLendingHistory(person.key, lendingMode)
                                  }
                                >
                                  {loadingPersonKey === `${lendingMode}:${person.key}`
                                    ? "Đang tải thêm…"
                                    : `Xem toàn bộ ${person.count} giao dịch của ${person.name}`}
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </article>
                      );
                    })}
                  </div>
                );
              })()}
            </section>
          </>
          );
        })() : null}

        {/* ==================== PAGE 7: YEARLY REPORT (12 MONTHS) ==================== */}
        {page === "yearly" ? (
          <>
            <section className="mf-panel mf-year-header-bar">
              <div className="mf-month-switcher">
                <button
                  type="button"
                  aria-label="Năm trước"
                  onClick={() => setSelectedYear((y) => y - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <span className="mf-month-label">Năm {selectedYear}</span>
                <button
                  type="button"
                  aria-label="Năm sau"
                  onClick={() => setSelectedYear((y) => y + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <button
                type="button"
                className="mf-btn-soft"
                onClick={() => downloadFileUrl(`/api/transactions/export?year=${selectedYear}`)}
              >
                <Download size={14} /> Xuất CSV năm {selectedYear}
              </button>
            </section>

            <section className="mf-summary-grid">
              <article className="mf-balance-card">
                <div className="mf-balance-top">
                  <span>TIẾT KIỆM TÍCH LŨY NĂM {selectedYear}</span>
                  <span className="mf-period-tag">
                    {yearlyData?.summary.transactionCount ?? 0} GD
                    {(yearlyData?.summary.totalIncome ?? 0) > 0
                      ? ` · Dư ${yearlyData?.summary.savingsRate ?? 0}%`
                      : ""}
                  </span>
                </div>
                <strong>
                  {showMoney(yearlyData?.summary.totalNet ?? 0, { signed: "net" })}
                </strong>
                <span className="mf-balance-foot">
                  Trung bình chi {showCompact(yearlyData?.summary.avgMonthlyExpense ?? 0)}/tháng (
                  {yearlyData?.summary.activeMonths ?? 0} tháng có phát sinh)
                </span>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>Tổng thu cả năm</span>
                  <span className="mf-stat-icon income">
                    <ArrowDownLeft size={16} />
                  </span>
                </div>
                <strong className="income">
                  {showMoney(yearlyData?.summary.totalIncome ?? 0, { signed: "income" })}
                </strong>
                <small>Toàn bộ tiền vào trong năm {selectedYear}</small>
              </article>

              <article className="mf-stat-card">
                <div className="mf-stat-head">
                  <span>Tổng chi cả năm</span>
                  <span className="mf-stat-icon expense">
                    <ArrowUpRight size={16} />
                  </span>
                </div>
                <strong className="expense">
                  {showMoney(yearlyData?.summary.totalExpenses ?? 0, { signed: "expense" })}
                </strong>
                <small>Không bao gồm giao dịch chuyển nội bộ</small>
              </article>
            </section>

            <section className="mf-panel">
              <div className="mf-panel-head">
                <div>
                  <h2>Biểu đồ Thu – Chi 12 tháng · {selectedYear}</h2>
                  <p>Bấm vào từng tháng để nhảy thẳng vào báo cáo chi tiết tháng đó</p>
                </div>
                {loadingYearly ? <span className="mf-tag">Đang tải…</span> : null}
              </div>
              <YearlyBarChart
                months={yearlyData?.months ?? []}
                masked={hideBalances}
                onSelectMonth={(m) => {
                  setSelectedMonth(m);
                  setPage("overview");
                }}
              />
            </section>

            <section className="mf-two-col">
              <div className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Top danh mục chi nhiều nhất năm {selectedYear}</h2>
                    <p>Xếp hạng từ cao xuống thấp theo tổng chi</p>
                  </div>
                </div>
                {!yearlyData || yearlyData.topExpenseCategories.length === 0 ? (
                  <div className="mf-empty-compact">
                    <p>Chưa có chi tiêu trong năm {selectedYear}.</p>
                  </div>
                ) : (
                  <div className="mf-year-cat-list">
                    {yearlyData.topExpenseCategories.slice(0, 8).map((c) => (
                      <div className="mf-year-cat-row" key={c.id}>
                        <span
                          className="mf-cat-tile-icon sm"
                          style={{ background: getSoftBgForColor(c.color) }}
                        >
                          <CategoryIcon name={c.icon} size={17} color={c.color} />
                        </span>
                        <div className="mf-year-cat-mid">
                          <div className="mf-year-cat-top">
                            <b>{c.label}</b>
                            <span>
                              {showMoney(c.amount)} ({c.percentage}%)
                            </span>
                          </div>
                          <div className="mf-progress-bar slim">
                            <i style={{ width: `${Math.max(4, c.percentage)}%`, background: c.color }} />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="mf-panel">
                <div className="mf-panel-head">
                  <div>
                    <h2>Dòng tiền theo Ngân hàng & Ví · {selectedYear}</h2>
                    <p>Tổng thu chi cả năm của từng nguồn</p>
                  </div>
                </div>
                {!yearlyData || yearlyData.topSources.length === 0 ? (
                  <div className="mf-empty-compact">
                    <p>Chưa có dữ liệu nguồn tiền trong năm {selectedYear}.</p>
                  </div>
                ) : (
                  <div className="mf-source-mini-list">
                    {yearlyData.topSources.slice(0, 8).map((src, idx) => (
                      <div className="mf-source-mini-row" key={src.source}>
                        <span
                          className="mf-source-badge"
                          style={{ background: getSourceColor(src.source, idx) }}
                        >
                          {src.source.slice(0, 2).toUpperCase()}
                        </span>
                        <span className="mf-source-mid">
                          <b>{src.source}</b>
                          <small>{src.count} giao dịch cả năm</small>
                        </span>
                        <span className="mf-source-nums">
                          {src.income > 0 ? <em className="income">+{showCompact(src.income)}</em> : null}
                          {src.expenses > 0 ? (
                            <em className="expense">−{showCompact(src.expenses)}</em>
                          ) : null}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        ) : null}

        <footer className="mf-footer">
          KASH · Quản lý thu chi thông minh, đồng bộ tự động Android & Web
        </footer>
      </section>

      {pwdModalOpen ? (
        <div
          className="mf-modal-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPwdModalOpen(false);
          }}
        >
          <section className="mf-modal mf-modal-sm" role="dialog" aria-modal="true">
            <div className="mf-modal-head">
              <div>
                <span className="mf-eyebrow">BẢO MẬT TÀI KHOẢN</span>
                <h2>Đổi mật khẩu</h2>
              </div>
              <button
                type="button"
                className="mf-close-btn"
                onClick={() => setPwdModalOpen(false)}
                aria-label="Đóng"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleChangePassword} className="mf-form">
              <label>
                Mật khẩu hiện tại
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={pwdCurrent}
                  onChange={(e) => setPwdCurrent(e.target.value)}
                  placeholder="Nhập mật khẩu đang dùng"
                />
              </label>
              <label>
                Mật khẩu mới (tối thiểu 10 ký tự)
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  value={pwdNew}
                  onChange={(e) => setPwdNew(e.target.value)}
                  placeholder="Ít nhất 10 ký tự"
                />
              </label>
              <label>
                Xác nhận mật khẩu mới
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  value={pwdConfirm}
                  onChange={(e) => setPwdConfirm(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới"
                />
              </label>
              <label className="mf-checkbox-row">
                <input
                  type="checkbox"
                  checked={pwdRevokeOthers}
                  onChange={(e) => setPwdRevokeOthers(e.target.checked)}
                />
                <span>Đăng xuất tất cả thiết bị khác sau khi đổi mật khẩu</span>
              </label>
              {pwdError ? <p className="mf-form-error">{pwdError}</p> : null}
              <div className="mf-modal-actions">
                <button
                  type="button"
                  className="mf-btn-soft"
                  onClick={() => setPwdModalOpen(false)}
                >
                  Hủy
                </button>
                <button type="submit" className="mf-btn-primary" disabled={pwdSaving}>
                  {pwdSaving ? "Đang lưu…" : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {txModalState.open ? (
        <TransactionModal
          editing={txModalState.editing}
          prefill={txModalState.prefill}
          categories={categorySummary}
          accounts={accounts}
          counterpartyHints={counterpartyHints}
          borrowingHints={borrowingHints}
          holdingHints={holdingHints}
          counterpartySuggestions={counterpartySuggestions}
          defaultMonth={activeMonth}
          defaultCategory={txModalState.defaultCategory}
          defaultDirection={txModalState.defaultDirection}
          defaultSource={lastUsedSource}
          onClose={() => setTxModalState({ open: false, editing: null, prefill: null })}
          onSave={saveTransactionModal}
          onSplit={splitTransactionModal}
          onDelete={deleteTransaction}
          onCreateAccount={createUserAccount}
        />
      ) : null}
    </main>
  );
}
