import { LiveNewsTicker } from "@/components/LiveNewsTicker";
import { AIAssistantModal, ExtractedAITransaction } from "@/components/AIAssistantModal";
import { InAppCodeUpdater } from "@/components/InAppCodeUpdater";
import { clearUserInfo } from "@/lib/_core/auth";
import { isOfflineDirty, clearOfflineDirty } from "@/lib/account-storage";
import { useLiveTheme } from "@/lib/live-theme";
import * as Auth from "@/lib/_core/auth";
import React from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as Location from "expo-location";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  useAudioRecorder,
} from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useFocusEffect, useRouter } from "expo-router";

import { ScreenContainer } from "@/components/screen-container";
import {
  getSyncWorkspace,
  pullSyncWorkspace,
  pushSyncWorkspace,
  type SyncWorkspace,
} from "@/lib/sync";
import {
  getAccountStorageItem,
  setAccountStorageItem,
} from "@/lib/account-storage";
import { useAppLanguage } from "@/lib/i18n";
import { notifyRemoteTransaction } from "@/lib/notifications";

type Account = {
  currency?: string;
  id: string;
  name: string;
  balance: number;
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  softColor: string;
};

type Transaction = {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  title: string;
  details: string;
  date: string;
  timestamp?: string;
  location?: string;
  accountId: string;
  toAccountId?: string;
  category: string;
  currency?: string;
  attachments?: Attachment[];
};

type Attachment = {
  type: "image" | "file" | "audio";
  uri: string;
  name: string;
};

type ModalKind = "income" | "expense" | "transfer" | "receipt" | null;

const STORAGE_KEY = "masrofi-dashboard-v1";
const CATEGORY_STORAGE_KEY = "masrofi-custom-categories-v1";
const CATEGORY_GROUPS_STORAGE_KEY = "masrofi-category-groups-v1";
const APP_NAME = "حساباتي";
const CREATOR_NAME = "";
const CREATOR_EMAIL = "alifat@ymail.com";
const CATEGORY_GROUPS: Record<string, string[]> = {
  الوقود: ["وقود سيارة", "وقود دراجة نارية", "وقود تدفئة"],
  التنقلات: ["تاكسي", "Service", "مواصلات عامة", "مواصلات أخرى"],
  المشتريات: ["علكة", "بسكوت", "بطاطا", "مشتريات منزلية", "مشتريات شخصية"],
  الطعام: ["مطعم", "قهوة", "مواد غذائية"],
  الفواتير: ["كهرباء", "ماء", "إنترنت", "هاتف"],
  المنزل: ["إيجار", "صيانة منزل", "أثاث"],
  الصحة: ["علاج", "دواء", "طبيب"],
  التعليم: ["مدرسة", "كتب", "دورة تدريبية"],
};
const DEFAULT_CATEGORIES = [
  "راتب",
  "دخل إضافي",
  ...Object.entries(CATEGORY_GROUPS).flatMap(([parent, children]) => [
    parent,
    ...children,
  ]),
  "تحويل",
  "أخرى",
];
function categoryKey(value: string) {
  return value
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase()
    .replace(/^ال/, "");
}
function canonicalCategory(value: string) {
  const cleaned = value.trim().replace(/\s+/g, " ");
  const match = [
    ...Object.keys(CATEGORY_GROUPS),
    ...Object.values(CATEGORY_GROUPS).flat(),
  ].find((item) => categoryKey(item) === categoryKey(cleaned));
  return match || cleaned;
}
function uniqueCategories(values: string[]) {
  const seen = new Set<string>();
  return values.filter((item) => {
    const key = categoryKey(item);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
const QUICK_DESCRIPTIONS = {
  income: [
    "راتب شهري",
    "دخل إضافي",
    "استرداد مبلغ",
    "هدية",
    "بيع",
    "تحويل وارد",
  ],
  expense: [
    "طعام ومطعم",
    "مشتريات منزل",
    "فاتورة كهرباء",
    "فاتورة ماء",
    "إيجار",
    "مواصلات",
    "وقود",
    "علاج ودواء",
    "تسوق",
    "تعليم",
    "قسط",
    "تحويل صادر",
  ],
  transfer: [
    "تحويل إلى المحفظة",
    "تحويل إلى صندوق المنزل",
    "تحويل إلى الزوجة",
    "إيداع في البنك",
  ],
} as const;
const CURRENCY_OPTIONS = ["USD", "LBP", "SAR", "EGP", "AED", "EUR"];
const DEFAULT_USD_PER_UNIT: Record<string, number> = {
  USD: 1,
  LBP: 1 / 89500,
  SAR: 1 / 3.75,
  EGP: 1 / 50,
  AED: 1 / 3.67,
  EUR: 1.08,
};
const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 2,
});

// New installations start empty; users add their own accounts and balances.
const initialAccounts: Account[] = [];

function normalizeAccounts(value: unknown): Account[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const item = (raw ?? {}) as Partial<Account>;
    const fallback = initialAccounts.find((account) => account.id === item.id);
    return {
      id: String(
        item.id ||
          fallback?.id ||
          `account-${Math.random().toString(36).slice(2, 8)}`,
      ),
      name: String(item.name || fallback?.name || "حساب جديد"),
      balance: Number(item.balance) || 0,
      icon: item.icon || fallback?.icon || "account-balance-wallet",
      color: item.color || fallback?.color || "#287B5B",
      softColor: item.softColor || fallback?.softColor || "#E1F2E8",
    };
  });
}

