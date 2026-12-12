"use client";

import React from "react";
import { ChevronRight } from "lucide-react";

export type DonutSlice = {
  id: string;
  label: string;
  color: string;
  amount: number;
  percentage: number;
  count?: number;
};

export type WeeklyBucket = {
  label: string;
  range: string;
  income: number;
  expense: number;
};

export type MonthTrendPoint = {
  month: string;
  label: string;
  income: number;
  expenses: number;
  net: number;
};

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});

export function formatVnd(amount: number): string {
  return vndFormatter.format(Math.round(amount || 0));
}

export function formatCompactVnd(amount: number): string {
  const abs = Math.abs(amount || 0);
  const sign = amount < 0 ? "−" : "";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(1).replace(".", ",")} tỷ`;
  if (abs >= 1_000_000) {
    const val = abs / 1_000_000;
    return `${sign}${val >= 10 ? Math.round(val) : val.toFixed(1).replace(/\.0$/, "").replace(".", ",")} tr`;
  }
  if (abs >= 1_000) return `${sign}${Math.round(abs / 1_000)}k`;
  return `${sign}${Math.round(abs)} ₫`;
}

export function DonutChart({
  items,
  total,
  centerLabel,
  size = 176,
  strokeWidth = 24,
  maxLegend = 6,
  masked = false,
  onSelect,
}: {
  items: DonutSlice[];
  total: number;
  centerLabel: string;
  size?: number;
  strokeWidth?: number;
  maxLegend?: number;
  masked?: boolean;
  onSelect?: (id: string) => void;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const cx = size / 2;
  const cy = size / 2;
  const nonZero = items.filter((i) => i.amount > 0);
  const gap = nonZero.length > 1 ? 3 : 0;

  const slices = nonZero.reduce<{ item: DonutSlice; dashArray: string; dashOffset: number }[]>(
    (acc, item) => {
      const prevRatio = acc.reduce((s, e) => s + e.item.amount / Math.max(total, 1), 0);
      const ratio = item.amount / Math.max(total, 1);
      const arc = Math.max(2, ratio * circumference - gap);
      acc.push({
        item,
        dashArray: `${arc} ${circumference - arc}`,
        dashOffset: circumference * (1 - prevRatio),
      });
      return acc;
    },
    [],
  );

  return (
    <div className="mf-donut-wrap">
      <div className="mf-donut-svg-box" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <g transform={`rotate(-90 ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="#edf2ee"
              strokeWidth={strokeWidth}
            />
            {slices.map(({ item, dashArray, dashOffset }) => (
              <circle
                key={item.id}
                cx={cx}
                cy={cy}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={dashArray}
                strokeDashoffset={dashOffset}
                className={onSelect ? "mf-clickable-slice" : undefined}
                onClick={() => onSelect?.(item.id)}
              />
            ))}
          </g>
        </svg>
        <div className="mf-donut-center">
          <span>{centerLabel}</span>
          <strong>{masked ? "•••••" : total > 0 ? formatCompactVnd(total) : "0 ₫"}</strong>
        </div>
      </div>

      <div className="mf-donut-legend">
        {nonZero.length === 0 ? (
          <div className="mf-legend-empty">
            <b>Chưa có dữ liệu tháng này</b>
            <small>Giao dịch sẽ tự động hiển thị tỷ trọng tại đây.</small>
          </div>
        ) : (
          nonZero.slice(0, maxLegend).map((item) => (
            <button
              key={item.id}
              type="button"
              className="mf-legend-item"
              onClick={() => onSelect?.(item.id)}
              disabled={!onSelect}
            >
              <span className="mf-legend-dot" style={{ backgroundColor: item.color }} />
              <span className="mf-legend-info">
                <b>{item.label}</b>
                <small>{masked ? "•••••• ₫" : formatVnd(item.amount)}</small>
              </span>
              <span className="mf-legend-pct">{Math.round(item.percentage)}%</span>
              {onSelect ? (
                <span className="mf-legend-arrow">
                  <ChevronRight size={15} />
                </span>
              ) : null}
            </button>
          ))
        )}
      </div>
    </div>
  );
}

