export type CategoryDirection = "expense" | "income" | "both";

export type CategoryColorOption = {
  color: string;
  softBg: string;
  name: string;
};

export const CATEGORY_COLORS: readonly CategoryColorOption[] = [
  { color: "#e07a3d", softBg: "#fdf0e6", name: "Cam đất" },
  { color: "#3b82c4", softBg: "#e8f2fc", name: "Xanh dương" },
  { color: "#258750", softBg: "#e5f6ec", name: "Xanh lá" },
  { color: "#a855c7", softBg: "#f6ebfb", name: "Tím" },
  { color: "#d94f6d", softBg: "#fcebf0", name: "Hồng đỏ" },
  { color: "#d49a2a", softBg: "#fcf4e3", name: "Hổ phách" },
  { color: "#2e8b7d", softBg: "#e5f5f2", name: "Xanh ngọc" },
  { color: "#6466d6", softBg: "#ededfb", name: "Chàm" },
  { color: "#2b95b5", softBg: "#e6f5fa", name: "Xanh biển" },
  { color: "#6b7c74", softBg: "#edf2ee", name: "Xám xanh" },
] as const;

export type IconGroupId =
  | "all"
  | "food"
  | "shopping"
  | "transport"
  | "home"
  | "health"
  | "entertainment"
  | "finance"
  | "life";

export const ICON_GROUPS: readonly { id: IconGroupId; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "food", label: "Ăn uống" },
  { id: "shopping", label: "Mua sắm" },
  { id: "transport", label: "Di chuyển" },
  { id: "home", label: "Nhà & Tiện ích" },
  { id: "health", label: "Sức khỏe" },
  { id: "entertainment", label: "Giải trí & Học" },
  { id: "finance", label: "Tài chính" },
  { id: "life", label: "Đời sống" },
] as const;

export type CategoryIconOption = {
  id: string;
  label: string;
  group: Exclude<IconGroupId, "all">;
};

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] = [
  // Ăn uống (8)
  { id: "cafe-outline", label: "Cà phê", group: "food" },
  { id: "restaurant-outline", label: "Ăn uống", group: "food" },
  { id: "fast-food-outline", label: "Đồ ăn nhanh", group: "food" },
  { id: "pizza-outline", label: "Pizza / Tiệc", group: "food" },
  { id: "beer-outline", label: "Nhậu / Bia", group: "food" },
  { id: "wine-outline", label: "Đồ uống", group: "food" },
  { id: "ice-cream-outline", label: "Trà sữa / Kem", group: "food" },
  { id: "nutrition-outline", label: "Thực phẩm", group: "food" },

  // Mua sắm (8)
  { id: "cart-outline", label: "Siêu thị", group: "shopping" },
  { id: "bag-handle-outline", label: "Mua sắm", group: "shopping" },
  { id: "shirt-outline", label: "Quần áo", group: "shopping" },
  { id: "glasses-outline", label: "Phụ kiện", group: "shopping" },
  { id: "watch-outline", label: "Đồng hồ", group: "shopping" },
  { id: "diamond-outline", label: "Trang sức", group: "shopping" },
  { id: "gift-outline", label: "Quà tặng", group: "shopping" },
  { id: "pricetag-outline", label: "Khuyến mãi", group: "shopping" },

  // Di chuyển (8)
  { id: "car-outline", label: "Ô tô / Grab", group: "transport" },
  { id: "bus-outline", label: "Xe buýt", group: "transport" },
  { id: "bicycle-outline", label: "Xe đạp", group: "transport" },
  { id: "airplane-outline", label: "Du lịch / Bay", group: "transport" },
  { id: "train-outline", label: "Tàu hỏa", group: "transport" },
  { id: "boat-outline", label: "Tàu thủy", group: "transport" },
  { id: "speedometer-outline", label: "Xăng xe", group: "transport" },
  { id: "map-outline", label: "Bản đồ / Tour", group: "transport" },

  // Nhà & Tiện ích (8)
  { id: "home-outline", label: "Nhà ở", group: "home" },
  { id: "bed-outline", label: "Thuê phòng", group: "home" },
  { id: "receipt-outline", label: "Hóa đơn", group: "home" },
  { id: "flash-outline", label: "Tiền điện", group: "home" },
  { id: "water-outline", label: "Tiền nước", group: "home" },
  { id: "wifi-outline", label: "Internet / Wi-Fi", group: "home" },
  { id: "call-outline", label: "Điện thoại", group: "home" },
  { id: "build-outline", label: "Sửa chữa", group: "home" },

  // Sức khỏe (6)
  { id: "medkit-outline", label: "Y tế / Thuốc", group: "health" },
  { id: "fitness-outline", label: "Thể thao", group: "health" },
  { id: "barbell-outline", label: "Gym", group: "health" },
  { id: "walk-outline", label: "Chạy bộ", group: "health" },
  { id: "bandage-outline", label: "Khám bệnh", group: "health" },
  { id: "heart-outline", label: "Chăm sóc", group: "health" },

  // Giải trí & Học tập (10)
  { id: "game-controller-outline", label: "Game / Giải trí", group: "entertainment" },
  { id: "film-outline", label: "Xem phim", group: "entertainment" },
  { id: "musical-notes-outline", label: "Âm nhạc", group: "entertainment" },
  { id: "headset-outline", label: "Podcast / Nhạc", group: "entertainment" },
  { id: "camera-outline", label: "Chụp ảnh", group: "entertainment" },
  { id: "ticket-outline", label: "Vé sự kiện", group: "entertainment" },
  { id: "school-outline", label: "Học phí", group: "entertainment" },
  { id: "book-outline", label: "Sách vở", group: "entertainment" },
  { id: "library-outline", label: "Khóa học", group: "entertainment" },
  { id: "laptop-outline", label: "Công nghệ", group: "entertainment" },

  // Tài chính & Thu nhập (8)
  { id: "briefcase-outline", label: "Lương / Công việc", group: "finance" },
  { id: "cash-outline", label: "Tiền mặt / Thưởng", group: "finance" },
  { id: "card-outline", label: "Thẻ tín dụng", group: "finance" },
  { id: "wallet-outline", label: "Ví tiền", group: "finance" },
  { id: "trending-up-outline", label: "Đầu tư", group: "finance" },
  { id: "stats-chart-outline", label: "Chứng khoán", group: "finance" },
  { id: "return-down-back-outline", label: "Hoàn tiền", group: "finance" },
  { id: "business-outline", label: "Kinh doanh", group: "finance" },

  // Đời sống (8)
  { id: "paw-outline", label: "Thú cưng", group: "life" },
  { id: "people-outline", label: "Gia đình / Bạn bè", group: "life" },
  { id: "happy-outline", label: "Con cái / Cá nhân", group: "life" },
  { id: "flower-outline", label: "Làm đẹp / Hoa", group: "life" },
  { id: "leaf-outline", label: "Cây cảnh", group: "life" },
  { id: "planet-outline", label: "Khám phá", group: "life" },
  { id: "umbrella-outline", label: "Bảo hiểm", group: "life" },
  { id: "apps-outline", label: "Khác", group: "life" },
] as const;

