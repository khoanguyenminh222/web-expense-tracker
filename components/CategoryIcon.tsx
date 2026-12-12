"use client";

import React from "react";
import {
  Activity,
  Apple,
  Bandage,
  Banknote,
  BarChart3,
  BedDouble,
  Beer,
  Bike,
  BookOpen,
  Briefcase,
  Building2,
  Bus,
  Camera,
  Car,
  Coffee,
  CreditCard,
  Droplets,
  Dumbbell,
  Film,
  Flower2,
  Footprints,
  Gamepad2,
  Gauge,
  Gem,
  Gift,
  Glasses,
  Globe,
  GraduationCap,
  Headphones,
  Heart,
  Home,
  IceCreamCone,
  Laptop,
  LayoutGrid,
  Leaf,
  Library,
  Map,
  Music,
  PawPrint,
  Phone,
  Pizza,
  Plane,
  Receipt,
  RotateCcw,
  Ship,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smile,
  Stethoscope,
  Tag,
  Ticket,
  TrainFront,
  TrendingUp,
  Umbrella,
  Users,
  Utensils,
  Wallet,
  Watch,
  Wifi,
  Wine,
  Wrench,
  Zap,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  // Ăn uống
  "cafe-outline": Coffee,
  "restaurant-outline": Utensils,
  "fast-food-outline": Utensils,
  "pizza-outline": Pizza,
  "beer-outline": Beer,
  "wine-outline": Wine,
  "ice-cream-outline": IceCreamCone,
  "nutrition-outline": Apple,

  // Mua sắm
  "cart-outline": ShoppingCart,
  "bag-handle-outline": ShoppingBag,
  "shirt-outline": Shirt,
  "glasses-outline": Glasses,
  "watch-outline": Watch,
  "diamond-outline": Gem,
  "gift-outline": Gift,
  "pricetag-outline": Tag,

  // Di chuyển
  "car-outline": Car,
  "bus-outline": Bus,
  "bicycle-outline": Bike,
  "airplane-outline": Plane,
  "train-outline": TrainFront,
  "boat-outline": Ship,
  "speedometer-outline": Gauge,
  "map-outline": Map,

  // Nhà & Tiện ích
  "home-outline": Home,
  "bed-outline": BedDouble,
  "receipt-outline": Receipt,
  "flash-outline": Zap,
  "water-outline": Droplets,
  "wifi-outline": Wifi,
  "call-outline": Phone,
  "build-outline": Wrench,

  // Sức khỏe
  "medkit-outline": Stethoscope,
  "fitness-outline": Activity,
  "barbell-outline": Dumbbell,
  "walk-outline": Footprints,
  "bandage-outline": Bandage,
  "heart-outline": Heart,

  // Giải trí & Học tập
  "game-controller-outline": Gamepad2,
  "film-outline": Film,
  "musical-notes-outline": Music,
  "headset-outline": Headphones,
  "camera-outline": Camera,
  "ticket-outline": Ticket,
  "school-outline": GraduationCap,
  "book-outline": BookOpen,
  "library-outline": Library,
  "laptop-outline": Laptop,

  // Tài chính & Thu nhập
  "briefcase-outline": Briefcase,
  "cash-outline": Banknote,
  "card-outline": CreditCard,
  "wallet-outline": Wallet,
  "trending-up-outline": TrendingUp,
  "stats-chart-outline": BarChart3,
  "return-down-back-outline": RotateCcw,
  "business-outline": Building2,

  // Đời sống
  "paw-outline": PawPrint,
  "people-outline": Users,
  "happy-outline": Smile,
  "flower-outline": Flower2,
  "leaf-outline": Leaf,
  "planet-outline": Globe,
  "umbrella-outline": Umbrella,
  "apps-outline": LayoutGrid,
};

type Props = {
  name?: string;
  size?: number;
  color?: string;
};

export function CategoryIcon({ name = "apps-outline", size = 18, color = "currentColor" }: Props) {
  const Icon = ICON_MAP[name] ?? LayoutGrid;
  return <Icon size={size} color={color} strokeWidth={1.9} aria-hidden="true" />;
}