export function WeeklyBarChart({
  buckets,
  mode = "both",
  accentColor,
  masked = false,
}: {
  buckets: WeeklyBucket[];
  mode?: "both" | "expense" | "income";
  accentColor?: string;
  masked?: boolean;
}) {
  const maxVal = Math.max(
    1,
    ...buckets.map((b) =>
      mode === "both" ? Math.max(b.income, b.expense) : mode === "income" ? b.income : b.expense,
    ),
  );
  const singleColor = accentColor ?? (mode === "income" ? "#258750" : "#d45842");

  return (
    <div className="mf-bar-wrap">
      {mode === "both" ? (
        <div className="mf-bar-legend">
          <span>
            <i style={{ background: "#258750" }} /> Tiền vào
          </span>
          <span>
            <i style={{ background: "#d45842" }} /> Tiền ra
          </span>
        </div>
      ) : null}

      <div className="mf-bar-grid">
        {buckets.map((b) => {
          const inPct = b.income > 0 ? Math.max(6, Math.round((b.income / maxVal) * 100)) : 3;
          const outPct = b.expense > 0 ? Math.max(6, Math.round((b.expense / maxVal) * 100)) : 3;
          const singleVal = mode === "income" ? b.income : b.expense;
          const singlePct = singleVal > 0 ? Math.max(6, Math.round((singleVal / maxVal) * 100)) : 3;

          return (
            <div className="mf-bar-col" key={b.label}>
              <div className="mf-bar-top-val">
                {masked
                  ? "•••"
                  : mode === "both"
                    ? b.expense > 0
                      ? formatCompactVnd(b.expense)
                      : b.income > 0
                        ? `+${formatCompactVnd(b.income)}`
                        : "—"
                    : singleVal > 0
                      ? formatCompactVnd(singleVal)
                      : "—"}
              </div>
              <div className="mf-bar-stage">
                {mode === "both" ? (
                  <>
                    <div
                      className="mf-bar-stick"
                      title={`Tiền vào: ${formatVnd(b.income)}`}
                      style={{
                        height: `${inPct}%`,
                        background: b.income > 0 ? "#258750" : "#e8eee9",
                      }}
                    />
                    <div
                      className="mf-bar-stick"
                      title={`Tiền ra: ${formatVnd(b.expense)}`}
                      style={{
                        height: `${outPct}%`,
                        background: b.expense > 0 ? "#d45842" : "#e8eee9",
                      }}
                    />
                  </>
                ) : (
                  <div
                    className="mf-bar-stick single"
                    title={`${b.label}: ${formatVnd(singleVal)}`}
                    style={{
                      height: `${singlePct}%`,
                      background: singleVal > 0 ? singleColor : "#e8eee9",
                    }}
                  />
                )}
              </div>
              <div className="mf-bar-label">
                <b>{b.label}</b>
                <small>{b.range}</small>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SixMonthTrendChart({
  points,
  activeMonth,
  masked = false,
  onSelectMonth,
}: {
  points: MonthTrendPoint[];
  activeMonth: string;
  masked?: boolean;
  onSelectMonth?: (month: string) => void;
}) {
  const maxVal = Math.max(1, ...points.map((p) => Math.max(p.income, p.expenses)));

  return (
    <div className="mf-bar-wrap">
      <div className="mf-bar-legend">
        <span>
          <i style={{ background: "#258750" }} /> Tiền vào
        </span>
        <span>
          <i style={{ background: "#d45842" }} /> Tiền ra
        </span>
      </div>
      <div className="mf-trend-grid">
        {points.map((p) => {
          const inPct = p.income > 0 ? Math.max(6, Math.round((p.income / maxVal) * 100)) : 3;
          const outPct = p.expenses > 0 ? Math.max(6, Math.round((p.expenses / maxVal) * 100)) : 3;
          const isCurrent = p.month === activeMonth;
          return (
            <button
              key={p.month}
              type="button"
              className={`mf-trend-col ${isCurrent ? "active" : ""}`}
              onClick={() => onSelectMonth?.(p.month)}
              title={`${p.month}: Thu ${formatVnd(p.income)} · Chi ${formatVnd(p.expenses)}`}
            >
              <div className="mf-bar-top-val">
                {masked ? "•••" : p.expenses > 0 ? formatCompactVnd(p.expenses) : "—"}
              </div>
              <div className="mf-bar-stage">
                <div
                  className="mf-bar-stick"
                  style={{
                    height: `${inPct}%`,
                    background: p.income > 0 ? "#258750" : "#e8eee9",
                  }}
                />
                <div
                  className="mf-bar-stick"
                  style={{
                    height: `${outPct}%`,
                    background: p.expenses > 0 ? "#d45842" : "#e8eee9",
                  }}
                />
              </div>
              <div className="mf-bar-label">
                <b>{p.label}</b>
                <small className={p.net >= 0 ? "income" : "expense"}>
                  {masked
                    ? "•••"
                    : p.net === 0
                      ? "0"
                      : `${p.net > 0 ? "+" : ""}${formatCompactVnd(p.net)}`}
                </small>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function YearlyBarChart({
  months,
  masked = false,
  onSelectMonth,
}: {
  months: MonthTrendPoint[];
  masked?: boolean;
  onSelectMonth?: (month: string) => void;
}) {
  const maxVal = Math.max(1, ...months.map((m) => Math.max(m.income, m.expenses)));
  return (
    <div className="mf-bar-wrap">
      <div className="mf-bar-legend">
        <span>
          <i style={{ background: "#258750" }} /> Tiền vào (Thu)
        </span>
        <span>
          <i style={{ background: "#d45842" }} /> Tiền ra (Chi)
        </span>
      </div>
      <div className="mf-year-grid">
        {months.map((m) => {
          const inPct = m.income > 0 ? Math.max(6, Math.round((m.income / maxVal) * 100)) : 2;
          const outPct = m.expenses > 0 ? Math.max(6, Math.round((m.expenses / maxVal) * 100)) : 2;
          return (
            <button
              key={m.month}
              type="button"
              className="mf-year-col"
              onClick={() => onSelectMonth?.(m.month)}
              title={`${m.label}: Thu ${formatVnd(m.income)} · Chi ${formatVnd(m.expenses)}`}
            >
              <div className="mf-bar-top-val">
                {masked ? "•••" : m.expenses > 0 ? formatCompactVnd(m.expenses) : "—"}
              </div>
              <div className="mf-bar-stage">
                <div
                  className="mf-bar-stick thin"
                  style={{
                    height: `${inPct}%`,
                    background: m.income > 0 ? "#258750" : "#e8eee9",
                  }}
                />
                <div
                  className="mf-bar-stick thin"
                  style={{
                    height: `${outPct}%`,
                    background: m.expenses > 0 ? "#d45842" : "#e8eee9",
                  }}
                />
              </div>
              <div className="mf-bar-label">
                <b>{m.label}</b>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