const VALID_ICON_SET = new Set<string>(CATEGORY_ICON_OPTIONS.map((i) => i.id));

export function isValidCategoryIcon(value: unknown): value is string {
  return typeof value === "string" && VALID_ICON_SET.has(value);
}

export function isValidCategoryDirection(value: unknown): value is CategoryDirection {
  return value === "expense" || value === "income" || value === "both";
}

export function getSoftBgForColor(color: string): string {
  const found = CATEGORY_COLORS.find((c) => c.color.toLowerCase() === color.toLowerCase());
  if (found) return found.softBg;
  if (/^#[0-9a-f]{6}$/i.test(color)) return `${color}1e`;
  return "#edf2ee";
}

export const EXPENSE_CATEGORIES = [
  { id: "food", label: "Ăn uống", icon: "restaurant-outline", color: "#e07a3d", softBg: "#fdf0e6", direction: "expense" as const },
  { id: "transport", label: "Di chuyển", icon: "car-outline", color: "#3b82c4", softBg: "#e8f2fc", direction: "expense" as const },
  { id: "shopping", label: "Mua sắm", icon: "bag-handle-outline", color: "#a855c7", softBg: "#f6ebfb", direction: "expense" as const },
  { id: "bills", label: "Hóa đơn", icon: "receipt-outline", color: "#d49a2a", softBg: "#fcf4e3", direction: "expense" as const },
  { id: "housing", label: "Nhà ở", icon: "home-outline", color: "#2e8b7d", softBg: "#e5f5f2", direction: "expense" as const },
  { id: "health", label: "Sức khỏe", icon: "medkit-outline", color: "#d94f6d", softBg: "#fcebf0", direction: "expense" as const },
  { id: "entertainment", label: "Giải trí", icon: "game-controller-outline", color: "#6466d6", softBg: "#ededfb", direction: "expense" as const },
  { id: "education", label: "Học tập", icon: "school-outline", color: "#2b95b5", softBg: "#e6f5fa", direction: "expense" as const },
  { id: "salary", label: "Lương & Thưởng", icon: "briefcase-outline", color: "#258750", softBg: "#e5f6ec", direction: "income" as const },
  { id: "refund", label: "Hoàn tiền", icon: "return-down-back-outline", color: "#24947a", softBg: "#e2f5f0", direction: "income" as const },
  { id: "other", label: "Khác", icon: "apps-outline", color: "#6b7c74", softBg: "#edf2ee", direction: "both" as const },
] as const;

export const DEFAULT_CATEGORY_MAP = new Map<
  string,
  { id: string; label: string; icon: string; color: string; softBg: string; direction: CategoryDirection }
>(EXPENSE_CATEGORIES.map((c) => [c.id, c]));

export type ExpenseCategory = string;

export const TOTAL_BUDGET_KEY = "__total__";

export function isExpenseCategory(value: unknown): value is ExpenseCategory {
  return typeof value === "string" && /^[a-z][a-z0-9_-]{0,63}$/.test(value);
}

export function isBudgetKey(value: unknown): value is string {
  return value === TOTAL_BUDGET_KEY || isExpenseCategory(value);
}

export function isValidSourceEventId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{8,100}$/.test(value);
}

export function getMonthWindow(monthParam: string | null) {
  const offset = 7 * 60 * 60 * 1000; // Vietnam UTC+7
  const localNow = new Date(Date.now() + offset);
  let year = localNow.getUTCFullYear();
  let monthIndex = localNow.getUTCMonth();

  if (monthParam && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam)) {
    const [y, m] = monthParam.split("-").map(Number);
    year = y;
    monthIndex = m - 1;
  }

  const monthStart = new Date(Date.UTC(year, monthIndex, 1) - offset);
  const nextMonthStart = new Date(Date.UTC(year, monthIndex + 1, 1) - offset);
  const prevMonthStart = new Date(Date.UTC(year, monthIndex - 1, 1) - offset);
  const month = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

  return { month, monthStart, nextMonthStart, prevMonthStart };
}
