"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown, Check, ClipboardPaste, X } from "lucide-react";
import { AccountPicker, type UserAccountOption } from "@/components/AccountPicker";
import { CategoryIcon } from "@/components/CategoryIcon";
import { getSoftBgForColor, type CategoryDirection } from "@/lib/finance";
import type { AccountType } from "@/lib/sources";

export type TransferKind = "internal" | "lend" | "repay" | "borrow" | "payback";

export function isDebtTransferKind(kind?: string): kind is "lend" | "repay" | "borrow" | "payback" {
  return kind === "lend" || kind === "repay" || kind === "borrow" || kind === "payback";
}

export type CounterpartyHintOption = {
  name: string;
  remaining: number;
  status: "open" | "settled" | "overpaid";
  lastActivityAt?: string;
};

function normalizeCounterpartyKey(input: string): string {
  return input.replace(/\s+/g, " ").trim().normalize("NFC").toLowerCase();
}

function foldVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function hasVietnameseDiacritics(input: string): boolean {
  return /[\u0300-\u036f]/.test(input.normalize("NFD")) || /[đĐ]/.test(input);
}

function matchesCounterpartySearch(name: string, query: string): boolean {
  const cleanQ = normalizeCounterpartyKey(query);
  if (!cleanQ) return true;
  if (hasVietnameseDiacritics(cleanQ)) {
    return normalizeCounterpartyKey(name).includes(cleanQ);
  }
  return foldVietnamese(name).includes(foldVietnamese(cleanQ));
}

function formatShortVnd(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1).replace(".", ",");
    return `${val}tr`;
  }
  if (abs >= 1_000) {
    return `${Math.round(abs / 1_000)}k`;
  }
  return `${abs}đ`;
}

export type TransactionPrefill = {
  amount?: number;
  source?: string;
  direction?: "income" | "expense" | "transfer";
  transferKind?: TransferKind;
  counterpartyName?: string;
  category?: string;
  message?: string;
  note?: string;
};

