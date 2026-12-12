"use client";

import React, { useMemo, useState } from "react";
import {
  Banknote,
  Check,
  CreditCard,
  Landmark,
  Plus,
  Search,
  Wallet,
  X,
} from "lucide-react";
import {
  ACCOUNT_TYPE_LABELS,
  filterPresetAccounts,
  inferAccountMeta,
  type AccountType,
} from "@/lib/sources";

export type UserAccountOption = {
  id: string;
  name: string;
  type: AccountType;
  color: string;
  initialBalance?: number;
  currentBalance?: number;
  isDefault?: boolean;
};

export function AccountTypeIcon({
  type,
  size = 14,
  color = "currentColor",
}: {
  type: AccountType;
  size?: number;
  color?: string;
}) {
  switch (type) {
    case "cash":
      return <Banknote size={size} color={color} strokeWidth={2} />;
    case "wallet":
      return <Wallet size={size} color={color} strokeWidth={2} />;
    case "card":
      return <CreditCard size={size} color={color} strokeWidth={2} />;
    case "bank":
    default:
      return <Landmark size={size} color={color} strokeWidth={2} />;
  }
}

export function AccountPicker({
  value,
  accounts,
  onChange,
  onCreateAccount,
  label = "Tài khoản / Ví thanh toán",
}: {
  value: string;
  accounts: UserAccountOption[];
  onChange: (name: string) => void;
  onCreateAccount: (payload: {
    name: string;
    type: AccountType;
    color: string;
  }) => Promise<UserAccountOption | null>;
  label?: string;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<AccountType | "all">("all");
  const [customType, setCustomType] = useState<AccountType>("bank");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState("");

  const savedKeys = useMemo(
    () => new Set(accounts.map((a) => a.name.trim().toLocaleLowerCase("vi-VN"))),
    [accounts],
  );

  // If editing an older tx whose source isn't in accounts yet, still show it cleanly
  const displayAccounts = useMemo(() => {
    const valKey = value.trim().toLocaleLowerCase("vi-VN");
    if (value.trim() && !savedKeys.has(valKey)) {
      const meta = inferAccountMeta(value);
      return [
        { id: "current-val", name: value.trim(), type: meta.type, color: meta.color },
        ...accounts,
      ];
    }
    return accounts;
  }, [accounts, value, savedKeys]);

  const presets = useMemo(() => filterPresetAccounts(query, typeFilter), [query, typeFilter]);

  const handleSelectPreset = async (preset: { name: string; type: AccountType; color: string }) => {
    if (savedKeys.has(preset.name.toLocaleLowerCase("vi-VN"))) {
      onChange(preset.name);
      setDrawerOpen(false);
      setQuery("");
      return;
    }
    setCreating(true);
    setErr("");
    try {
      const created = await onCreateAccount(preset);
      onChange(created?.name ?? preset.name);
      setDrawerOpen(false);
      setQuery("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Không thêm được nguồn tiền.");
    } finally {
      setCreating(false);
    }
  };

  const handleCreateCustom = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setErr("Nhập tên tài khoản/ví (ít nhất 2 ký tự).");
      return;
    }
    setCreating(true);
    setErr("");
    try {
      const meta = inferAccountMeta(trimmed);
      const created = await onCreateAccount({
        name: trimmed,
        type: customType,
        color: meta.color,
      });
      onChange(created?.name ?? trimmed);
      setDrawerOpen(false);
      setQuery("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Không thêm được tài khoản.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="mf-acc-picker">
      <div className="mf-acc-picker-head">
        <span className="mf-picker-label">{label}</span>
        <button
          type="button"
          className="mf-acc-add-toggle"
          onClick={() => {
            setDrawerOpen((v) => !v);
            setErr("");
          }}
        >
          {drawerOpen ? (
            <>
              <X size={13} /> Đóng danh sách
            </>
          ) : (
            <>
              <Plus size={13} /> Thêm ví / NH
            </>
          )}
        </button>
      </div>

      {/* 1-tap chips of User's My Accounts */}
      <div className="mf-acc-chip-list">
        {displayAccounts.map((acc) => {
          const active = acc.name.trim().toLocaleLowerCase("vi-VN") === value.trim().toLocaleLowerCase("vi-VN");
          return (
            <button
              key={acc.id}
              type="button"
              className={`mf-acc-chip ${active ? "active" : ""}`}
              style={
                active
                  ? { background: acc.color, borderColor: acc.color, color: "#fff" }
                  : undefined
              }
              onClick={() => onChange(acc.name)}
            >
              <span
                className="mf-acc-chip-dot"
                style={{ background: active ? "rgba(255,255,255,0.22)" : `${acc.color}1e` }}
              >
                <AccountTypeIcon
                  type={acc.type}
                  size={13}
                  color={active ? "#fff" : acc.color}
                />
              </span>
              <span>{acc.name}</span>
              {active ? <Check size={13} strokeWidth={2.5} /> : null}
            </button>
          );
        })}
      </div>

      {/* Expandable 38-bank VN searchable picker + custom add */}
      {drawerOpen ? (
        <div className="mf-acc-drawer">
          <div className="mf-acc-search-wrap">
            <Search size={14} className="mf-acc-search-ico" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm nhanh 38 ngân hàng & ví (VD: VCB, MoMo, BIDV, TCB...)"
            />
          </div>

          <div className="mf-icon-group-tabs compact">
            {(["all", "bank", "wallet", "card", "cash"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={typeFilter === t ? "active" : ""}
                onClick={() => setTypeFilter(t)}
              >
                {t === "all" ? "Tất cả (38)" : ACCOUNT_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          <div className="mf-acc-preset-grid">
            {presets.map((preset) => {
              const owned = savedKeys.has(preset.name.toLocaleLowerCase("vi-VN"));
              return (
                <button
                  key={preset.code}
                  type="button"
                  disabled={creating}
                  className={`mf-acc-preset-btn ${owned ? "owned" : ""}`}
                  onClick={() => void handleSelectPreset(preset)}
                >
                  <span
                    className="mf-acc-preset-badge"
                    style={{ background: `${preset.color}1c`, color: preset.color }}
                  >
                    <AccountTypeIcon type={preset.type} size={14} color={preset.color} />
                  </span>
                  <span className="mf-acc-preset-name">{preset.name}</span>
                  {owned ? <Check size={13} color="#258750" /> : <Plus size={13} color="#7c8f83" />}
                </button>
              );
            })}
          </div>

          {query.trim().length >= 2 && !savedKeys.has(query.trim().toLocaleLowerCase("vi-VN")) ? (
            <div className="mf-acc-custom-bar">
              <select
                value={customType}
                onChange={(e) => setCustomType(e.target.value as AccountType)}
              >
                <option value="bank">Ngân hàng</option>
                <option value="wallet">Ví điện tử</option>
                <option value="card">Thẻ tín dụng</option>
                <option value="cash">Tiền mặt</option>
                <option value="other">Khác</option>
              </select>
              <button
                type="button"
                className="mf-btn-primary"
                disabled={creating}
                onClick={() => void handleCreateCustom()}
              >
                <Plus size={14} /> Thêm “{query.trim()}”
              </button>
            </div>
          ) : null}

          {err ? <p className="mf-form-error">{err}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
