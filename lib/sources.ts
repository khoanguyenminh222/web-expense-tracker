export type AccountType = "cash" | "bank" | "wallet" | "card" | "other";

export type PresetAccount = {
  code: string;
  name: string;
  type: AccountType;
  color: string;
  aliases: string[];
};

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: "Tiền mặt",
  wallet: "Ví điện tử",
  bank: "Ngân hàng",
  card: "Thẻ tín dụng",
  other: "Khác",
};

export const PRESET_ACCOUNTS: readonly PresetAccount[] = [
  // Tiền mặt & Thẻ
  { code: "cash", name: "Tiền mặt", type: "cash", color: "#258750", aliases: ["tien mat", "cash", "vi tien", "tm"] },
  { code: "credit", name: "Thẻ tín dụng", type: "card", color: "#4f46e5", aliases: ["the tin dung", "credit", "visa", "mastercard", "jcb"] },

  // Ví điện tử (7)
  { code: "momo", name: "MoMo", type: "wallet", color: "#a50064", aliases: ["momo", "vi momo"] },
  { code: "zalopay", name: "ZaloPay", type: "wallet", color: "#0284c7", aliases: ["zalopay", "zp", "zalo"] },
  { code: "shopeepay", name: "ShopeePay", type: "wallet", color: "#ea580c", aliases: ["shopeepay", "spay", "airpay", "shopee"] },
  { code: "vnpay", name: "VNPay", type: "wallet", color: "#005baa", aliases: ["vnpay", "vn pay"] },
  { code: "viettelmoney", name: "Viettel Money", type: "wallet", color: "#dc2626", aliases: ["viettel money", "viettelpay", "vtpay"] },
  { code: "vnptmoney", name: "VNPT Money", type: "wallet", color: "#0066b3", aliases: ["vnpt money", "vnptpay"] },
  { code: "googlewallet", name: "Google Wallet", type: "wallet", color: "#1a73e8", aliases: ["google wallet", "gpay", "google pay"] },

  // Ngân hàng Việt Nam & Quốc tế (29 — khớp 100% với Android Notification Parser)
  { code: "vcb", name: "Vietcombank", type: "bank", color: "#1b7a43", aliases: ["vcb", "vietcombank", "digibank"] },
  { code: "mb", name: "MBBank", type: "bank", color: "#1d4ed8", aliases: ["mb", "mbbank", "mb bank", "quan doi"] },
  { code: "techcombank", name: "Techcombank", type: "bank", color: "#dc2626", aliases: ["tcb", "techcombank", "techcom"] },
  { code: "bidv", name: "BIDV", type: "bank", color: "#0f766e", aliases: ["bidv", "smartbanking"] },
  { code: "vietinbank", name: "VietinBank", type: "bank", color: "#005596", aliases: ["vietin", "vietinbank", "ctg", "ipay"] },
  { code: "agribank", name: "Agribank", type: "bank", color: "#9b1c2e", aliases: ["agribank", "agri"] },
  { code: "acb", name: "ACB", type: "bank", color: "#2563eb", aliases: ["acb", "acb one", "a chau"] },
  { code: "vpbank", name: "VPBank", type: "bank", color: "#15803d", aliases: ["vpbank", "vpb", "vpbank neo"] },
  { code: "cake", name: "Cake by VPBank", type: "bank", color: "#db2777", aliases: ["cake", "cake by vpbank"] },
  { code: "tpbank", name: "TPBank", type: "bank", color: "#7c3aed", aliases: ["tpb", "tpbank", "tien phong"] },
  { code: "sacombank", name: "Sacombank", type: "bank", color: "#0369a1", aliases: ["sacombank", "stb", "sacom"] },
  { code: "vib", name: "VIB", type: "bank", color: "#0284c7", aliases: ["vib", "myvib"] },
  { code: "hdbank", name: "HDBank", type: "bank", color: "#b91c1c", aliases: ["hdb", "hdbank"] },
  { code: "shb", name: "SHB", type: "bank", color: "#d97706", aliases: ["shb", "sai gon ha noi"] },
  { code: "ocb", name: "OCB", type: "bank", color: "#16a34a", aliases: ["ocb", "omni", "phuong dong"] },
  { code: "msb", name: "MSB", type: "bank", color: "#ea580c", aliases: ["msb", "maritime"] },
  { code: "eximbank", name: "Eximbank", type: "bank", color: "#0284c7", aliases: ["eximbank", "eib", "exim"] },
  { code: "seabank", name: "SeABank", type: "bank", color: "#dc2626", aliases: ["seabank", "sea"] },
  { code: "lpbank", name: "LPBank", type: "bank", color: "#ca8a04", aliases: ["lpbank", "lpb", "lienviet", "lv24h"] },
  { code: "namabank", name: "Nam A Bank", type: "bank", color: "#b45309", aliases: ["nam a", "namabank", "nab"] },
  { code: "bacabank", name: "Bac A Bank", type: "bank", color: "#0f766e", aliases: ["bac a", "bacabank", "bab"] },
  { code: "timo", name: "Timo / BVBank", type: "bank", color: "#6d28d9", aliases: ["timo", "bvbank", "ban viet"] },
  { code: "tnex", name: "TNEX", type: "bank", color: "#0891b2", aliases: ["tnex"] },
  { code: "hsbc", name: "HSBC", type: "bank", color: "#dc2626", aliases: ["hsbc"] },
  { code: "shinhan", name: "Shinhan", type: "bank", color: "#1d4ed8", aliases: ["shinhan", "sol"] },
  { code: "uob", name: "UOB", type: "bank", color: "#1e40af", aliases: ["uob", "tmrw"] },
  { code: "sc", name: "Standard Chartered", type: "bank", color: "#0d9488", aliases: ["standard chartered", "scb"] },
  { code: "cimb", name: "CIMB", type: "bank", color: "#be123c", aliases: ["cimb", "octo"] },
  { code: "woori", name: "Woori Bank", type: "bank", color: "#0284c7", aliases: ["woori"] },
] as const;

export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

export function isValidAccountType(value: unknown): value is AccountType {
  return (
    value === "cash" ||
    value === "bank" ||
    value === "wallet" ||
    value === "card" ||
    value === "other"
  );
}

export function inferAccountMeta(name: string): { type: AccountType; color: string } {
  const norm = normalizeSearchText(name);
  for (const preset of PRESET_ACCOUNTS) {
    const presetNorm = normalizeSearchText(preset.name);
    if (norm === presetNorm || preset.aliases.some((a) => norm.includes(a))) {
      return { type: preset.type, color: preset.color };
    }
  }
  if (norm.includes("the ") || norm.includes("visa") || norm.includes("master") || norm.includes("credit")) {
    return { type: "card", color: "#4f46e5" };
  }
  if (norm.includes("bank") || norm.includes("ngan hang") || norm.includes("sms")) {
    return { type: "bank", color: "#2563eb" };
  }
  if (norm.includes("pay") || norm.includes("vi ")) {
    return { type: "wallet", color: "#0891b2" };
  }
  return { type: "other", color: "#6b7c74" };
}

export function filterPresetAccounts(query: string, typeFilter: AccountType | "all" = "all") {
  const q = normalizeSearchText(query);
  return PRESET_ACCOUNTS.filter((item) => {
    if (typeFilter !== "all" && item.type !== typeFilter) return false;
    if (!q) return true;
    return (
      normalizeSearchText(item.name).includes(q) ||
      item.code.includes(q) ||
      item.aliases.some((a) => a.includes(q))
    );
  });
}