function parseReceiptOrSmsText(raw: string): {
  amount?: number;
  direction?: "income" | "expense";
  source?: string;
  category?: string;
  message: string;
} {
  const clean = raw.replace(/\s+/g, " ").trim();
  const fold = clean
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");

  // Score all reasonable VND amount candidates (skipping balance, fees, and transaction/bill IDs)
  const amtPatterns = [
    /(?:^|[\s:(\[])([+-])?\s*(\d{1,3}(?:[.,]\d{3})+)(?:[.,]00)?\s*(vnd|vnđ|đ|₫|d)?(?![\p{L}\d])/giu,
    /(?:^|[\s:(\[])([+-])?\s*(vnd|vnđ|đ|₫)\s*[:：]?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,9})/giu,
  ];
  const candidates: { amount: number; sign?: string; score: number }[] = [];
  for (let pIdx = 0; pIdx < amtPatterns.length; pIdx++) {
    const rx = amtPatterns[pIdx];
    let m: RegExpExecArray | null;
    while ((m = rx.exec(clean)) !== null) {
      const idx = m.index;
      const before = fold.slice(Math.max(0, idx - 26), idx);
      const nearBefore = fold.slice(Math.max(0, idx - 14), idx);
      const rawNum = pIdx === 0 ? m[2] : m[3];
      const hasUnit = pIdx === 1 || Boolean(m[3]);
      const num = Number((rawNum || "").replace(/[.,]/g, ""));
      if (num < 1000 || num > 1_000_000_000) continue;

      let score = 0;
      if (m[1] === "-" || m[1] === "+") score += 35;
      if (hasUnit) score += 25;
      const hasPositiveLabel = /(?:tong thanh toan|tong tien|so tien|thanh toan|chuyen tien|giao dich thanh cong)/.test(before);
      if (hasPositiveLabel) score += 30;
      if (/(?:so du|sd:|sd |balance|con lai|han muc)/.test(nearBefore)) score -= 85;
      if (/(?:phi giao dich|phi chuyen|phi:|phi |mien phi)/.test(nearBefore)) score -= 75;
      if (/(?:ma gd|ma giao dich|ma hoa don|ma khach hang|stk|so tai khoan|so tham chieu)/.test(nearBefore)) {
        score -= 80;
      }
      candidates.push({ amount: num, sign: m[1], score });
    }
  }
  const best = candidates.filter((c) => c.score > -20).sort((a, b) => b.score - a.score)[0];
  const amount = best?.amount;
  const detectedSign = best?.sign;

  let direction: "income" | "expense" = "expense";
  if (
    detectedSign === "+" ||
    /(?:nhan tien|nhan duoc|duoc cong|ghi co|hoan tien|tra luong)/.test(fold)
  ) {
    direction = "income";
  }

  const brandHints: [string, string[]][] = [
    ["MoMo", ["momo"]],
    ["ZaloPay", ["zalopay"]],
    ["ShopeePay", ["shopeepay"]],
    ["VNPay", ["vnpay"]],
    ["Vietcombank", ["vietcombank", "vcb"]],
    ["MBBank", ["mbbank", "mb bank"]],
    ["Techcombank", ["techcombank", "tcb"]],
    ["BIDV", ["bidv"]],
    ["VietinBank", ["vietinbank"]],
    ["ACB", ["acb"]],
    ["VPBank", ["vpbank"]],
    ["TPBank", ["tpbank"]],
    ["Sacombank", ["sacombank"]],
    ["VIB", ["vib"]],
  ];
  let source: string | undefined;
  for (const [label, keys] of brandHints) {
    if (keys.some((k) => fold.includes(k))) {
      source = label;
      break;
    }
  }

  let category: string | undefined;
  if (direction === "income") {
    category = /(?:luong|salary|thuong)/.test(fold) ? "salary" : "other";
  } else if (/(?:tien nuoc|hoa don nuoc|cap nuoc|evn|tien dien|internet|wifi|fpt|vnpt|viettel|hoa don|cuoc)/.test(fold)) {
    category = "bills";
  } else if (/(?:cafe|ca phe|coffee|highlands|phuc long|tra sua|grabfood|shopeefood|com|pho|bun|an uong|nha hang)/.test(fold)) {
    category = "food";
  } else if (/(?:grab|be |xanh sm|taxi|xang|petrolimex|gui xe|ve xe|ve may bay)/.test(fold)) {
    category = "transport";
  } else if (/(?:shopee|lazada|tiki|tiktok|sieu thi|winmart|bach hoa|coopmart|mua sam)/.test(fold)) {
    category = "shopping";
  } else if (/(?:thue nha|tien nha|chung cu|phong tro)/.test(fold)) {
    category = "housing";
  }

  return { amount, direction, source, category, message: clean.slice(0, 300) };
}

export type CategoryOption = {
  id: string;
  label: string;
  color: string;
  icon?: string;
  direction?: CategoryDirection;
};

export type EditableTransaction = {
  sourceEventId: string;
  source: string;
  amount: number;
  direction: "income" | "expense" | "transfer";
  transferKind?: TransferKind;
  transferSide?: "in" | "out";
  counterpartySource?: string;
  transferPairId?: string;
  counterpartyName?: string;
  category: string;
  occurredAt: string;
  message?: string;
  note?: string;
};

function toDateTimeLocalInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

function initialDateTimeValue(iso?: string, fallbackMonth?: string): string {
  if (iso) {
    const d = new Date(iso);
    if (!Number.isNaN(d.getTime())) return toDateTimeLocalInput(d);
  }
  const now = new Date();
  const curMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (fallbackMonth && fallbackMonth !== curMonth) {
    const [y, m] = fallbackMonth.split("-").map(Number);
    if (y && m) {
      const target = new Date(y, m - 1, Math.min(now.getDate(), 28), now.getHours(), now.getMinutes());
      return toDateTimeLocalInput(target);
    }
  }
  return toDateTimeLocalInput(now);
}

export function TransactionModal({
  editing,
  prefill,
  categories,
  accounts,
  counterpartyHints = [],
  borrowingHints = [],
  counterpartySuggestions = [],
  defaultMonth,
  defaultCategory,
  defaultDirection,
  defaultSource,
  onClose,
  onSave,
  onDelete,
  onCreateAccount,
}: {
  editing: EditableTransaction | null;
  prefill?: TransactionPrefill | null;
  categories: CategoryOption[];
  accounts: UserAccountOption[];
  counterpartyHints?: CounterpartyHintOption[];
  borrowingHints?: CounterpartyHintOption[];
  counterpartySuggestions?: string[];
  defaultMonth: string;
  defaultCategory?: string;
  defaultDirection?: "income" | "expense" | "transfer";
  defaultSource?: string;
  onClose: () => void;
  onSave: (payload: {
    sourceEventId?: string;
    source: string;
    toSource?: string;
    amount: number;
    direction: "income" | "expense" | "transfer";
    transferKind?: TransferKind;
    counterpartyName?: string;
    category: string;
    occurredAt: string;
    message: string;
    note: string;
    ruleKeyword?: string;
  }) => Promise<void>;
  onDelete?: (sourceEventId: string) => Promise<void>;
  onCreateAccount: (payload: {
    name: string;
    type: AccountType;
    color: string;
  }) => Promise<UserAccountOption | null>;
}) {
  const [direction, setDirection] = useState<"income" | "expense" | "transfer">(
    editing?.direction ?? prefill?.direction ?? defaultDirection ?? "expense",
  );
  const [transferKind, setTransferKind] = useState<TransferKind>(
    editing?.transferKind ?? prefill?.transferKind ?? "internal",
  );
  const [counterpartyName, setCounterpartyName] = useState(
    editing?.counterpartyName ?? prefill?.counterpartyName ?? "",
  );
  const [amount, setAmount] = useState(
    editing ? String(editing.amount) : prefill?.amount ? String(prefill.amount) : "",
  );
  const isEditingInternalTransfer =
    editing?.direction === "transfer" &&
    (!editing.transferKind || editing.transferKind === "internal");
  const isEditingIncomingLeg =
    isEditingInternalTransfer &&
    editing?.transferSide === "in" &&
    Boolean(editing?.counterpartySource);

  const [source, setSource] = useState(() => {
    if (isEditingIncomingLeg && editing?.counterpartySource) {
      return editing.counterpartySource;
    }
    return editing?.source ?? prefill?.source ?? defaultSource ?? accounts[0]?.name ?? "Tiền mặt";
  });
  const [toSource, setToSource] = useState(() => {
    if (isEditingIncomingLeg && editing?.source) {
      return editing.source;
    }
    if (isEditingInternalTransfer && editing?.counterpartySource) {
      return editing.counterpartySource;
    }
    const startSrc =
      (isEditingIncomingLeg ? editing?.counterpartySource : editing?.source) ??
      prefill?.source ??
      defaultSource ??
      accounts[0]?.name ??
      "Tiền mặt";
    const other = accounts.find((a) => a.name.toLowerCase() !== startSrc.toLowerCase());
    return other?.name ?? "Tiền mặt";
  });
  const [category, setCategory] = useState(
    editing?.category ||
    prefill?.category ||
    defaultCategory ||
    ((prefill?.direction ?? defaultDirection) === "income" ? "salary" : "food"),
  );
  const [dateTime, setDateTime] = useState(() =>
    initialDateTimeValue(editing?.occurredAt, defaultMonth),
  );
  const [message, setMessage] = useState(editing?.message ?? prefill?.message ?? "");
  const [note, setNote] = useState(editing?.note ?? prefill?.note ?? "");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteHint, setPasteHint] = useState("");
  const [saveAsRule, setSaveAsRule] = useState(false);
  const [ruleKeyword, setRuleKeyword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const visibleCategories = useMemo(() => {
    if (direction === "transfer") return [];
    const filtered = categories.filter(
      (c) => (c.direction ?? "expense") === direction || c.direction === "both",
    );
    return filtered.length > 0 ? filtered : categories;
  }, [categories, direction]);

  const isBorrowSide = transferKind === "borrow" || transferKind === "payback";
  const isDebtTransfer =
    transferKind === "lend" ||
    transferKind === "repay" ||
    transferKind === "borrow" ||
    transferKind === "payback";

  const normalizedHints = useMemo<CounterpartyHintOption[]>(() => {
    const primary = isBorrowSide ? borrowingHints : counterpartyHints;
    const secondary = isBorrowSide ? counterpartyHints : borrowingHints;
    const seen = new Set<string>();
    const merged: CounterpartyHintOption[] = [];
    for (const h of primary) {
      const k = normalizeCounterpartyKey(h.name);
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(h);
      }
    }
    for (const h of secondary) {
      const k = normalizeCounterpartyKey(h.name);
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push({ name: h.name, remaining: 0, status: "settled", lastActivityAt: h.lastActivityAt });
      }
    }
    for (const name of counterpartySuggestions) {
      const k = normalizeCounterpartyKey(name);
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push({ name, remaining: 0, status: "settled" });
      }
    }
    return merged;
  }, [isBorrowSide, borrowingHints, counterpartyHints, counterpartySuggestions]);

  const smartCounterpartyChips = useMemo<CounterpartyHintOption[]>(() => {
    const q = normalizeCounterpartyKey(counterpartyName);
    if (q) {
      return normalizedHints
        .filter((h) => matchesCounterpartySearch(h.name, counterpartyName))
        .slice(0, 8);
    }
    const sorted = [...normalizedHints];
    if (transferKind === "repay" || transferKind === "payback") {
      sorted.sort((a, b) => {
        const aOpen = a.remaining > 0 ? 0 : 1;
        const bOpen = b.remaining > 0 ? 0 : 1;
        if (aOpen !== bOpen) return aOpen - bOpen;
        if (a.remaining !== b.remaining) return b.remaining - a.remaining;
        return (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? "");
      });
    } else {
      sorted.sort((a, b) => (b.lastActivityAt ?? "").localeCompare(a.lastActivityAt ?? ""));
    }
    return sorted.slice(0, 6);
  }, [normalizedHints, counterpartyName, transferKind]);

  const matchedSideHint = useMemo(() => {
    const q = normalizeCounterpartyKey(counterpartyName);
    if (!q) return null;
    const activeSide = isBorrowSide ? borrowingHints : counterpartyHints;
    return activeSide.find((h) => normalizeCounterpartyKey(h.name) === q) ?? null;
  }, [isBorrowSide, borrowingHints, counterpartyHints, counterpartyName]);

  const matchedOpenDebtor = useMemo(() => {
    if (!matchedSideHint || matchedSideHint.remaining <= 0) return null;
    return matchedSideHint;
  }, [matchedSideHint]);

  const effectiveRemaining = useMemo(() => {
    if (!matchedSideHint) return null;
    let base = Math.max(0, matchedSideHint.remaining);
    if (
      editing &&
      editing.direction === "transfer" &&
      editing.transferKind === transferKind &&
      normalizeCounterpartyKey(editing.counterpartyName ?? "") ===
        normalizeCounterpartyKey(counterpartyName)
    ) {
      base += editing.amount;
    }
    return base;
  }, [matchedSideHint, editing, transferKind, counterpartyName]);

  const overpaymentInfo = useMemo(() => {
    if (direction !== "transfer" || (transferKind !== "repay" && transferKind !== "payback")) {
      return null;
    }
    if (!matchedSideHint || effectiveRemaining === null) return null;
    const numericAmount = Math.round(Number(amount));
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= effectiveRemaining) return null;
    return {
      name: matchedSideHint.name,
      remaining: effectiveRemaining,
      excess: numericAmount - effectiveRemaining,
      entered: numericAmount,
    };
  }, [direction, transferKind, matchedSideHint, effectiveRemaining, amount]);

  const handleSelectCounterpartyHint = (hint: CounterpartyHintOption) => {
    setCounterpartyName(hint.name);
    if ((transferKind === "repay" || transferKind === "payback") && hint.remaining > 0) {
      if (!amount.trim()) {
        setAmount(String(hint.remaining));
      }
      if (!message.trim()) {
        setMessage(
          transferKind === "payback" ? `Trả nợ cho ${hint.name}` : `Thu hoàn từ ${hint.name}`,
        );
      }
    }
  };

  const handleDirectionChange = (nextDir: "income" | "expense" | "transfer") => {
    setDirection(nextDir);
    if (nextDir === "transfer") {
      if (toSource.trim().toLowerCase() === source.trim().toLowerCase()) {
        const other = accounts.find(
          (a) => a.name.trim().toLowerCase() !== source.trim().toLowerCase(),
        );
        if (other) setToSource(other.name);
      }
      return;
    }
    const stillValid = categories.some(
      (c) =>
        c.id === category &&
        ((c.direction ?? "expense") === nextDir || c.direction === "both"),
    );
    if (!stillValid) {
      const fallback = categories.find(
        (c) => (c.direction ?? "expense") === nextDir || c.direction === "both",
      );
      setCategory(fallback?.id ?? (nextDir === "income" ? "salary" : "food"));
    }
  };

  const setQuickTime = (deltaDays: number) => {
    const d = new Date();
    d.setDate(d.getDate() + deltaDays);
    setDateTime(toDateTimeLocalInput(d));
  };

  const handleSourceChange = (nextSource: string) => {
    const prevSource = source;
    setSource(nextSource);
    if (
      direction === "transfer" &&
      transferKind === "internal" &&
      nextSource.trim().toLowerCase() === toSource.trim().toLowerCase()
    ) {
      if (prevSource.trim().toLowerCase() !== nextSource.trim().toLowerCase()) {
        setToSource(prevSource);
      } else {
        const other = accounts.find(
          (a) => a.name.trim().toLowerCase() !== nextSource.trim().toLowerCase(),
        );
        if (other) setToSource(other.name);
      }
    }
  };

  const handleToSourceChange = (nextTo: string) => {
    const prevTo = toSource;
    setToSource(nextTo);
    if (
      direction === "transfer" &&
      transferKind === "internal" &&
      nextTo.trim().toLowerCase() === source.trim().toLowerCase()
    ) {
      if (prevTo.trim().toLowerCase() !== nextTo.trim().toLowerCase()) {
        setSource(prevTo);
      } else {
        const other = accounts.find(
          (a) => a.name.trim().toLowerCase() !== nextTo.trim().toLowerCase(),
        );
        if (other) setSource(other.name);
      }
    }
  };

  const handleSwapTransferSources = () => {
    const prevFrom = source;
    setSource(toSource);
    setToSource(prevFrom);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const numericAmount = Math.round(Number(amount));
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setError("Nhập số tiền nguyên lớn hơn 0.");
      return;
    }
    if (!source.trim()) {
      setError("Nhập nguồn tiền / ngân hàng.");
      return;
    }
    if (direction === "transfer" && transferKind === "internal") {
      if (!toSource.trim()) {
        setError("Chọn ví / tài khoản đích nhận tiền.");
        return;
      }
      if (toSource.trim().toLowerCase() === source.trim().toLowerCase()) {
        setError("Ví nguồn và ví đích phải khác nhau.");
        return;
      }
    }
    const parsedDate = new Date(dateTime);
    if (!dateTime || Number.isNaN(parsedDate.getTime())) {
      setError("Ngày giờ giao dịch chưa hợp lệ.");
      return;
    }

    if (overpaymentInfo) {
      const isPayback = transferKind === "payback";
      const confirmMsg =
        overpaymentInfo.remaining > 0
          ? isPayback
            ? `Số tiền trả nợ (${overpaymentInfo.entered.toLocaleString("vi-VN")} ₫) vượt số nợ bạn đang thiếu ${overpaymentInfo.name} (${overpaymentInfo.remaining.toLocaleString("vi-VN")} ₫, dư ${overpaymentInfo.excess.toLocaleString("vi-VN")} ₫).\n\nBạn vẫn muốn lưu khoản trả dư này?`
            : `Số tiền thu hoàn (${overpaymentInfo.entered.toLocaleString("vi-VN")} ₫) vượt số nợ còn lại của ${overpaymentInfo.name} (${overpaymentInfo.remaining.toLocaleString("vi-VN")} ₫, dư ${overpaymentInfo.excess.toLocaleString("vi-VN")} ₫).\n\nBạn vẫn muốn lưu khoản thu dư này?`
          : isPayback
            ? `Khoản vay với ${overpaymentInfo.name} hiện đã trả xong (còn 0 ₫). Bạn vẫn muốn lưu khoản trả dư ${overpaymentInfo.entered.toLocaleString("vi-VN")} ₫?`
            : `${overpaymentInfo.name} hiện đã trả đủ (còn 0 ₫). Bạn vẫn muốn lưu khoản thu dư ${overpaymentInfo.entered.toLocaleString("vi-VN")} ₫?`;
      if (!window.confirm(confirmMsg)) {
        return;
      }
    }

    setSaving(true);
    setError("");
    try {
      await onSave({
        sourceEventId: editing?.sourceEventId,
        source: source.trim(),
        toSource:
          direction === "transfer" && transferKind === "internal"
            ? toSource.trim()
            : undefined,
        amount: numericAmount,
        direction,
        transferKind: direction === "transfer" ? transferKind : undefined,
        counterpartyName:
          direction === "transfer" && isDebtTransfer
            ? counterpartyName.trim()
            : undefined,
        category: category || "other",
        occurredAt: parsedDate.toISOString(),
        message: message.trim(),
        note: note.trim(),
        ruleKeyword: saveAsRule && direction !== "transfer" ? ruleKeyword.trim() : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu giao dịch.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="mf-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section className="mf-modal" role="dialog" aria-modal="true">
        <div className="mf-modal-head">
          <div>
            <span className="mf-eyebrow">GIAO DỊCH</span>
            <h2>{editing ? "Chi tiết & Sửa giao dịch" : "Thêm giao dịch mới"}</h2>
          </div>
          <button type="button" className="mf-close-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mf-form">
          {!editing ? (
            <div className="mf-paste-parse-wrap">
              <button
                type="button"
                className="mf-paste-toggle"
                onClick={() => setPasteOpen((v) => !v)}
              >
                <ClipboardPaste size={14} />
                {pasteOpen ? "Ẩn khung dán biên lai" : "Dán nhanh nội dung biên lai / tin nhắn MoMo, NH"}
              </button>
              {pasteOpen ? (
                <div className="mf-paste-box">
                  <textarea
                    rows={2}
                    value={pasteText}
                    onChange={(e) => setPasteText(e.target.value)}
                    placeholder="Dán nội dung chuyển khoản / hóa đơn nước từ MoMo hoặc ngân hàng..."
                  />
                  <div className="mf-paste-actions">
                    <button
                      type="button"
                      className="mf-btn-soft"
                      onClick={() => {
                        if (!pasteText.trim()) return;
                        const parsed = parseReceiptOrSmsText(pasteText);
                        if (parsed.amount) setAmount(String(parsed.amount));
                        if (parsed.direction) setDirection(parsed.direction);
                        if (parsed.source) setSource(parsed.source);
                        if (parsed.category) setCategory(parsed.category);
                        if (parsed.message) setMessage(parsed.message);
                        setPasteHint(
                          parsed.amount
                            ? `Đã điền tự động ${parsed.amount.toLocaleString("vi-VN")} ₫${parsed.source ? ` · ${parsed.source}` : ""}.`
                            : "Đã điền nội dung — hãy nhập thêm số tiền.",
                        );
                        setPasteOpen(false);
                      }}
                    >
                      Tự động điền form
                    </button>
                  </div>
                </div>
              ) : null}
              {pasteHint ? <small className="mf-paste-ok">{pasteHint}</small> : null}
            </div>
          ) : null}

          <div className="mf-type-switch three">
            <button
              type="button"
              className={direction === "expense" ? "active expense" : ""}
              onClick={() => handleDirectionChange("expense")}
            >
              Tiền ra (Chi)
            </button>
            <button
              type="button"
              className={direction === "income" ? "active income" : ""}
              onClick={() => handleDirectionChange("income")}
            >
              Tiền vào (Thu)
            </button>
            <button
              type="button"
              className={direction === "transfer" ? "active transfer" : ""}
              onClick={() => handleDirectionChange("transfer")}
            >
              Nội bộ
            </button>
          </div>

          {direction === "transfer" ? (
            <div className="mf-transfer-kind-wrap">
              <div className="mf-type-switch three">
                <button
                  type="button"
                  className={transferKind === "internal" ? "active transfer" : ""}
                  onClick={() => setTransferKind("internal")}
                >
                  Chuyển 2 ví
                </button>
                <button
                  type="button"
                  className={transferKind === "lend" ? "active expense" : ""}
                  onClick={() => setTransferKind("lend")}
                >
                  Ứng hộ / Cho vay
                </button>
                <button
                  type="button"
                  className={transferKind === "repay" ? "active income" : ""}
                  onClick={() => setTransferKind("repay")}
                >
                  Thu nợ / Hoàn
                </button>
              </div>
              <div className="mf-type-switch two">
                <button
                  type="button"
                  className={transferKind === "borrow" ? "active borrow" : ""}
                  onClick={() => setTransferKind("borrow")}
                >
                  Đi vay / Mượn tiền
                </button>
                <button
                  type="button"
                  className={transferKind === "payback" ? "active payback" : ""}
                  onClick={() => setTransferKind("payback")}
                >
                  Trả nợ đã vay
                </button>
              </div>
              <p className="mf-transfer-hint">
                {transferKind === "lend"
                  ? "Trừ số dư ví đã chi hộ/cho vay nhưng không làm đội tổng Chi tiêu tháng."
                  : transferKind === "repay"
                    ? "Cộng lại số dư ví nhận hoàn tiền nhưng không làm đội tổng Thu nhập tháng."
                    : transferKind === "borrow"
                      ? "Cộng tiền vay vào ví nhưng không tính vào Thu nhập tháng, đồng thời theo dõi số nợ cần trả."
                      : transferKind === "payback"
                        ? "Trừ số dư ví trả nợ nhưng không tính vào Chi tiêu tháng, đồng thời trừ vào khoản nợ bạn đang thiếu."
                        : "Chọn ví gửi và ví nhận — hệ thống tự cập nhật đồng thời cả hai ví và không tính trùng vào Thu/Chi tháng."}
              </p>
            </div>
          ) : null}

          <div className="mf-form-row">
            <label>
              Số tiền (VNĐ)
              <input
                type="number"
                min={1}
                step={1}
                required
                placeholder="50000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                autoFocus
              />
            </label>
            <label>
              Ngày & giờ giao dịch
              <input
                type="datetime-local"
                required
                value={dateTime}
                onChange={(e) => setDateTime(e.target.value)}
              />
            </label>
          </div>

          <div className="mf-quick-chips">
            {[20000, 50000, 100000, 200000, 500000].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setAmount(String((Number(amount) || 0) + val))}
              >
                +{val / 1000}k
              </button>
            ))}
            {amount ? (
              <button type="button" onClick={() => setAmount("")}>
                Xóa số
              </button>
            ) : null}
            <button type="button" onClick={() => setQuickTime(0)}>
              Bây giờ
            </button>
            <button type="button" onClick={() => setQuickTime(-1)}>
              Hôm qua
            </button>
          </div>

          <AccountPicker
            value={source}
            accounts={accounts}
            onChange={handleSourceChange}
            onCreateAccount={onCreateAccount}
            label={
              direction === "transfer"
                ? transferKind === "lend"
                  ? "Từ ví ứng hộ / cho vay"
                  : transferKind === "repay"
                    ? "Vào ví nhận hoàn tiền / thu nợ"
                    : transferKind === "borrow"
                      ? "Vào ví nhận tiền vay"
                      : transferKind === "payback"
                        ? "Từ ví dùng để trả nợ"
                        : "Từ tài khoản / ví (gửi tiền)"
                : undefined
            }
          />

          {direction === "transfer" && transferKind === "internal" ? (
            <>
              <div className="mf-swap-row">
                <button
                  type="button"
                  className="mf-swap-btn"
                  onClick={handleSwapTransferSources}
                >
                  <ArrowUpDown size={13} />
                  Đảo chiều ví gửi ↔ nhận
                </button>
              </div>
              <AccountPicker
                value={toSource}
                accounts={accounts}
                onChange={handleToSourceChange}
                onCreateAccount={onCreateAccount}
                label="Sang tài khoản / ví (nhận tiền)"
              />
            </>
          ) : null}

          {direction === "transfer" && isDebtTransfer ? (
            <div className="mf-counterparty-field">
              <label>
                {transferKind === "lend"
                  ? "Người vay / Đối tượng ứng hộ"
                  : transferKind === "repay"
                    ? "Người trả / Đối tượng thu hoàn"
                    : transferKind === "borrow"
                      ? "Người cho vay / Nguồn vay"
                      : "Trả nợ cho ai"}
                <input
                  type="text"
                  maxLength={80}
                  placeholder={
                    transferKind === "repay"
                      ? "Chọn người đang nợ bên dưới hoặc nhập tên..."
                      : transferKind === "payback"
                        ? "Chọn người bạn đang nợ bên dưới hoặc nhập tên..."
                        : transferKind === "borrow"
                          ? "VD: Anh Tuấn, Bố mẹ, Ngân hàng..."
                          : "VD: Minh, Team ăn trưa, Bố mẹ..."
                  }
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                />
              </label>
              {matchedOpenDebtor &&
                (transferKind === "repay" || transferKind === "payback") &&
                Number(amount) !== matchedOpenDebtor.remaining ? (
                <div className="mf-debtor-quick-fill">
                  <span>
                    {transferKind === "payback" ? (
                      <>
                        Bạn đang nợ <b>{matchedOpenDebtor.name}</b>{" "}
                        <b>{matchedOpenDebtor.remaining.toLocaleString("vi-VN")} ₫</b>
                      </>
                    ) : (
                      <>
                        <b>{matchedOpenDebtor.name}</b> đang nợ{" "}
                        <b>{matchedOpenDebtor.remaining.toLocaleString("vi-VN")} ₫</b>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    className="mf-btn-soft sm"
                    onClick={() => setAmount(String(matchedOpenDebtor.remaining))}
                  >
                    Điền đủ
                  </button>
                </div>
              ) : null}
              {overpaymentInfo ? (
                <div className="mf-overpay-warn" role="status">
                  <span>
                    {overpaymentInfo.remaining > 0 ? (
                      <>
                        Vượt nợ còn lại của <b>{overpaymentInfo.name}</b> (còn{" "}
                        <b>{overpaymentInfo.remaining.toLocaleString("vi-VN")} ₫</b>, dư{" "}
                        <b>{overpaymentInfo.excess.toLocaleString("vi-VN")} ₫</b>). Hệ thống sẽ hỏi xác
                        nhận trước khi lưu.
                      </>
                    ) : (
                      <>
                        <b>{overpaymentInfo.name}</b> hiện đã trả xong (còn <b>0 ₫</b>). Lưu tiếp sẽ ghi
                        nhận khoản {transferKind === "payback" ? "trả dư" : "thu dư"}.
                      </>
                    )}
                  </span>
                  {overpaymentInfo.remaining > 0 ? (
                    <button
                      type="button"
                      className="mf-btn-soft sm"
                      onClick={() => setAmount(String(overpaymentInfo.remaining))}
                    >
                      Đặt đúng {formatShortVnd(overpaymentInfo.remaining)}
                    </button>
                  ) : null}
                </div>
              ) : null}
              {smartCounterpartyChips.length > 0 ? (
                <div className="mf-quick-chips">
                  {smartCounterpartyChips.map((hint) => {
                    const isSelected =
                      normalizeCounterpartyKey(counterpartyName) ===
                      normalizeCounterpartyKey(hint.name);
                    const hasDebt = hint.remaining > 0;
                    return (
                      <button
                        key={hint.name}
                        type="button"
                        className={`${isSelected ? "active" : ""} ${hasDebt ? "has-debt" : ""}`}
                        onClick={() => handleSelectCounterpartyHint(hint)}
                      >
                        {hint.name}
                        {hasDebt ? (
                          <em className="mf-chip-debt">
                            {" "}
                            · {isBorrowSide ? "cần trả" : "nợ"} {formatShortVnd(hint.remaining)}
                          </em>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}

          {direction !== "transfer" ? (
            <div className="mf-cat-select-wrap">
              <span className="mf-picker-label">Danh mục</span>
              <div className="mf-cat-chip-grid">
                {visibleCategories.map((cat) => {
                  const active = category === cat.id;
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
                      onClick={() => setCategory(cat.id)}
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
          ) : null}

          <label>
            Nội dung tin nhắn / Chi tiết giao dịch
            <textarea
              rows={3}
              maxLength={500}
              placeholder="Nội dung tin nhắn ngân hàng/ví hoặc mô tả chi tiết giao dịch..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>

          <label>
            <span>
              Ghi chú cá nhân <span className="mf-optional">(không bắt buộc)</span>
            </span>
            <input
              type="text"
              maxLength={200}
              placeholder="VD: Ăn trưa cùng team, chia bill..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          {direction !== "transfer" ? (
            <div className="mf-rule-box">
              <label className="mf-checkbox-row">
                <input
                  type="checkbox"
                  checked={saveAsRule}
                  onChange={(e) => setSaveAsRule(e.target.checked)}
                />
                <span>Nhớ quy tắc tự phân loại cho các giao dịch tương tự lần sau</span>
              </label>
              {saveAsRule ? (
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Nhập từ khóa (VD: Highlands, GrabFood, EVN...)"
                  value={ruleKeyword}
                  onChange={(e) => setRuleKeyword(e.target.value)}
                />
              ) : null}
            </div>
          ) : null}

          {error ? <p className="mf-form-error">{error}</p> : null}

          <div className="mf-modal-actions">
            {editing && onDelete ? (
              <button
                type="button"
                className="mf-btn-danger"
                disabled={saving}
                onClick={async () => {
                  if (!window.confirm("Xóa giao dịch này khỏi sổ thu chi?")) return;
                  setSaving(true);
                  try {
                    await onDelete(editing.sourceEventId);
                    onClose();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Không xóa được giao dịch.");
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                Xóa giao dịch
              </button>
            ) : null}
            <button type="submit" className="mf-btn-primary" disabled={saving}>
              {saving ? "Đang lưu…" : editing ? "Lưu thay đổi" : "Thêm giao dịch"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