const initialTransactions: Transaction[] = [];

function detectAccountCurrency(acc: any, tx?: any): string {
  const raw = String(tx?.currency || acc?.currency || "").trim().toUpperCase();
  if (raw && raw !== "USD") return raw;
  const label = `${acc?.name || ""} ${String(acc?.id || "")} ${String(tx?.accountId || "")}`.toLowerCase();
  if (label.includes("lbp") || label.includes("لبنان") || label.includes("ليرة") || label.includes("ل.ل")) return "LBP";
  if (label.includes("eur") || label.includes("يورو")) return "EUR";
  if (label.includes("aed") || label.includes("درهم") || label.includes("إماراتي") || label.includes("اماراتي")) return "AED";
  if (label.includes("sar") || label.includes("ريال") || label.includes("سعودي")) return "SAR";
  if (label.includes("egp") || label.includes("مصري") || label.includes("جنيه")) return "EGP";
  return raw || "USD";
}

function getUsdUnitRate(curr: string, ratesMap: Record<string, number>): number {
  const c = String(curr || "USD").toUpperCase();
  if (c === "USD") return 1;
  const r = Number(ratesMap?.[c]);
  if (r > 1) return 1 / r;
  if (r > 0) return r;
  if (c === "LBP") return 1 / 89500;
  return 1;
}

function formatNativeMoney(value: number, itemCurrency = "USD") {
  const c = String(itemCurrency || "USD").toUpperCase();
  const num = Number(value || 0);
  if (c === "LBP") return `LBP ${Math.round(num).toLocaleString("en-US")}`;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: c,
      maximumFractionDigits: 2,
    }).format(num);
  } catch {
    return `${c} ${num.toFixed(2)}`;
  }
}

function formatMoney(value: number, currency = "USD", exchangeRate = 1) {
  const converted = currency === "USD" ? value : value / exchangeRate;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(converted);
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("ar-EG", {
    day: "numeric",
    month: "short",
  }).format(new Date(value));
}

function formatDateTime(value?: string, fallback?: string) {
  const date = new Date(value ?? fallback ?? new Date().toISOString());
  if (Number.isNaN(date.getTime())) return fallback || "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const y = date.getFullYear();
  const m = pad(date.getMonth() + 1);
  const d = pad(date.getDate());
  const hh = pad(date.getHours());
  const mm = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  return `${y}-${m}-${d}  •  ${hh}:${mm}:${ss}`;
}

function accountName(accounts: Account[], id: string) {
  return (
    accounts.find((account) => account.id === id)?.name ?? "حساب غير معروف"
  );
}

function transactionTone(type: Transaction["type"]) {
  if (type === "income")
    return {
      icon: "south-west" as const,
      color: "#287B5B",
      background: "#E4F4EA",
      prefix: "+",
    };
  if (type === "expense")
    return {
      icon: "north-east" as const,
      color: "#C95F52",
      background: "#FCE9E5",
      prefix: "-",
    };
  return {
    icon: "swap-horiz" as const,
    color: "#4D6FAE",
    background: "#E9F0FC",
    prefix: "",
  };
}

function normalizeArabicPhrase(text: string): string {
  return (text || "").trim().replace(/\s+/g, " ").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .split(" ").map((w) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w)).join(" ").toLowerCase();
}
function ActiveUserCornerBadge() {
  const [uname, setUname] = React.useState("");
  const router = useRouter();
  const [categoryMenuVisible, setCategoryMenuVisible] = useState(false);
  const [modalCustomGroups, setModalCustomGroups] = useState<Record<string, string[]>>({});
