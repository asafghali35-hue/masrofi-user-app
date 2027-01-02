import { ArchiveNoteItem, BanknoteArchiveModal, FullScreenNoteViewer, UsdDenomPickerModal , BanknoteImageViewerModal } from "../../components/VaultArchiveAndViewer";
import * as ImageManipulator from "expo-image-manipulator";
import { LiveNewsTicker } from "@/components/LiveNewsTicker";
import { analyzeBanknotes } from "../../utils/ocrHelper";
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
import * as FileSystem from "expo-file-system/legacy";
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
  Image,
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
const CREATOR_NAME = "أبو محمد دهيني";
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
  React.useEffect(() => {
    let alive = true;
    AsyncStorage.getItem("masrofi_last_active_user")
      .then(async (v) => {
        const clean = String(v || "").trim().toLowerCase();
        if (!alive || !clean || clean === "default") return;
        setUname(clean);
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 25000);
          const res = await fetch(`https://masrofi-admin-new.onrender.com/api/user-status/${encodeURIComponent(clean)}`, { signal: ctrl.signal });
          clearTimeout(t);
          const st = await res.json().catch(() => null);
          if (alive && st && st.ok && (st.isExpired || st.status === "expired" || st.status === "pending")) {
            await AsyncStorage.removeItem("masrofi_last_active_user").catch(() => {});
            Alert.alert("انتهى الاشتراك", "انتهت مدة اشتراك الحساب، عليك التواصل مع الإدارة لتجديد الاشتراك.");
            router.replace("/login");
          }
        } catch {}
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  if (!uname) return null; return (<View style={{ backgroundColor: "rgba(255,255,255,0.16)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.28)" }}><Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "700" }}>@{uname}</Text></View>);
}

function DescriptionPresetsDropdown({ value, options, onSelect }: { value: string; options: string[]; onSelect: (val: string) => void }) {
  const [open, setOpen] = React.useState(false);
  const [savedPresets, setSavedPresets] = React.useState<string[]>([]);
  const [storeKey, setStoreKey] = React.useState("masrofi_presets_v3_default");

  React.useEffect(() => {
    let alive = true;
    AsyncStorage.getItem("masrofi_last_active_user").then(async (u) => {
      const cleanU = String(u || "default").trim().toLowerCase() || "default";
      const k = `masrofi_presets_v3_${cleanU}`;
      if (alive) setStoreKey(k);
      const raw = await AsyncStorage.getItem(k).catch(() => null);
      if (alive && raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) setSavedPresets(arr.map((x) => String(x || "").trim()).filter(Boolean));
      }
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    const clean = String(value || "").trim();
    if (clean.length < 2) return;
    const t = setTimeout(() => {
      setSavedPresets((prev) => {
        const base = Array.isArray(options) ? options.map((x) => String(x || "").trim()) : [];
        if (prev.includes(clean) || base.includes(clean)) return prev;
        const next = [clean, ...prev].slice(0, 100);
        AsyncStorage.setItem(storeKey, JSON.stringify(next)).catch(() => {});
        return next;
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [value, options, storeKey]);

  const mergedList = React.useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    [...savedPresets, ...(Array.isArray(options) ? options : [])].forEach((raw) => {
      const label = String(raw || "").trim();
      if (label && !seen.has(label)) { seen.add(label); out.push(label); }
    });
    return out;
  }, [savedPresets, options]);

  if (mergedList.length === 0) return null;

  return (
    <View style={{ marginTop: 6, marginBottom: 10 }}>
      <Pressable onPress={() => setOpen((v) => !v)} style={{ backgroundColor: "#F5F8F6", borderWidth: 1, borderColor: "#D4AF37", borderRadius: 12, paddingHorizontal: 14, paddingVertical: 11, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ fontSize: 13, fontWeight: "700", color: "#1A2E25" }}>{value && mergedList.includes(value.trim()) ? value.trim() : "اختر البيان من القائمة"}</Text>
        <Text style={{ fontSize: 12, fontWeight: "700", color: "#1F7A54" }}>{open ? "▲" : "▼"}</Text>
      </Pressable>
      {open && (
        <View style={{ backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#CBD8D0", borderRadius: 12, marginTop: 6, maxHeight: 240, overflow: "hidden" }}>
          <ScrollView nestedScrollEnabled showsVerticalScrollIndicator>
            {mergedList.map((label, i) => {
              const sel = String(value || "").trim() === label;
              return (
                <Pressable key={label + "_" + i} onPress={() => { setOpen(false); onSelect(label); }} style={{ paddingVertical: 11, paddingHorizontal: 14, borderBottomWidth: i < mergedList.length - 1 ? 1 : 0, borderBottomColor: "#EEF3F0", backgroundColor: sel ? "#E8F3EE" : "#FFFFFF", flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
                  <Text style={{ fontSize: 14, color: sel ? "#1F7A54" : "#1A2E25", fontWeight: sel ? "700" : "500" }}>{label}</Text>
                  {sel && <Text style={{ fontSize: 13, fontWeight: "700", color: "#1F7A54" }}>✓</Text>}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

async function splitAndCropBanknotes(srcUri: string, count: number): Promise<string[]> {
  const n = Math.max(1, count);
  try {
    const info = await ImageManipulator.manipulateAsync(srcUri, [], { compress: 0.92, format: ImageManipulator.SaveFormat.JPEG });
    const w = Number(info?.width || 0);
    const h = Number(info?.height || 0);
    if (w < 100 || h < 100) return Array(n).fill(srcUri);
    const out: string[] = [];
    if (n === 1) {
      const padX = Math.round(w * 0.06);
      const padY = Math.round(h * 0.06);
      const cropped = await ImageManipulator.manipulateAsync(
        srcUri,
        [{ crop: { originX: padX, originY: padY, width: Math.max(50, w - padX * 2), height: Math.max(50, h - padY * 2) } }],
        { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG }
      );
      let finalUri = cropped.uri;
      if (FileSystem.documentDirectory) {
        const dest = FileSystem.documentDirectory + "note_crop_" + Date.now() + "_0.jpg";
        await FileSystem.copyAsync({ from: cropped.uri, to: dest });
        finalUri = dest;
      }
      return [finalUri];
    }
    const isVertical = h >= w;
    for (let i = 0; i < n; i++) {
      const cropRect = isVertical
        ? { originX: Math.round(w * 0.04), originY: Math.round((h / n) * i), width: Math.max(50, Math.round(w * 0.92)), height: Math.max(50, Math.round(h / n)) }
        : { originX: Math.round((w / n) * i), originY: Math.round(h * 0.04), width: Math.max(50, Math.round(w / n)), height: Math.max(50, Math.round(h * 0.92)) };
      const cropped = await ImageManipulator.manipulateAsync(srcUri, [{ crop: cropRect }], { compress: 0.9, format: ImageManipulator.SaveFormat.JPEG });
      let finalUri = cropped.uri;
      if (FileSystem.documentDirectory) {
        const dest = FileSystem.documentDirectory + "note_crop_" + Date.now() + "_" + i + ".jpg";
        await FileSystem.copyAsync({ from: cropped.uri, to: dest });
        finalUri = dest;
      }
      out.push(finalUri);
    }
    return out;
  } catch {
    return Array(n).fill(srcUri);
  }
}

export default function HomeScreen() {
  const [subRemainingLabel, setSubRemainingLabel] = useState<string>("صلاحية البرنامج: نشط");
  const [subIsUrgent, setSubIsUrgent] = useState<boolean>(false);
  const [ledgerEntityFilter, setLedgerEntityFilter] = useState<string>("");
  const [vaultLedgerOpen, setVaultLedgerOpen] = useState<boolean>(false);
  useEffect(() => {
    let m = true;
    const applyExp = (expVal: any, isLife?: boolean) => {
      if (!m) return;
      if (isLife) {
        setSubRemainingLabel("⏳ صلاحية البرنامج: مدى الحياة (مفتوح)");
        setSubIsUrgent(false);
        return;
      }
      if (!expVal) {
        setSubRemainingLabel("⏳ صلاحية البرنامج: نشط ✅");
        setSubIsUrgent(false);
        return;
      }
      const d = new Date(expVal).getTime() - Date.now();
      if (d > 0) {
        const totalDays = Math.ceil(d / 86400000);
        const years = Math.floor(totalDays / 365);
        const remAfterY = totalDays % 365;
        const months = Math.floor(remAfterY / 30);
        const days = remAfterY % 30;
        const parts: string[] = [];
        if (years > 0) parts.push(years === 1 ? "سنة" : years === 2 ? "سنتان" : years + " سنوات");
        if (months > 0) parts.push(months === 1 ? "شهر" : months === 2 ? "شهران" : months + " أشهر");
        if (days > 0 || parts.length === 0) parts.push(days === 1 ? "يوم" : days === 2 ? "يومان" : days + " يوم");
        const urgent = totalDays <= 5;
        const isoEnd = !isNaN(new Date(expVal).getTime()) ? " (" + new Date(expVal).toISOString().slice(0, 10) + ")" : "";
        const durationTxt = parts.join(" و ") + isoEnd;
        const lbl = urgent
          ? `⚠️ صلاحية البرنامج: متبقي ${durationTxt} — تواصل مع الإدارة للتجديد!`
          : `⏳ صلاحية البرنامج: متبقي ${durationTxt}`;
        setSubIsUrgent(urgent);
        setSubRemainingLabel(lbl);
      } else {
        setSubIsUrgent(true);
        setSubRemainingLabel("⛔ صلاحية البرنامج: منتهية — تواصل مع الإدارة!");
      }
    };

    const checkSub = async () => {
      try {
        let offlineUser: any = null;
        try {
          const rawOff = await AsyncStorage.getItem("masrofi_offline_creds");
          if (rawOff) offlineUser = JSON.parse(rawOff)?.user || null;
        } catch {}

        const lastU = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
        const ws = await getSyncWorkspace().catch(() => null);
        const u = String(lastU || ws?.username || offlineUser?.username || "").trim().replace(/^@+/, "").toLowerCase();

        if (offlineUser?.lifetime || offlineUser?.isLifetime || offlineUser?.unlimited) {
          applyExp(null, true);
        } else if (offlineUser?.expiresAt || offlineUser?.expires_at || offlineUser?.expiryDate) {
          applyExp(offlineUser.expiresAt || offlineUser.expires_at || offlineUser.expiryDate, false);
        }

        if (!u || u === "default") return;

        const cachedExp = await AsyncStorage.getItem("masrofi_sub_exp_" + u).catch(() => null);
        if (cachedExp) applyExp(cachedExp, false);

        const hostM = "https://masrofi-admin-new.onrender.com";
        let rawResp: any = await Promise.race([
          fetch(hostM + "/api/user-status/" + encodeURIComponent(u)).then((x) => x.json()).catch(() => null),
          new Promise((res) => setTimeout(() => res(null), 10000)),
        ]);
        const checkObj = (rawResp && (rawResp.user || rawResp.data || rawResp)) || {};
        if (!checkObj.expiresAt && !checkObj.expires_at && !checkObj.expiryDate && !checkObj.endDate && !checkObj.lifetime && !checkObj.isLifetime) {
          const usersList: any = await Promise.race([
            fetch(hostM + "/api/users").then((x) => x.json()).catch(() => null),
            new Promise((res) => setTimeout(() => res(null), 8000)),
          ]);
          const arr = Array.isArray(usersList) ? usersList : (Array.isArray(usersList && usersList.users) ? usersList.users : []);
          const found = arr.find((item: any) => String((item && item.username) || "").trim().replace(/^@+/, "").toLowerCase() === u);
          if (found) rawResp = found;
        }
        const r = rawResp?.user || rawResp?.data || rawResp || null;
        if (!r || typeof r !== "object") return;

        const isLife = Boolean(r?.lifetime || r?.isLifetime || r?.is_lifetime || r?.unlimited || (ws as any)?.lifetime || (ws as any)?.isLifetime);
        const exp = r?.expiresAt || r?.expires_at || r?.expiryDate || r?.expiry_date || r?.subscriptionEnd || r?.subscription_end || r?.endDate || r?.end_date || r?.expires || r?.validUntil || r?.valid_until || (ws as any)?.expiresAt || (ws as any)?.expires_at || cachedExp || null;

        if (isLife) {
          await AsyncStorage.removeItem("masrofi_sub_exp_" + u).catch(() => {});
          applyExp(null, true);
        } else if (exp) {
          await AsyncStorage.setItem("masrofi_sub_exp_" + u, String(exp)).catch(() => {});
          applyExp(exp, false);
        }
      } catch {}
    };

    checkSub();
    const retryT = setTimeout(checkSub, 3500);
    return () => { m = false; clearTimeout(retryT); };
  }, []);

  

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const dirty = await isOfflineDirty();
        if (!dirty) return;
        const ws = await getSyncWorkspace().catch(() => null);
        if (!ws?.username) return;
        const rawData = await getAccountStorageItem(STORAGE_KEY);
        if (!rawData) return;
        const parsed = JSON.parse(rawData);
        const res = await pushSyncData(ws, parsed);
        if (res) await clearOfflineDirty();
      } catch {}
    }, 8000);
    return () => clearInterval(timer);
  }, []);

  const { accent: liveAccent } = useLiveTheme();
  const router = useRouter();
  const [accounts, setAccounts] = useState<Account[]>(initialAccounts);
  const [transactions, setTransactions] =
    useState<Transaction[]>(initialTransactions);
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedTransaction, setSelectedTransaction] =
    useState<Transaction | null>(null);
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [category, setCategory] = useState("أخرى");
  const [p2pModalOpen, setP2pModalOpen] = useState(false);
  const [p2pReceiptsModalOpen, setP2pReceiptsModalOpen] = useState(false);
  const [previewPhotoUri, setPreviewPhotoUri] = useState<string | null>(null);
  const [previewImageUri, setPreviewImageUri] = useState<string | null>(null);
  const [previewPhotoMeta, setPreviewPhotoMeta] = useState<{ title?: string; serial?: string; status?: string; date?: string } | null>(null);
  const [showBanknoteArchive, setShowBanknoteArchive] = useState(false);
  const [p2pReceiptLogs, setP2pReceiptLogs] = useState<Array<{ id: string; toName: string; amount: string | number; currency: string; confirmedAt: string }>>([]);

  useEffect(() => {
    getAccountStorageItem("masrofi_p2p_receipts_v1")
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setP2pReceiptLogs(parsed);
        }
      })
      .catch(() => {});
  }, []);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  const handleConfirmAITransaction = (tx: ExtractedAITransaction, accId: string) => {
    const amt = Number(tx.amount) || 0;
    if (amt <= 0) return;
    const now = new Date();
    const newTx: Transaction = {
      id: `ai_${Date.now()}`,
      type: tx.type === "income" ? "income" : "expense",
      amount: amt,
      title: tx.title || "سند ذكي",
      details: "تم التسجيل عبر المستشار المالي الذكي",
      date: now.toISOString().slice(0, 10),
      timestamp: now.toISOString(),
      accountId: accId,
      category: "أخرى",
      currency: tx.currency || "USD",
    };
    setTransactions((prev) => [newTx, ...prev]);
    setAccounts((prev) =>
      prev.map((a) =>
        a.id === accId
          ? { ...a, balance: a.balance + (newTx.type === "income" ? amt : -amt) }
          : a
      )
    );
  };
  const [p2pAccountId, setP2pAccountId] = useState("");
  const [p2pToUser, setP2pToUser] = useState("");
  const [p2pVerifiedName, setP2pVerifiedName] = useState("");
  const [p2pAmount, setP2pAmount] = useState("");
  const [p2pNote, setP2pNote] = useState("");
  const [p2pBusy, setP2pBusy] = useState(false);
  const getP2pVaultNotes = (curCode: string, accId?: string) => {
    const out: any[] = [];
    const seen = new Set<string>();
    for (const tx of transactions || []) {
      if (tx?.type === "expense") continue;
      if (accId && tx?.accountId && tx.accountId !== accId) continue;
      for (const att of tx?.attachments || []) {
        const nm = String(att?.name || "");
        if (!nm.startsWith("VAULT|MAIN|")) continue;
        const p = nm.split("|");
        const c = String(p[2] || "USD").toUpperCase();
        if (c !== curCode) continue;
        const denom = Number(p[3] || 0);
        const serial = String(p[4] || "");
        const key = c + "|" + denom + "|" + serial + "|" + String(att?.uri || "");
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ id: key, currency: c, denom, serial, uri: String(att?.uri || ""), status: "ACTIVE", accountId: tx?.accountId });
      }
    }
    return out;
  };
  const [p2pVaultPickerOpen, setP2pVaultPickerOpen] = useState(false);
  const [p2pSelectedNotes, setP2pSelectedNotes] = useState<any[]>([]);
  const [incomingTransfers, setIncomingTransfers] = useState<any[]>([]);
  const [receiveTargetAccountId, setReceiveTargetAccountId] = useState("");
  const [categoryGroups, setCategoryGroups] =
    useState<Record<string, string[]>>(CATEGORY_GROUPS);
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [customCategoryGroups, setCustomCategoryGroups] = useState<Record<string, string[]>>({});
  const [accountId, setAccountId] = useState("card");
  const [toAccountId, setToAccountId] = useState("wallet");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [changeReturnAmount, setChangeReturnAmount] = useState("");
  const [partyName, setPartyName] = useState("");
  const [savedParties, setSavedParties] = useState<string[]>([]);
  useEffect(() => {
    getAccountStorageItem("masrofi_saved_parties_v1").then((raw) => {
      if (raw) { try { const arr = JSON.parse(raw); if (Array.isArray(arr)) setSavedParties(arr); } catch {} }
    }).catch(() => undefined);
  }, []);
  const [changeReturnCurrency, setChangeReturnCurrency] = useState("LBP");
  const [currency, setCurrency] = useState("USD");
  const [exchangeRate, setExchangeRate] = useState(1);
  const [exchangeRates, setExchangeRates] =
    useState<Record<string, number>>(DEFAULT_USD_PER_UNIT);
  const [balanceScope, setBalanceScope] = useState("all");
  const [syncWorkspace, setSyncWorkspace] = useState<SyncWorkspace | null>(
    null,
  );
  const [syncReady, setSyncReady] = useState(false);
  const syncBusy = useRef(false);
  const lastSyncedPayload = useRef("");
  const knownTransactionIds = useRef(new Set<string>());
  const initialSyncLoaded = useRef(false);

  useFocusEffect(
    React.useCallback(() => {
      getAccountStorageItem(STORAGE_KEY).then((saved) => {
        try {
          if (saved) {
            const parsed = JSON.parse(saved) as {
              accounts?: Account[];
              transactions?: Transaction[];
            };
            if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) setAccounts(parsed.accounts);
            if (Array.isArray(parsed.transactions)) setTransactions(parsed.transactions);
          }
        } catch {}
        initialHydrated.current = true;
        if (!autoSyncedOnce.current) {
          autoSyncedOnce.current = true;
          setTimeout(() => {
            getAccountStorageItem(STORAGE_KEY).then((fresh) => {
              try {
                if (!fresh) return;
                const pFresh = JSON.parse(fresh);
                if (Array.isArray(pFresh?.accounts) && pFresh.accounts.length > 0) setAccounts(pFresh.accounts);
                if (Array.isArray(pFresh?.transactions)) setTransactions(pFresh.transactions);
              } catch {}
            }).catch(() => undefined);
          }, 400);
        }
      });
    }, [])
  );

  useEffect(() => {
    if (!initialHydrated.current) return;
    if (accounts.length === 0 && transactions.length === 0) return;
    setAccountStorageItem(
      STORAGE_KEY,
      JSON.stringify({ accounts, transactions }),
    ).catch(() => undefined);
  }, [accounts, transactions]);

  useEffect(() => {
    AsyncStorage.getItem(CATEGORY_GROUPS_STORAGE_KEY).then((saved) => {
      if (!saved) return;
      try {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === "object")
          setCategoryGroups({ ...CATEGORY_GROUPS, ...parsed });
      } catch {
        /* Keep the built-in groups. */
      }
    });
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(CATEGORY_STORAGE_KEY).then((saved) => {
      if (!saved) return;
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed))
          setCustomCategories(
            uniqueCategories(
              parsed
                .filter(
                  (item): item is string =>
                    typeof item === "string" && item.trim().length > 0,
                )
                .map(canonicalCategory),
            ),
          );
      } catch {
        // Keep built-in categories when saved suggestions are malformed.
      }
    });
  }, []);

  

  const [manualSyncing, setManualSyncing] = useState(false);
  const [selectedAccountDetail, setSelectedAccountDetail] = useState<Account | null>(null);
  const [quickVaultModal, setQuickVaultModal] = useState(false);
  const [quickVaultName, setQuickVaultName] = useState("");
  const [quickVaultCurr, setQuickVaultCurr] = useState("USD");
  const [summaryListType, setSummaryListType] = useState<"income" | "expense" | null>(null);
  const initialHydrated = useRef(false);
  const autoSyncedOnce = useRef(false);

  const hydrateLocalWorkspace = useCallback(async () => {
    try {
      const raw = await getAccountStorageItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed?.accounts) && parsed.accounts.length > 0) {
        setAccounts(parsed.accounts);
      }
      if (Array.isArray(parsed?.transactions)) {
        setTransactions(parsed.transactions);
      }
    } catch {}
  }, []);

  useEffect(() => {
    void hydrateLocalWorkspace();
  }, [hydrateLocalWorkspace]);

  useFocusEffect(
    useCallback(() => {
      void hydrateLocalWorkspace();
    }, [hydrateLocalWorkspace])
  );

  const handleLogout = useCallback(() => {
    Alert.alert("تسجيل الخروج", "هل تريد تسجيل الخروج من الحساب؟", [
      { text: "إلغاء", style: "cancel" },
      {
        text: "خروج",
        style: "destructive",
        onPress: async () => {
          try {
            await AsyncStorage.removeItem("masrofi_last_active_user");
            await AsyncStorage.removeItem("masrofi_offline_creds");
            await clearUserInfo();
          } catch {}
          router.replace("/login");
        },
      },
    ]);
  }, [router]);

  const handleManualSync = useCallback(async () => {
    if (manualSyncing) return;
    setManualSyncing(true);
    try {
      if (accounts.length > 0 || transactions.length > 0) {
        await setAccountStorageItem(STORAGE_KEY, JSON.stringify({ accounts, transactions }));
      }
      const raw = await getAccountStorageItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.accounts) && parsed.accounts.length > 0) {
          setAccounts(parsed.accounts);
        }
        if (Array.isArray(parsed?.transactions)) {
          setTransactions(parsed.transactions);
        }
      }
      Alert.alert("تمت المزامنة", "تمت مزامنة وتحديث جميع الصناديق والحركات مع السيرفر بنجاح.");
    } catch {
      await hydrateLocalWorkspace();
      Alert.alert("وضع الأوفلاين", "تم تحديث البيانات من ذاكرة الهاتف.");
    } finally {
      setManualSyncing(false);
    }
  }, [manualSyncing, accounts, transactions, hydrateLocalWorkspace]);

  const applyPulledPayload = useCallback(
    async (
      payload: { accounts: unknown[]; transactions: unknown[] },
      notify: boolean,
    ) => {
      const remoteTransactions = payload.transactions as Transaction[];
      if (notify) {
        const fresh = remoteTransactions.filter(
          (transaction) => !knownTransactionIds.current.has(transaction.id),
        );
        for (const transaction of fresh) {
          await notifyRemoteTransaction(
            transaction,
            accountName(payload.accounts as Account[], transaction.accountId),
            transaction.toAccountId
              ? accountName(
                  payload.accounts as Account[],
                  transaction.toAccountId,
                )
              : undefined,
          ).catch(() => undefined);
        }
      }
      for (const transaction of remoteTransactions)
        knownTransactionIds.current.add(transaction.id);
      if (payload.accounts.length)
        setAccounts(normalizeAccounts(payload.accounts));
      if (payload.transactions.length) setTransactions(remoteTransactions);
    },
    [],
  );

  useEffect(() => {
    getSyncWorkspace().then(async (workspace) => {
      if (!workspace) {
        setSyncReady(true);
        return;
      }
      setSyncWorkspace(workspace);
      try {
        const result = await pullSyncWorkspace(workspace);
        const payload = {
          accounts: result.payload.accounts ?? [],
          transactions: result.payload.transactions ?? [],
        };
        lastSyncedPayload.current = JSON.stringify(payload);
        await applyPulledPayload(payload, false);
        setSyncWorkspace(result.workspace);
      } catch {
        // Keep the local copy available when the network is offline.
      } finally {
        setSyncReady(true);
      }
    });
  }, [applyPulledPayload]);

  useEffect(() => {
    if (!syncWorkspace || !syncReady || syncBusy.current) return;
    if (accounts.length === 0 && transactions.length === 0) return;
    const payload = { accounts, transactions };
    const signature = JSON.stringify(payload);
    if (signature === lastSyncedPayload.current) return;
    syncBusy.current = true;
    pushSyncWorkspace(syncWorkspace, payload)
      .then((result) => {
        lastSyncedPayload.current = JSON.stringify(result.payload);
        setSyncWorkspace(result.workspace);
      })
      .catch(async () => {
        try {
          const result = await pullSyncWorkspace(syncWorkspace);
          const nextPayload = {
            accounts: result.payload.accounts ?? [],
            transactions: result.payload.transactions ?? [],
          };
          lastSyncedPayload.current = JSON.stringify(nextPayload);
          await applyPulledPayload(nextPayload, initialSyncLoaded.current);
          setSyncWorkspace(result.workspace);
        } catch {
          // Retry on the next local change or app focus.
        }
      })
      .finally(() => {
        syncBusy.current = false;
      });
  }, [accounts, transactions, syncReady, syncWorkspace, applyPulledPayload]);

  useFocusEffect(
    useCallback(() => {
      getAccountStorageItem("masrofi-settings-v1").then((saved) => {
        if (!saved) return;
        try {
          const settings = JSON.parse(saved);
          const legacyRates = {
            ...DEFAULT_USD_PER_UNIT,
            ...(settings.rates ?? {}),
          };
          const rawLbp = Number(legacyRates.LBP || 0);
        const lbpUsdPerUnit = rawLbp > 1 ? 1 / rawLbp : (rawLbp > 0 ? rawLbp : 1 / 89500);
        const nextRates: Record<string, number> = {
          ...DEFAULT_USD_PER_UNIT,
          USD: 1,
          LBP: lbpUsdPerUnit,
        };
        for (const item of CURRENCY_OPTIONS) {
          if (item === "USD" || item === "LBP") continue;
          const v = Number(legacyRates[item] || 0);
          if (v > 0) {
            nextRates[item] = settings.rateBasis === "usd-per-unit" ? v : (v > 1 ? 1 / v : v);
          }
        }
        const nextCurrency = settings.currency ?? "USD";
        setCurrency(nextCurrency);
        setExchangeRates(nextRates);
        setExchangeRate(Number(nextRates[nextCurrency]) || 1);
        } catch {
          /* defaults */
        }
      });
    }, []),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getSyncWorkspace().then(async (workspace) => {
        if (!active || !workspace || syncBusy.current) return;
        try {
          const result = await pullSyncWorkspace(workspace);
          if (!active) return;
          const payload = {
            accounts: result.payload.accounts ?? [],
            transactions: result.payload.transactions ?? [],
          };
          lastSyncedPayload.current = JSON.stringify(payload);
          // Do not erase the local account selectors when an older/empty sync
          // snapshot is returned while the workspace is being initialized.
          await applyPulledPayload(payload, initialSyncLoaded.current);
          setSyncWorkspace(result.workspace);
          initialSyncLoaded.current = true;
        } catch {
          // Keep local data when offline.
        }
      });
      return () => {
        active = false;
      };
    }, [applyPulledPayload]),
  );

  useEffect(() => {
    if (!syncWorkspace || !syncReady) return;
    const poll = async () => {
      if (syncBusy.current) return;
      try {
        const result = await pullSyncWorkspace(syncWorkspace);
        const payload = {
          accounts: result.payload.accounts ?? [],
          transactions: result.payload.transactions ?? [],
        };
        lastSyncedPayload.current = JSON.stringify(payload);
        await applyPulledPayload(payload, initialSyncLoaded.current);
        setSyncWorkspace(result.workspace);
        initialSyncLoaded.current = true;
      } catch {
        // Keep the current data while offline.
      }
    };
    const timer = setInterval(poll, 20000);
    return () => clearInterval(timer);
  }, [syncWorkspace, syncReady, applyPulledPayload]);

  const selectableAccounts = accounts.length ? accounts : initialAccounts;
  const visibleAccounts = useMemo(
    () =>
      balanceScope === "all"
        ? selectableAccounts
        : selectableAccounts.filter((account) => String(account.id) === String(balanceScope)),
    [selectableAccounts, balanceScope],
  );
  const totalBalance = useMemo(
    () =>
      visibleAccounts.reduce((sum, account) => {
        const c = detectAccountCurrency(account).toUpperCase();
        const usdPerUnit = exchangeRates[c] ?? DEFAULT_USD_PER_UNIT[c] ?? 1;
        return sum + Number(account.balance || 0) * usdPerUnit;
      }, 0),
    [visibleAccounts, exchangeRates],
  );
  const previousMonthBalance = useMemo(() => {
    const now = new Date();
    const curPrefix = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
    let currentMonthNetUsd = 0;
    for (const item of transactions || []) {
      if (!item || (item.type !== "income" && item.type !== "expense")) continue;
      if (balanceScope !== "all" && String(item.accountId) !== String(balanceScope)) continue;
      const dt = String(item.date || "").slice(0, 7);
      if (dt !== curPrefix) continue;
      const acc = selectableAccounts.find((a) => String(a.id) === String(item.accountId));
      const c = (acc ? detectAccountCurrency(acc) : String(item.currency || "USD")).toUpperCase();
      const usdPerUnit = exchangeRates[c] ?? DEFAULT_USD_PER_UNIT[c] ?? 1;
      const valUsd = Number(item.amount || 0) * usdPerUnit;
      currentMonthNetUsd += item.type === "income" ? valUsd : -valUsd;
    }
    return totalBalance - currentMonthNetUsd;
  }, [totalBalance, transactions, balanceScope, selectableAccounts, exchangeRates]);

  const incomeTotal = useMemo(
    () =>
      transactions.filter((item) => item.type === "income" && (balanceScope === "all" || String(item.accountId) === String(balanceScope)))
        .reduce((sum, item) => {
          const acc = selectableAccounts.find((a) => a.id === item.accountId);
          const c = detectAccountCurrency(acc).toUpperCase();
          const usdPerUnit = exchangeRates[c] ?? DEFAULT_USD_PER_UNIT[c] ?? 1;
          return sum + Number(item.amount || 0) * usdPerUnit;
        }, 0),
    [transactions, selectableAccounts, exchangeRates],
  );
  const expenseTotal = useMemo(
    () =>
      transactions.filter((item) => item.type === "expense" && (balanceScope === "all" || String(item.accountId) === String(balanceScope)))
        .reduce((sum, item) => {
          const acc = selectableAccounts.find((a) => a.id === item.accountId);
          const c = detectAccountCurrency(acc).toUpperCase();
          const usdPerUnit = exchangeRates[c] ?? DEFAULT_USD_PER_UNIT[c] ?? 1;
          return sum + Number(item.amount || 0) * usdPerUnit;
        }, 0),
    [transactions, selectableAccounts, exchangeRates],
  );
  const remaining = incomeTotal - expenseTotal;
  const currentMonth = new Intl.DateTimeFormat("ar-EG", {
    month: "long",
    year: "numeric",
  }).format(new Date());
  const displayMoney = (value: number) =>
    formatMoney(value, currency, exchangeRates[currency] ?? exchangeRate);

  async function changeDashboardCurrency(nextCurrency: string) {
    const nextRate =
      exchangeRates[nextCurrency] ?? DEFAULT_USD_PER_UNIT[nextCurrency] ?? 1;
    setCurrency(nextCurrency);
    setExchangeRate(nextRate);
    await setAccountStorageItem(
      "masrofi-settings-v1",
      JSON.stringify({
        currency: nextCurrency,
        exchangeRate: nextRate,
        rates: exchangeRates,
        rateBasis: "usd-per-unit",
      }),
    );
  }

  function openTransaction(kind: Exclude<ModalKind, "receipt" | null>) {
    setEditingId(null);
    setAttachments([]);
    const pCleanSave = partyName.trim();
    if (pCleanSave && (modal === "expense" || modal === "income")) {
      setSavedParties((prev) => {
        const nextList = Array.from(new Set([pCleanSave, ...prev])).slice(0, 40);
        setAccountStorageItem("masrofi_saved_parties_v1", JSON.stringify(nextList)).catch(() => undefined);
        return nextList;
      });
    }
    setPartyName("");
    setChangeReturnAmount("");
    setAmount("");
    setTitle("");
    setDetails("");
    setCategory("");
    setAccountId("");
    setToAccountId("");
    setModal(kind);
  }

  async function saveTransaction() {
    const chosenAcc = accounts.find((a) => String(a.id) === String(accountId));
    if (!chosenAcc) {
      Alert.alert("تنبيه", "يرجى اختيار الصندوق أو الحساب أولاً.");
      return;
    }
    const targetAcc = accounts.find((a) => String(a.id) === String(accountId));
    const numVal = Number(amount);
    if ((modal === "expense" || modal === "transfer") && !editingId && targetAcc && (targetAcc.balance ?? 0) < numVal) {
      Alert.alert("رصيد غير كافٍ", `الرصيد المتوفر في الصندوق غير كافٍ (${targetAcc.balance ?? 0}). لا يمكن سحب أو تحويل مبلغ غير موجود.`);
      return;
    }
    const enteredAmount = Number(amount.replace(/[^0-9.]/g, ""));
    if (!enteredAmount || enteredAmount <= 0) {
      Alert.alert("المبلغ مطلوب", "أدخل مبلغًا صحيحًا للمتابعة.");
      return;
    }
    if (!category.trim()) {
      Alert.alert(
        "التصنيف مطلوب",
        "اختر تصنيفًا من القائمة أو اكتب تصنيفًا قبل حفظ العملية.",
      );
      return;
    }
    if (!accountId) {
      Alert.alert("الحساب مطلوب", "اختر الحساب أو الصندوق المرتبط بالعملية.");
      return;
    }
    if (modal === "transfer" && !toAccountId) {
      Alert.alert(
        "الحساب المحوّل إليه مطلوب",
        "اختر الحساب الذي ستصل إليه الحوالة.",
      );
      return;
    }
    const displayRate = exchangeRates[currency] ?? exchangeRate;
    const numericAmount = enteredAmount;
    if (modal === "transfer") {
      const sourceAcc = accounts.find((a) => String(a.id) === String(accountId));
      const available = Number(sourceAcc?.balance ?? 0);
      if (numericAmount > available) {
        Alert.alert("الرصيد غير كافٍ", `لا يمكن تحويل مبلغ أكبر من الرصيد المتوفر في الحساب (${formatMoney(available, currency, displayRate)}).`);
        return;
      }
    }
    if (modal === "transfer" && accountId === toAccountId) {
      Alert.alert("اختيار غير صحيح", "اختر حسابًا مختلفًا للتحويل.");
      return;
    }
    const existing = editingId
      ? transactions.find((item) => String(item.id) === String(editingId))
      : undefined;
    const now = new Date();
    const timestamp = existing?.timestamp ?? now.toISOString();
    const today = existing?.date ?? timestamp.slice(0, 10);
    let location = existing?.location;
    // حفظ فوري بدون انتظار GPS
    const next: Transaction = {
      id: editingId ?? `t-${Date.now()}`,
      type: modal as "income" | "expense" | "transfer",
      amount: numericAmount,
      title: (() => {
        const baseT = title || (modal === "income" ? "مقبوضات جديدة" : modal === "expense" ? "مدفوعات جديدة" : "تحويل داخلي");
        const pClean = partyName.trim();
        if (!pClean || (modal !== "expense" && modal !== "income")) return baseT;
        const tag = (modal === "expense" ? "المستلم: " : "جهة الدفع: ") + pClean;
        return baseT.includes(tag) ? baseT : baseT + " (" + tag + ")";
      })(),
      _oldTitle: title ||
        (modal === "income"
          ? "مقبوضات جديدة"
          : modal === "expense"
            ? "مدفوعات جديدة"
            : "تحويل داخلي"),
      details: details || "بدون تفاصيل إضافية",
      date: today,
      timestamp,
      location,
      accountId,
      toAccountId: modal === "transfer" ? toAccountId : undefined,
      category: canonicalCategory(category),
      currency,
      attachments,
    };
    const savedCategory = canonicalCategory(category);
    if (savedCategory) {
      setCustomCategories((current) => {
        const nextCategories = uniqueCategories([
          savedCategory,
          ...current,
        ]).slice(0, 40);
        setAccountStorageItem(
          CATEGORY_STORAGE_KEY,
          JSON.stringify(nextCategories),
        ).catch(() => undefined);
        return nextCategories;
      });
    }
    knownTransactionIds.current.add(next.id);
    setTransactions((current) =>
      editingId
        ? current.map((item) => (String(item.id) === String(editingId) ? next : item))
        : [next, ...current],
    );
    const retVal = Number(String(changeReturnAmount || "").replace(/[^0-9.]/g, ""));
    let retTx: Transaction | undefined;
    if (!editingId && retVal > 0 && (next.type === "expense" || next.type === "income")) {
        const rCur = String(changeReturnCurrency || "LBP").toUpperCase();
        const srcAccObj = (accounts || []).find((a) => String(a.id) === String(accountId)) || (accounts || [])[0];
        const rAcc = (accounts || []).find((a) => detectAccountCurrency(a).toUpperCase() === rCur) || srcAccObj;
        const allAtts = Array.isArray(next.attachments) ? next.attachments : [];
        const mainAtts = allAtts.filter((att) => !String(att?.name || "").startsWith("VAULT|RET|"));
        const retAtts = allAtts.filter((att) => String(att?.name || "").startsWith("VAULT|RET|"));
        next.attachments = mainAtts;
        setTransactions((current) =>
          current.map((item) => (String(item.id) === String(next.id) ? { ...item, attachments: mainAtts } : item))
        );
        retTx = {
          ...next,
          id: "tx_ret_" + Date.now(),
          type: next.type === "expense" ? "income" : "expense",
          amount: retVal,
          currency: rCur,
          accountId: String(rAcc.id),
          attachments: retAtts,
          title: (next.type === "expense" ? "باقي مرتجع - " : "باقي مرتجع للزبون - ") + next.title,
        };
        knownTransactionIds.current.add(retTx.id);
        setTransactions((current) => [retTx!, ...current]);
      }
    setAccounts((current) => {
      const updated = applyTransactionDelta(applyTransactionDelta(current, existing, -1), next, 1);
      return retTx ? applyTransactionDelta(updated, retTx, 1) : updated;
    });
    setChangeReturnAmount("");
    setPartyName("");
    setEditingId(null);
    setSelectedTransaction(next);
    setModal("receipt");
  }

  function applyTransactionDelta(
    current: Account[],
    transaction: Transaction | undefined,
    sign: 1 | -1,
  ) {
    if (!transaction) return current;
    return current.map((account) => {
      let delta = 0;
      if (transaction.type === "income" && String(account.id) === String(transaction.accountId))
        delta = transaction.amount;
      if (
        transaction.type === "expense" &&
        String(account.id) === String(transaction.accountId)
      )
        delta = -transaction.amount;
      if (
        transaction.type === "transfer" &&
        String(account.id) === String(transaction.accountId)
      )
        delta = -transaction.amount;
      if (transaction.type === "transfer" && String(account.id) === String(transaction.toAccountId)) {
      const fromAcc = current.find((a) => String(a.id) === String(transaction.accountId));
      const fromCurr = detectAccountCurrency(fromAcc, transaction);
      const toCurr = detectAccountCurrency(account);
      const fromUsdRate = getUsdUnitRate(fromCurr, exchangeRates);
      const toUsdRate = getUsdUnitRate(toCurr, exchangeRates);
      const converted = fromCurr === toCurr ? transaction.amount : (transaction.amount * fromUsdRate) / toUsdRate;
      delta = toCurr === "LBP" ? Math.round(converted) : Number(converted.toFixed(2));
    }
      return delta
        ? { ...account, balance: account.balance + delta * sign }
        : account;
    });
  }

  function openReceipt(transaction: Transaction) {
    setSelectedTransaction(transaction);
    setModal("receipt");
  }

  function isLockedTransferTransaction(tx: Transaction | null | undefined) {
  if (!tx) return false;
  const det = String(tx.details || "").trim();
  const id = String(tx.id || "").trim();
  return id.startsWith("p2p-") || id.startsWith("srv-") || det.includes("حوالة واردة من @") || det.includes("حوالة صادرة إلى @") || det.includes("معرّف الحوالة:");
}

function editSelectedTransaction() {
  if (!selectedTransaction) return;
  if (isLockedTransferTransaction(selectedTransaction)) {
    return Alert.alert("معاملة مقفلة", "لا يمكن تعديل الحوالات المالية بعد تأكيدها.");
  }
    setEditingId(selectedTransaction.id);
    setAttachments(selectedTransaction.attachments ?? []);
    setAmount(
      String(
        selectedTransaction.amount / (exchangeRates[currency] ?? exchangeRate),
      ),
    );
    setTitle(selectedTransaction.title);
    setDetails(selectedTransaction.details);
    setCategory(selectedTransaction.category);
    setAccountId(selectedTransaction.accountId);
    setToAccountId(selectedTransaction.toAccountId ?? "wallet");
    setModal(selectedTransaction.type);
  }

  function deleteSelectedTransaction() {
  if (!selectedTransaction) return;
  if (isLockedTransferTransaction(selectedTransaction)) {
    return Alert.alert("معاملة مقفلة", "لا يمكن حذف الحوالات المالية بعد تأكيدها.");
  }
    const remove = () => {
      setAccounts((current) =>
        applyTransactionDelta(current, selectedTransaction, -1),
      );
      setTransactions((current) =>
        current.filter((item) => item.id !== selectedTransaction.id),
      );
      setSelectedTransaction(null);
      setModal(null);
    };
    if (Platform.OS === "web") remove();
    else
      Alert.alert("حذف الحركة", "هل تريد حذف هذه الحركة نهائيًا؟", [
        { text: "إلغاء", style: "cancel" },
        { text: "حذف", style: "destructive", onPress: remove },
      ]);
  }

  function receiptText(transaction: Transaction) {
    const direction =
      transaction.type === "income"
        ? "مقبوضات"
        : transaction.type === "expense"
          ? "مدفوعات"
          : "تحويل";
    const destination = transaction.toAccountId
      ? ` إلى ${accountName(selectableAccounts, transaction.toAccountId)}`
      : "";
    return `${APP_NAME}\nإيصال ${direction}\n${transaction.title}\nالمبلغ: ${formatNativeMoney(transaction.amount, detectAccountCurrency(accounts.find((a) => String(a.id) === String(transaction.accountId)), transaction))}\nالحساب: ${accountName(selectableAccounts, transaction.accountId)}${destination}\nالتصنيف: ${transaction.category}\nالتاريخ: ${formatDateTime(transaction.timestamp, transaction.date)}\n${transaction.details}\n\nمن إنشاء ${CREATOR_NAME}\n${CREATOR_EMAIL}`;
  }

  async function shareReceipt(asPdf: boolean) {
    if (!selectedTransaction) return;
    const text = receiptText(selectedTransaction);
    try {
      if (asPdf && Platform.OS !== "web") {
        const html = `<html dir="rtl"><body style="font-family: Arial; padding: 32px; color: #14221f"><h1>${APP_NAME}</h1><p>من إنشاء ${CREATOR_NAME} · ${CREATOR_EMAIL}</p><h2>إيصال ${selectedTransaction.type === "income" ? "مقبوضات" : selectedTransaction.type === "expense" ? "مدفوعات" : "تحويل"}</h2><hr/><p><b>${selectedTransaction.title}</b></p><p>المبلغ: <strong>${(() => {
    const rAcc = (accounts || []).find((a) => a.id === selectedTransaction.accountId);
    const rCurr = detectAccountCurrency(rAcc).toUpperCase();
    return formatMoney(selectedTransaction.amount, rCurr as any, 1);
  })()}</strong></p><p>الحساب: ${accountName(accounts, selectedTransaction.accountId)}</p><p>التصنيف: ${selectedTransaction.category}</p><p>التاريخ: ${formatDate(selectedTransaction.date)}</p><p>${selectedTransaction.details}</p></body></html>`;
        const file = await Print.printToFileAsync({ html });
        if (await Sharing.isAvailableAsync())
          await Sharing.shareAsync(file.uri, {
            dialogTitle: `مشاركة إيصال ${APP_NAME}`,
          });
        return;
      }
      await Share.share({ title: `إيصال ${APP_NAME}`, message: text });
    } catch {
      Alert.alert("تعذر المشاركة", "حاول مرة أخرى من جهازك.");
    }
  }

  async function callP2PServer(procedure: string, payload: Record<string, any>) {
  const ws = await getSyncWorkspace();
  const defUrl = "https://masrofi-admin-new.onrender.com";
  const rawBase = ws?.apiBaseUrl && !ws.apiBaseUrl.includes("localhost") && !ws.apiBaseUrl.includes("127.0.0.1") ? ws.apiBaseUrl : defUrl;
  const base = rawBase.replace(/\/+$/, "");
  let lastErr: any;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`${base}/api/trpc/${procedure}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ json: payload }),
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = JSON.parse(text);
      return { result: data?.result?.data?.json ?? data?.result?.data ?? data, ws };
    } catch (e) {
      lastErr = e;
      if (attempt < 3) await new Promise((r) => setTimeout(r, 4000));
    }
  }
  throw lastErr;
}

  async function lookupRecipient() {
    const q = p2pToUser.trim();
    if (!q) return Alert.alert("تنبيه", "أدخل اسم المستخدم المستلم أولاً");
    try {
      setP2pBusy(true);
      const { result } = await callP2PServer("transfer.lookupUser", { username: q });
      if (result?.ok && result?.user) {
        setP2pVerifiedName(result.user.fullName || result.user.username);
      } else {
        setP2pVerifiedName("");
        Alert.alert("غير موجود", result?.error || "المستخدم غير موجود");
      }
    } catch (e: any) {
    Alert.alert("خطأ اتصال", "تعذر التحقق من المستلم\n" + (e?.message || String(e)));
  } finally {
      setP2pBusy(false);
    }
  }

  async function submitP2PTransfer() {
    const num = Number(p2pAmount);
    const toQ = p2pToUser.trim();
    const srcAcc = accounts.find((a) => a.id === p2pAccountId) || accounts[0];
    if (!srcAcc || !toQ || !(num > 0)) return Alert.alert("تنبيه", "يرجى إكمال جميع الحقول بشكل صحيح");
    if (!srcAcc || (srcAcc.balance ?? 0) < num) return Alert.alert("رصيد غير كافٍ", `لا يمكن تحويل مبلغ غير موجود. رصيد ${srcAcc?.name || "الصندوق"} هو ${srcAcc?.balance ?? 0}`);
    try {
      setP2pBusy(true);
      const ws = await getSyncWorkspace();
      const authUser = await Auth.getUserInfo();
      const senderUsername = (ws?.username || (authUser as any)?.username || (authUser as any)?.name || "").trim();
      if (!senderUsername) return Alert.alert("تنبيه", "يرجى تسجيل الدخول بحسابك أولاً");
      const currency = detectAccountCurrency(srcAcc);
      const preparedAtts: any[] = [];
      for (const n of p2pSelectedNotes) {
        let b64 = "";
        try { if (n?.uri) b64 = await FileSystem.readAsStringAsync(String(n.uri), { encoding: FileSystem.EncodingType.Base64 }); } catch {}
        preparedAtts.push({ type: "image", denom: Number(n?.denom || 0), currency, serial: String(n?.serial || ""), name: "VAULT|MAIN|" + currency + "|" + Number(n?.denom || 0) + "|" + String(n?.serial || ""), base64: b64 });
      }
      const { result } = await callP2PServer("transfer.send", {
        fromUsername: senderUsername, toUsername: toQ, amount: num, currency, note: p2pNote.trim(), attachments: preparedAtts,
      });
      if (!result?.ok || !result?.transfer) return Alert.alert("تعذر الإرسال", result?.error || "حدث خطأ");
      const tx = result.transfer;
      setAccounts((prev) => prev.map((a) => (a.id === srcAcc.id ? { ...a, balance: Number((a.balance - num).toFixed(2)) } : a)));
      setTransactions((prev) => [{
        id: tx.id, type: "expense", title: `حوالة صادرة إلى ${tx.toFullName || tx.toUsername}`,
        amount: num, accountId: srcAcc.id, category: "تحويل لمستخدم",
        details: `رقم الحوالة: ${tx.id} — بانتظار تأكيد المستلم`, date: new Date().toISOString(),
      } as any, ...prev]);
      setP2pModalOpen(false);
      Alert.alert("تم إرسال الحوالة ", `أُرسلت ${num} ${currency} إلى ${tx.toFullName || tx.toUsername}`);
    } catch (e: any) {
    Alert.alert("خطأ", "تعذر إرسال الحوالة\n" + (e?.message || String(e)));
  } finally {
      setP2pBusy(false);
    }
  }

  async function finalizeIncomingTransfer(tx: any, autoCreateBox: boolean) {
    const txCurrUpper = String(tx.currency || "USD").toUpperCase();
    let targetAcc = accounts.find((a) => a.id === receiveTargetAccountId && detectAccountCurrency(a).toUpperCase() === txCurrUpper)
      || accounts.find((a) => detectAccountCurrency(a).toUpperCase() === txCurrUpper);
    let workingAccounts = [...accounts];
    if (!targetAcc && autoCreateBox) {
      targetAcc = {
        id: `acc-${txCurrUpper.toLowerCase()}-${Date.now()}`,
        name: txCurrUpper === "USD" ? "صندوق دولار" : txCurrUpper === "LBP" ? "صندوق لبناني" : txCurrUpper === "EUR" ? "صندوق يورو" : `صندوق ${txCurrUpper}`,
        balance: 0,
        currency: txCurrUpper,
      } as any;
      workingAccounts = [...workingAccounts, targetAcc!];
    }
    if (!targetAcc) return;
    try {
      const ws = await getSyncWorkspace().catch(() => null);
      const authU = await Auth.getUserInfo().catch(() => null);
      const uName = (ws?.username || (authU as any)?.username || (authU as any)?.name || "").trim();
      await callP2PServer("transfer.confirmReceipt", { transferId: tx.id, username: uName });
      const senderFull = (tx.fromFullName || tx.fromUsername || "").trim();
      const newTx = {
        id: `in-${tx.id}-${Date.now()}`,
        type: "income" as const,
        amount: Number(tx.amount),
        title: `حوالة من ${senderFull}`,
        details: tx.note ? `${tx.note} (${txCurrUpper})` : `حوالة واردة (${txCurrUpper})`,
        category: "حوالات واردة",
        accountId: targetAcc.id,
        date: new Date().toISOString().slice(0, 10),
      };
      setAccounts(workingAccounts.map((a) => (a.id === targetAcc!.id ? { ...a, balance: Number(((a.balance || 0) + Number(tx.amount)).toFixed(2)) } : a)));
      setTransactions((prev) => [newTx, ...prev]);
      setIncomingTransfers((prev) => prev.filter((x) => x.id !== tx.id));
      Alert.alert("تم الاستلام", `تم إضافة ${tx.amount} ${txCurrUpper} إلى ${targetAcc.name} باسم حوالة من ${senderFull}.`);
    } catch {
      Alert.alert("خطأ", "تعذر تأكيد الاستلام، تحقق من الاتصال بالإنترنت.");
    }
  }

  async function rejectIncomingTransfer(tx: any) {
    try {
      const ws = await getSyncWorkspace().catch(() => null);
      const authU = await Auth.getUserInfo().catch(() => null);
      const uName = (ws?.username || (authU as any)?.username || (authU as any)?.name || "").trim();
      await callP2PServer("transfer.rejectReceipt", { transferId: tx.id, username: uName });
      setIncomingTransfers((prev) => prev.filter((x) => x.id !== tx.id));
      Alert.alert("تم الرفض", "تم رفض الحوالة وإبلاغ المرسل.");
    } catch {
      setIncomingTransfers((prev) => prev.filter((x) => x.id !== tx.id));
    }
  }

  async function confirmIncomingTransfer(tx: any) {
    const txCurrUpper = String(tx.currency || "USD").toUpperCase();
    const hasMatchingBox = accounts.some((a) => detectAccountCurrency(a).toUpperCase() === txCurrUpper);
    if (!hasMatchingBox) {
      const senderFull = (tx.fromFullName || tx.fromUsername || "").trim();
      Alert.alert(
        "لا يوجد صندوق بهذه العملة",
        `وصلك مبلغ ${tx.amount} ${txCurrUpper} من ${senderFull}، ولا يوجد لديك صندوق بعملة ${txCurrUpper} حالياً. ماذا تريد أن تفعل؟`,
        [
          { text: "رفض الحوالة ✕", style: "destructive", onPress: () => rejectIncomingTransfer(tx) },
          { text: "افتح لي صندوق بهذه العملة واستلم المبلغ ✓", onPress: () => finalizeIncomingTransfer(tx, true) },
        ]
      );
      return;
    }
    await finalizeIncomingTransfer(tx, false);
  }

  async function _unusedConfirmIncomingTransfer(tx: any) {
    try {
      setP2pBusy(true);
      const ws = await getSyncWorkspace();
      const authU = await Auth.getUserInfo();
      const uName = (ws?.username || (authU as any)?.username || (authU as any)?.name || "").trim();
      const { result } = await callP2PServer("transfer.confirmReceipt", { transferId: tx.id, username: uName });
      if (!result?.ok) return Alert.alert("تنبيه", result?.error || "تعذر تأكيد الاستلام");
      const isLbp = String(tx.currency || "").toUpperCase() === "LBP";
      const targetAcc = accounts.find((a) => a.id === receiveTargetAccountId) || accounts.find((a) => (isLbp ? String(a.id || "").toLowerCase().includes("lbp") : !String(a.id || "").toLowerCase().includes("lbp"))) || accounts[0];
      if (targetAcc && !result?.alreadyConfirmed) {
        setAccounts((prev) => prev.map((a) => (a.id === targetAcc.id ? { ...a, balance: Number((a.balance + Number(tx.amount)).toFixed(2)) } : a)));
        setTransactions((prev) => [{
          id: tx.id + "-IN", type: "income", title: `حوالة من ${tx.fromFullName || tx.fromUsername}`,
          amount: Number(tx.amount), accountId: targetAcc.id, category: "حوالة مستلمة",
          details: `رقم الحوالة: ${tx.id} — مؤكدة الاستلام`, date: new Date().toISOString(),
        } as any, ...prev]);
      }
      setIncomingTransfers((prev) => prev.filter((item) => item.id !== tx.id));
      Alert.alert("تم تأكيد الاستلام ", `أُودعت ${tx.amount} ${tx.currency} في ${targetAcc?.name || ""} وأُرسل إشعار للمرسل.`);
    } catch {
      Alert.alert("خطأ", "تعذر تأكيد الاستلام");
    } finally {
      setP2pBusy(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function pollP2P() {
      try {
        const ws = await getSyncWorkspace().catch(() => null);
      const authU = await Auth.getUserInfo().catch(() => null);
      const uName = (ws?.username || (authU as any)?.username || (authU as any)?.name || "").trim();
      if (!uName) return;
      const { result } = await callP2PServer("transfer.pollNotifications", { username: uName });
        if (!active || !result?.ok) return;
        if (Array.isArray(result.incoming) && result.incoming.length > 0) {
          setIncomingTransfers((prev) => {
            const ids = new Set(prev.map((x) => x.id));
            const fresh = result.incoming.filter((x: any) => !ids.has(x.id));
            for (const f of fresh) {
              const senderLabel = (f.fromFullName || f.fromUsername || "").trim();
            notifyRemoteTransaction({ id: f.id, title: `حوالة من ${senderLabel}`, body: `المبلغ: ${f.amount} ${f.currency}` } as any).catch(() => {});
            Alert.alert("حوالة واردة جديدة", `وصلك مبلغ ${f.amount} ${f.currency} من ${senderLabel}. اضغط تأكيد الاستلام لإضافته لحسابك.`);
            }
            return fresh.length > 0 ? [...fresh, ...prev] : prev;
          });
        }
        if (Array.isArray(result.receipts) && result.receipts.length > 0) {
            setP2pReceiptLogs((prev) => {
              let next = [...prev];
              for (const r of result.receipts) {
                const rid = String(r.id);
                if (!next.some((x) => x.id === rid)) {
                  next = [{ id: rid, toName: String(r.toFullName || r.toUsername || ""), amount: r.amount, currency: String(r.currency || "USD"), confirmedAt: new Date().toLocaleString("ar-LB") }, ...next];
                }
              }
              setAccountStorageItem("masrofi_p2p_receipts_v1", JSON.stringify(next)).catch(() => {});
              return next;
            });
          for (const r of result.receipts) {
            notifyRemoteTransaction({ id: r.id + "-ACK", title: `تم استلام حوالتك `, body: `استلم ${r.toFullName || r.toUsername} الحوالة ${r.id}` } as any).catch(() => {});
            Alert.alert("إشعار وصول حوالة ", `استلم ${r.toFullName || r.toUsername} حوالتك بقيمة ${r.amount} ${r.currency} بنجاح!`);
          }
        }
      } catch {}
    }
    pollP2P();
    const timer = setInterval(pollP2P, 7000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  async function shareToWhatsApp() {
    if (!selectedTransaction) return;
    const url = `whatsapp://send?text=${encodeURIComponent(receiptText(selectedTransaction))}`;
    try {
      if (Platform.OS !== "web" && (await Linking.canOpenURL(url))) {
        await Linking.openURL(url);
      } else {
        await Share.share({ message: receiptText(selectedTransaction) });
      }
    } catch {
      await Share.share({ message: receiptText(selectedTransaction) });
    }
  }

  async function sendSms() {
    if (!selectedTransaction) return;
    const url = `sms:?body=${encodeURIComponent(receiptText(selectedTransaction))}`;
    try {
      if (Platform.OS !== "web" && (await Linking.canOpenURL(url)))
        await Linking.openURL(url);
      else await Share.share({ message: receiptText(selectedTransaction) });
    } catch {
      await Share.share({ message: receiptText(selectedTransaction) });
    }
  }

  return (
    <ScreenContainer
      containerClassName="bg-[#F5F7F4]"
      safeAreaClassName="bg-[#F5F7F4]"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.eyebrow}>
              {APP_NAME} · {currentMonth}
            </Text>
            <Text style={styles.greeting}>نظرة سريعة على مالك</Text>
            <View style={{ marginTop: 6, alignSelf: "flex-end", backgroundColor: "#E3F5EE", borderColor: "#0D7A5F", borderWidth: 1.5, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color: "#0B6B53", fontSize: 17, fontWeight: "900", textAlign: "right" }}>أبو محمد دهيني</Text></View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pressable
                testID="manualSyncBtn"
                onPress={() => void handleManualSync()}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  backgroundColor: "#E8F5EE",
                  borderColor: "#14533C",
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 12,
                }}
              >
                <MaterialIcons name="sync" size={16} color="#14533C" />
                <Text style={{ color: "#14533C", fontSize: 12, fontWeight: "700" }}>
                  {manualSyncing ? "جاري..." : "مزامنة"}
                </Text>
              </Pressable>
              <Pressable
                testID="headerLogoutBtn"
                onPress={handleLogout}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  backgroundColor: "#FDECEC",
                  borderColor: "#C62828",
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 12,
                }}
              >
                <MaterialIcons name="logout" size={15} color="#C62828" />
                <Text style={{ color: "#C62828", fontSize: 12, fontWeight: "700" }}>خروج</Text>
              </Pressable>
              <View style={styles.brandMark}>
                <MaterialIcons name="account-balance" size={21} color="#FFFFFF" />
              </View>
            </View>
        </View>

        <LiveNewsTicker serverBase="https://masrofi-admin-new.onrender.com" />
        <AIAssistantModal visible={aiModalOpen} onClose={() => setAiModalOpen(false)} serverBase={["https://","masrofi-admin-new.","onrender.com"].join("")} summary={{ accountsCount: (accounts || []).length, accounts: (accounts || []).map((a) => ({ name: a?.name, balance: a?.balance, currency: a?.currency })), transactionsCount: (transactions || []).length }} recentTransactions={transactions || []} accounts={accounts || []} onConfirmTransaction={handleConfirmAITransaction} />
        <Pressable onPress={() => setAiModalOpen(true)} style={{ marginHorizontal: 16, marginBottom: 10, backgroundColor: "#0F172A", borderRadius: 14, paddingVertical: 11, paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderWidth: 1, borderColor: "#334155" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <MaterialIcons name="chevron-left" size={20} color="#94A3B8" />
            <Text style={{ color: "#38BDF8", fontSize: 12, fontWeight: "700" }}>تحليل وتسجيل ذكي</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>المستشار المالي الذكي</Text>
            <MaterialIcons name="auto-awesome" size={19} color="#FBBF24" />
          </View>
        </Pressable>
        <View style={styles.balanceCard}>
          <View style={styles.balanceTopRow}>
            <Text style={styles.cardLabel}>إجمالي الأرصدة</Text>
            <View style={styles.currencyBadge}>
              <Text style={styles.currencyText}>{currency}</Text>
              <MaterialIcons name="expand-more" size={16} color="#287B5B" />
            </View>
          </View>
          <Text style={styles.totalBalance}>{displayMoney(totalBalance)}</Text>
          <View style={styles.balanceMetaRow}>
            <View>
              <Text style={styles.metaLabel}>رصيد الشهر السابق</Text>
              <Text style={styles.metaValue}>{displayMoney(previousMonthBalance)}</Text>
            </View>
            <View style={styles.metaDivider} />
            <View>
              <Text style={styles.metaLabel}>المتاح بعد المدفوعات</Text>
              <Text style={styles.metaValue}>{displayMoney(remaining)}</Text>
            </View>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 }}><ActiveUserCornerBadge />{subRemainingLabel ? <View style={{ backgroundColor: subIsUrgent ? "rgba(220,38,38,0.88)" : "rgba(255,215,0,0.25)", borderColor: subIsUrgent ? "#FCA5A5" : "#FBBF24", borderWidth: 1.2, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}><Text style={{ color: "#FDE68A", fontSize: 12, fontWeight: "900" }}>⏳ {subRemainingLabel}</Text></View> : null}</View>
        </View>
        <InAppCodeUpdater serverBase="https://masrofi-admin-new.onrender.com" />

        <Text style={styles.controlLabel}>العملة المعروضة</Text>
        <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
          {CURRENCY_OPTIONS.map((item) => (
            <Pressable
              key={item}
              onPress={() => changeDashboardCurrency(item)}
              style={[
                styles.currencySwitchChip,
                currency === item && styles.currencySwitchChipActive,
              ]}
            >
              <Text
                style={[
                  styles.currencySwitchText,
                  currency === item && styles.currencySwitchTextActive,
                ]}
              >
                {item}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.controlLabel}>عرض الأرصدة</Text>
        <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
          <Pressable
            onPress={() => setBalanceScope("all")}
            style={[
              styles.currencySwitchChip,
              balanceScope === "all" && styles.currencySwitchChipActive,
            ]}
          >
            <Text
              style={[
                styles.currencySwitchText,
                balanceScope === "all" && styles.currencySwitchTextActive,
              ]}
            >
              كل الحسابات
            </Text>
          </Pressable>
          {selectableAccounts.map((account) => (
            <Pressable
              key={account.id}
              onPress={() => {
                  try {
                    setBalanceScope(account.id);
                    setSelectedAccountDetail(account);
                  } catch {}
                }}
              style={[
                styles.currencySwitchChip,
                balanceScope === account.id && styles.currencySwitchChipActive,
              ]}
            >
              <Text
                style={[
                  styles.currencySwitchText,
                  balanceScope === account.id &&
                    styles.currencySwitchTextActive,
                ]}
              >
                {account.name || account.id}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.quickActions}>
          <QuickAction
            icon="south-west"
            label="قبض"
            color="#287B5B"
            onPress={() => openTransaction("income")}
          />
          <QuickAction
            icon="north-east"
            label="دفع"
            color="#C95F52"
            onPress={() => openTransaction("expense")}
          />
          <QuickAction
            icon="swap-horiz"
            label="تحويل بين الصناديق"
              color="#4D6FAE"
              onPress={() => openTransaction("transfer")}
            />
          <QuickAction icon="send" label="تحويل لمستخدم" color="#0D7A5F" onPress={() => { setP2pAccountId(accounts[0]?.id || ""); setP2pToUser(""); setP2pVerifiedName(""); setP2pAmount(""); setP2pNote(""); setP2pModalOpen(true); }} />
        </View>

        <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 8, marginTop: 4 }}>
            <Text style={{ fontSize: 17, fontWeight: "900", color: "#15231D" }}>حساباتك</Text>
            <Pressable onPress={() => { setQuickVaultName(""); setQuickVaultCurr("USD"); setQuickVaultModal(true); }} style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#E1F2E8", paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1, borderColor: "#0D7A5F33" }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: "#0D7A5F" }}>+ إضافة صندوق</Text>
            </Pressable>
          </View>
        <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
          {visibleAccounts.map((account) => (
            <Pressable
              key={account.id}
              onPress={() => setSelectedAccountDetail(account)}
              style={[styles.accountCard, { borderColor: account.softColor }]}
            >
              {(() => {
                  const cur = detectAccountCurrency(account);
                  const badgeMap: Record<string, { sym: string; bg: string; fg: string }> = {
                    USD: { sym: "$", bg: "#E1F2E8", fg: "#0D7A5F" },
                    EUR: { sym: "€", bg: "#DBEAFE", fg: "#1D4ED8" },
                    LBP: { sym: "ل.ل", bg: "#FEE2E2", fg: "#B91C1C" },
                    SAR: { sym: "ر.س", bg: "#DCFCE7", fg: "#15803D" },
                    AED: { sym: "د.إ", bg: "#FEF3C7", fg: "#B45309" },
                    EGP: { sym: "ج.م", bg: "#EDE9FE", fg: "#6D28D9" },
                  };
                  const b = badgeMap[cur] || { sym: cur, bg: account.softColor, fg: account.color };
                  return (
                    <View style={[styles.accountIcon, { backgroundColor: b.bg, borderWidth: 1, borderColor: b.fg + "33" }]}>
                      <Text style={{ fontSize: b.sym.length > 2 ? 13 : 19, fontWeight: "900", color: b.fg }}>{b.sym}</Text>
                    </View>
                  );
                })()}
              <Text style={styles.accountName} numberOfLines={1}>
                {account.name}
              </Text>
              <Text style={styles.accountBalance}>{formatMoney(account.balance, detectAccountCurrency(account) as any)}</Text>
            </Pressable>
          ))}
        </ScrollView>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>ملخص الشهر</Text>
          <Text style={styles.monthCaption}>{currentMonth}</Text>
        </View>
        <View style={styles.statsGrid}>
          <Pressable style={{ flex: 1 }} onPress={() => setSummaryListType("income")}>
            <StatCard label="المقبوضات" value={displayMoney(incomeTotal)}
            icon="arrow-downward"
            color="#287B5B"
            background="#E4F4EA"
          />
          </Pressable>
          <Pressable style={{ flex: 1 }} onPress={() => setSummaryListType("expense")}>
            <StatCard label="المدفوعات" value={displayMoney(expenseTotal)}
            icon="arrow-upward"
            color="#C95F52"
            background="#FCE9E5"
          />
          </Pressable>
        </View>

        <View style={styles.recentHeader}>
          <Text style={styles.sectionTitle}>آخر الحركات</Text>
          <Text style={styles.seeAll}>عرض الكل</Text>
        </View>
        <View style={styles.transactionsCard}>
          {transactions.filter((tx) => balanceScope === "all" || String(tx.accountId) === String(balanceScope) || String(tx.toAccountId) === String(balanceScope)).slice(0, 5).map((transaction, index) => {
            const tone = transactionTone(transaction.type);
            return (
              <Pressable
                key={transaction.id}
                onPress={() => openReceipt(transaction)}
                style={[
                  styles.transactionRow,
                  index > 0 && styles.transactionBorder,
                ]}
              >
                <View
                  style={[
                    styles.transactionIcon,
                    { backgroundColor: tone.background },
                  ]}
                >
                  <MaterialIcons
                    name={tone.icon}
                    size={19}
                    color={tone.color}
                  />
                </View>
                <View style={styles.transactionCopy}>
                  <Text style={styles.transactionTitle}>
                    {transaction.title}
                  </Text>
                  <Text style={styles.transactionDetails}>
                    {transaction.details} · {formatDateTime(transaction.timestamp, transaction.date)}
                  </Text>
                </View>
                <Text style={[styles.transactionAmount, { color: tone.color }]}>
                  {tone.prefix}
                  {formatNativeMoney(transaction.amount, detectAccountCurrency(accounts.find((a) => String(a.id) === String(transaction.accountId)), transaction))}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={styles.hint}>اضغط على أي حركة لعرض الإيصال ومشاركته</Text>
        <Pressable
          style={styles.reportsLink}
          onPress={() => router.push("/(tabs)/reports")}
        >
          <MaterialIcons name="assessment" size={17} color="#287B5B" />
          <Text style={styles.reportsLinkText}>فتح الكشوفات والتقارير</Text>
        </Pressable>
      <Pressable style={[styles.reportsLink, { marginTop: 10, backgroundColor: "#E6F4EF", borderWidth: 1.5, borderColor: "#0D7A5F" }]} onPress={() => { setLedgerEntityFilter(""); setVaultLedgerOpen(true); }}><MaterialIcons name="table-chart" size={18} color="#0D7A5F" /><Text style={[styles.reportsLinkText, { color: "#0D7A5F", fontWeight: "900" }]}>📊 سجل الأوراق النقدية والجهات (جدول الصور والتسلسلي)</Text></Pressable>
        {vaultLedgerOpen && (() => {
          const accNameMap = new Map(accounts.map((a) => [String(a.id), a.name || String(a.id)]));
          const allEntities = Array.from(new Set(transactions.map((t) => String(t.title || "").trim()).filter(Boolean)));
          const q = ledgerEntityFilter.trim().toLowerCase();
          const filteredRows = transactions.filter((t) => !q || `${t.title || ""} ${t.details || ""} ${t.date || ""} ${accNameMap.get(String(t.accountId)) || ""}`.toLowerCase().includes(q));
          const countTimes = filteredRows.length;
          const totalIn = filteredRows.filter((t) => t.type === "income").reduce((acc, t) => acc + Number(t.amount || 0), 0);
          const totalOut = filteredRows.filter((t) => t.type === "expense").reduce((acc, t) => acc + Number(t.amount || 0), 0);
          const exportLedgerFile = async (isPdf: boolean) => { try {
  if (isPdf) {
    const trs = filteredRows.map((t, i) => "<tr><td>" + (i+1) + "</td><td>" + (t.date||"") + "</td><td>" + (t.title||"") + "</td><td>" + Number(t.amount||0).toLocaleString() + "</td><td>" + (t.details||"-") + "</td></tr>").join("");
    const h = "<html dir=rtl><body style=font-family:sans-serif><h3 style=color:#0D7A5F>سجل الأوراق النقدية والجهات - مصروفي (أبو محمد دهيني)</h3><table border=1 cellspacing=0 cellpadding=6 width=100%><tr style=background:#143D32;color:#fff><th>#</th><th>التاريخ</th><th>الجهة</th><th>المبلغ</th><th>التفاصيل</th></tr>" + trs + "</table></body></html>";
    const pdf = await Print.printToFileAsync({ html: h });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf" }); else await Print.printAsync({ html: h });
    return;
  }
  const rows = [["#", "التاريخ والوقت", "الجهة / البيان", "المبلغ", "الأرقام التسلسلية والتفاصيل"], ...filteredRows.map((t, i) => [i + 1, " " + String(t.date || ""), String(t.title || ""), Number(t.amount || 0), String(t.details || "-").replace(/\r?\n/g, " | ")])];
      const csv = "\uFEFF" + rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, `""`)}"`).join(",")).join("\r\n");
      const dir = FileSystem.documentDirectory || FileSystem.cacheDirectory;
      if (dir) { const u = dir + "masrofi-ledger-" + Date.now() + ".csv"; await FileSystem.writeAsStringAsync(u, csv, { encoding: FileSystem.EncodingType.UTF8 }); if (await Sharing.isAvailableAsync()) { await Sharing.shareAsync(u, { mimeType: "text/csv", UTI: "public.comma-separated-values-text" }); return; } }
      await Share.share({ message: csv });
} catch (e: any) { Alert.alert("خطأ", String(e?.message || "تعذر التصدير")); } };
          return (
            <Modal visible transparent animationType="slide" onRequestClose={() => setVaultLedgerOpen(false)}>
              <View style={styles.modalBackdrop}>
                <View style={[styles.formSheet, { maxHeight: "92%" }]}>
                  <View style={styles.sheetHandle} />
                  <View style={styles.receiptHeader}>
                    <Text style={styles.sheetTitle}>📊 سجل الأوراق والجهات</Text>
                    <Pressable onPress={() => setVaultLedgerOpen(false)}><MaterialIcons name="close" size={23} color="#6A7770" /></Pressable>
                  </View>
                  <View style={{ flexDirection: "row-reverse", gap: 8, marginBottom: 10 }}>
                    <Pressable onPress={() => exportLedgerFile(false)} style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#E6F4EA", borderWidth: 1, borderColor: "#81C995", paddingVertical: 8, borderRadius: 10 }}><MaterialIcons name="grid-on" size={17} color="#137333" /><Text style={{ color: "#137333", fontWeight: "900", fontSize: 13 }}>Excel</Text></Pressable>
                    <Pressable onPress={() => exportLedgerFile(true)} style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#FCE8E6", borderWidth: 1, borderColor: "#F28B82", paddingVertical: 8, borderRadius: 10 }}><MaterialIcons name="picture-as-pdf" size={17} color="#C5221F" /><Text style={{ color: "#C5221F", fontWeight: "900", fontSize: 13 }}>PDF</Text></Pressable>
                  </View>
                  <TextInput value={ledgerEntityFilter} onChangeText={setLedgerEntityFilter} placeholder="🔍 فلترة حسب الجهة، المدفوع له، القابض، أو الرقم التسلسلي..." placeholderTextColor="#7B8A84" style={[styles.input, { marginBottom: 8 }]} textAlign="right" />
                  {allEntities.length > 0 && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 36, marginBottom: 8 }} contentContainerStyle={{ flexDirection: "row-reverse", gap: 6 }}>
                      <Pressable onPress={() => setLedgerEntityFilter("")} style={{ backgroundColor: !ledgerEntityFilter ? "#0D7A5F" : "#E8EFEA", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 }}><Text style={{ color: !ledgerEntityFilter ? "#FFF" : "#1F2E28", fontSize: 11, fontWeight: "800" }}>الكل ({transactions.length})</Text></Pressable>
                      {allEntities.slice(0, 12).map((ent) => (<Pressable key={ent} onPress={() => setLedgerEntityFilter(ent)} style={{ backgroundColor: ledgerEntityFilter === ent ? "#0D7A5F" : "#E8EFEA", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 }}><Text style={{ color: ledgerEntityFilter === ent ? "#FFF" : "#1F2E28", fontSize: 11, fontWeight: "800" }}>{ent}</Text></Pressable>))}
                    </ScrollView>
                  )}
                  <View style={{ flexDirection: "row-reverse", justifyContent: "space-around", backgroundColor: "#F2F8F5", borderRadius: 12, padding: 8, marginBottom: 10, borderWidth: 1, borderColor: "#CBE3DA" }}>
                    <View style={{ alignItems: "center" }}><Text style={{ fontSize: 11, color: "#556962" }}>عدد المرات</Text><Text style={{ fontSize: 14, fontWeight: "900", color: "#0D7A5F" }}>{countTimes} مرة</Text></View>
                    <View style={{ alignItems: "center" }}><Text style={{ fontSize: 11, color: "#556962" }}>إجمالي المقبوض</Text><Text style={{ fontSize: 14, fontWeight: "900", color: "#137333" }}>+{totalIn.toLocaleString()}</Text></View>
                    <View style={{ alignItems: "center" }}><Text style={{ fontSize: 11, color: "#556962" }}>إجمالي المدفوع</Text><Text style={{ fontSize: 14, fontWeight: "900", color: "#C5221F" }}>-{totalOut.toLocaleString()}</Text></View>
                  </View>
                  <ScrollView style={{ maxHeight: 380 }}>
                    {filteredRows.length === 0 ? (<Text style={{ textAlign: "center", color: "#6A7770", paddingVertical: 20 }}>لا توجد سجلات مطابقة لهذا الفلتر.</Text>) : (
                      filteredRows.map((row, idx) => {
                        const imgs = Array.isArray(row.attachments) ? row.attachments.filter((a: any) => a && a.type === "image" && a.uri) : [];
                        const isInc = row.type === "income";
                        return (
                          <View key={String(row.id) + "-" + idx} style={{ backgroundColor: idx % 2 === 0 ? "#FFFFFF" : "#F8FBFA", borderRadius: 12, padding: 10, marginBottom: 8, borderWidth: 1, borderColor: "#DCE7E2" }}>
                            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                              <Text style={{ fontSize: 14, fontWeight: "900", color: "#1F2E28" }}>{row.title || "بدون بيان"}</Text>
                              <View style={{ backgroundColor: isInc ? "#E6F4EA" : "#FCE8E6", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 }}><Text style={{ fontSize: 12, fontWeight: "900", color: isInc ? "#137333" : "#C5221F" }}>{isInc ? "+" : "-"}{Number(row.amount || 0).toLocaleString()}</Text></View>
                            </View>
                            <Text style={{ fontSize: 11, color: "#556962", textAlign: "right", marginBottom: 4 }}>📅 {row.date} · 🏦 {accNameMap.get(String(row.accountId)) || "صندوق"} · {isInc ? "مقبوضات" : "مدفوعات"}</Text>
                            {row.details ? <Text style={{ fontSize: 11, color: "#263238", textAlign: "right", backgroundColor: "#F1F6F4", padding: 6, borderRadius: 8, marginBottom: 6 }}>{row.details}</Text> : null}
                            {imgs.length > 0 && (
                              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }}>
                                {imgs.map((img: any, i2: number) => (<Pressable key={"limg-" + i2} onPress={() => { setVaultLedgerOpen(false); setSelectedTransaction(row); setPreviewPhotoUri(img.uri); }}><Image source={{ uri: img.uri }} style={{ width: 78, height: 60, borderRadius: 8, borderWidth: 1, borderColor: "#0D7A5F" }} resizeMode="contain" /></Pressable>))}
                              </ScrollView>
                            )}
                          </View>
                        );
                      })
                    )}
                  </ScrollView>
                </View>
              </View>
            </Modal>
          );
        })()}
        </ScrollView>

      <TransactionModal
        transactions={transactions}
        visible={
          modal === "income" || modal === "expense" || modal === "transfer"
        }
        kind={modal as "income" | "expense" | "transfer"}
        accounts={selectableAccounts}
        amount={amount}
        title={title}
        details={details}
        category={category}
        categoryGroups={categoryGroups}
        categorySuggestions={uniqueCategories([
          ...customCategories,
          ...DEFAULT_CATEGORIES,
          ...Object.values(categoryGroups).flat(),
        ])}
        accountId={accountId}
        toAccountId={toAccountId}
        displayCurrency={currency}
        exchangeRate={exchangeRate}
        exchangeRates={exchangeRates}
        setAmount={setAmount}
        setTitle={setTitle}
        setDetails={setDetails}
        setCategory={setCategory}
        setAccountId={setAccountId}
        setToAccountId={setToAccountId}
        attachments={attachments}
        partyName={partyName}
        onChangePartyName={setPartyName}
        savedParties={savedParties}
        changeReturnAmount={changeReturnAmount}
        changeReturnCurrency={changeReturnCurrency}
        onChangeReturnAmount={setChangeReturnAmount}
        onChangeReturnCurrency={setChangeReturnCurrency}
        setAttachments={setAttachments}
        onClose={() => setModal(null)}
        onSave={saveTransaction}
      />

      <Modal
        visible={modal === "receipt"}
        transparent
        animationType="slide"
        onRequestClose={() => setModal(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.receiptSheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.receiptHeader}>
              {previewPhotoUri && (
                  <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 480, backgroundColor: "#0D1713", zIndex: 9999, elevation: 9999, borderRadius: 20, padding: 14, justifyContent: "center", alignItems: "center" }}>
                    <Pressable onPress={() => setPreviewPhotoUri(null)} style={{ position: "absolute", top: 12, right: 12, zIndex: 1000, backgroundColor: "#C62828", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18 }}>
                      <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 13 }}>✕ إغلاق الصورة</Text>
                    </Pressable>
                    <Image source={{ uri: previewPhotoUri }} style={{ width: "100%", height: "85%" }} resizeMode="contain" />
                  </View>
                )}
                <Text style={styles.sheetTitle}>إيصال العملية</Text>
              <Pressable onPress={() => setModal(null)}>
                <MaterialIcons name="close" size={23} color="#6A7770" />
              </Pressable>
            </View>
            
      

      {selectedTransaction && (
              <>
                <ScrollView style={{ maxHeight: 410 }} showsVerticalScrollIndicator={true} contentContainerStyle={{ paddingBottom: 12 }}>
              <View style={styles.receiptPreview}>
                  <View style={styles.receiptLogo}>
                    <MaterialIcons
                      name="account-balance"
                      size={21}
                      color="#FFFFFF"
                    />
                  </View>
                  <Text style={styles.receiptBrand}>{APP_NAME}</Text>
                  <Text style={styles.receiptKind}>
                    {selectedTransaction.type === "income"
                      ? "مقبوضات"
                      : selectedTransaction.type === "expense"
                        ? "مدفوعات"
                        : "تحويل داخلي"}
                  </Text>
                  <Text style={styles.receiptAmount}>
                    {formatNativeMoney(selectedTransaction.amount, detectAccountCurrency(accounts.find((a) => String(a.id) === String(selectedTransaction.accountId)), selectedTransaction))}
                  </Text>
                  <View style={styles.receiptLine} />
                  <ReceiptLine
                    label="العملية"
                    value={selectedTransaction.title}
                  />
                  <ReceiptLine
                    label="الحساب"
                    value={accountName(accounts, selectedTransaction.accountId)}
                  />
                  {selectedTransaction.toAccountId && (
                    <ReceiptLine
                      label="إلى"
                      value={accountName(
                        accounts,
                        selectedTransaction.toAccountId,
                      )}
                    />
                  )}
                  <ReceiptLine
                    label="التاريخ"
                    value={formatDate(selectedTransaction.date)}
                  />
                  <ReceiptLine
                    label="التوقيت"
                    value={formatDateTime(
                      selectedTransaction.timestamp,
                      selectedTransaction.date,
                    )}
                  />
                  {selectedTransaction.location && (
                    <ReceiptLine
                      label="الموقع"
                      value={selectedTransaction.location}
                    />
                  )}
                  <ReceiptLine
                    label="التفاصيل"
                    value={selectedTransaction.details}
                  />
                  {selectedTransaction.attachments &&
                    selectedTransaction.attachments.length > 0 && (
                <>
                  <Pressable onPress={() => { const imgs = (selectedTransaction?.attachments || []).filter((a: any) => a && a.uri); if (imgs.length > 0) { setPreviewPhotoUri(String(imgs[0].uri)); } else { Alert.alert("المرفقات", "لا توجد صور مرفقة لهذا السند."); } }} style={{ backgroundColor: "#E8F5F0", borderRadius: 10, padding: 10, marginVertical: 6, alignItems: "center", borderWidth: 1, borderColor: "#B7E1D2" }}>
                    <Text style={{ color: "#0D7A5F", fontWeight: "800", fontSize: 13 }}>📎 عرض الصور والمرفقات والأرقام التسلسلية</Text>
                  </Pressable>
                  <ReceiptLine
                    label="المرفقات"
                    value={selectedTransaction.attachments
                      .map((item) => String(item.name || "").replace(/\s*\[VAULT\|[^\]]*\]/g, "").trim())
                      .join("، ")}
                  />
                </>
              )}
                  {Array.isArray(selectedTransaction.attachments) &&
                    selectedTransaction.attachments.filter((att) => att && att.type === "image" && att.uri).length > 0 && (
                      <View style={{ marginVertical: 10, padding: 10, backgroundColor: "#F6FAF8", borderRadius: 12, borderWidth: 1, borderColor: "#DCEAE3" }}>
                        <Text style={{ fontSize: 12, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 8 }}>
                          📷 صور العملة والمرفقات (اضغط على الصورة لفتحها):
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }}>
                          {selectedTransaction.attachments
                            .filter((att) => att && att.type === "image" && att.uri)
                            .map((att, idx) => (
                              <Pressable key={"rimg-" + idx} onPress={() => setPreviewPhotoUri(String(att.uri))}>
                                <Image
                                  source={{ uri: att.uri }}
                                  style={{ width: 115, height: 90, borderRadius: 10, borderWidth: 1.5, borderColor: "#0D7A5F" }}
                                  resizeMode="contain"
                                />
                              </Pressable>
                            ))}
                        </ScrollView>
                      </View>
                    )}
                  <ReceiptLine
                    label="المنشئ"
                    value={`${CREATOR_NAME} · ${CREATOR_EMAIL}`}
                  />
                </View>
            </ScrollView>
                <View style={styles.receiptActions}>
                  <Pressable
                    style={styles.shareButton}
                    onPress={() => shareReceipt(false)}
                  >
                    <MaterialIcons name="image" size={19} color="#287B5B" />
                    <Text style={styles.shareButtonText}>مشاركة كصورة</Text>
                  </Pressable>
                  <Pressable
                    style={styles.shareButton}
                    onPress={() => shareReceipt(true)}
                  >
                    <MaterialIcons
                      name="picture-as-pdf"
                      size={19}
                      color="#287B5B"
                    />
                    <Text style={styles.shareButtonText}>إنشاء PDF</Text>
                  </Pressable>
                </View>
                <View style={styles.editActions}>
                  {isLockedTransferTransaction(selectedTransaction) ? (
                  <View style={{ flex: 1, backgroundColor: "#FEF3C7", paddingVertical: 12, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: "#F59E0B", alignItems: "center" }}>
                    <Text style={{ color: "#92400E", fontWeight: "800", fontSize: 13, textAlign: "center" }}>
                      🔒 حوالة مالية مؤكدة ومقفلة — لا يمكن تعديلها أو حذفها
                    </Text>
                  </View>
                ) : (
                  <>
                    <Pressable
                      style={styles.editButton}
                      onPress={editSelectedTransaction}
                    >
                      <MaterialIcons name="edit" size={18} color="#4D6FAE" />
                      <Text style={styles.editButtonText}>تعديل الحركة</Text>
                    </Pressable>
                    <Pressable
                      style={styles.deleteButton}
                      onPress={deleteSelectedTransaction}
                    >
                      <MaterialIcons name="delete-outline" size={18} color="#C95F52" />
                      <Text style={styles.deleteButtonText}>حذف الحركة</Text>
                    </Pressable>
                  </>
                )}
                </View>
                <Pressable
                  style={styles.whatsappButton}
                  onPress={shareToWhatsApp}
                >
                  <MaterialIcons name="chat" size={19} color="#FFFFFF" />
                  <Text style={styles.whatsappText}>إرسال عبر واتساب</Text>
                </Pressable>
                <Pressable style={styles.smsButton} onPress={sendSms}>
                  <MaterialIcons name="sms" size={19} color="#FFFFFF" />
                  <Text style={styles.whatsappText}>إرسال عبر SMS</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
      </Modal>
          {incomingTransfers.length > 0 && (
        <View style={{ position: "absolute", left: 16, right: 16, top: 70, zIndex: 999, backgroundColor: "#FFF", borderRadius: 16, padding: 16, borderWidth: 2, borderColor: "#0D7A5F", elevation: 10 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 6 }}>حوالة واردة ({incomingTransfers.length})</Text>
          <Text style={{ fontSize: 15, fontWeight: "700", textAlign: "right" }}>المُرسِل: {incomingTransfers[0].fromFullName || incomingTransfers[0].fromUsername}</Text>
          <Text style={{ fontSize: 18, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginVertical: 4 }}>المبلغ: {incomingTransfers[0].amount} {incomingTransfers[0].currency}</Text>
          {(() => {
              const reqCurr = String(incomingTransfers[0]?.currency || "USD").toUpperCase();
              const matchingAccs = accounts.filter((acc) => detectAccountCurrency(acc).toUpperCase() === reqCurr);
              if (matchingAccs.length === 0) {
                return (
                  <Text style={{ fontSize: 13, color: "#92400E", backgroundColor: "#FEF3C7", padding: 8, borderRadius: 8, textAlign: "right", marginBottom: 8 }}>
                    لا يوجد لديك صندوق بعملة {reqCurr} حالياً؛ سيتم إنشاء صندوق موازٍ بعملة {reqCurr} تلقائياً عند التأكيد.
                  </Text>
                );
              }
              const activeId = matchingAccs.some((a) => a.id === receiveTargetAccountId) ? receiveTargetAccountId : matchingAccs[0].id;
              return (
                <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
                  {matchingAccs.map((acc) => {
                    const sel = activeId === acc.id;
                    return (
                      <Pressable key={acc.id} onPress={() => setReceiveTargetAccountId(acc.id)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, marginRight: 8, backgroundColor: sel ? "#0D7A5F" : "#EEF3F0" }}>
                        <Text style={{ color: sel ? "#FFF" : "#14221F", fontWeight: "700" }}>{acc.name}</Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              );
            })()}
          <Pressable disabled={p2pBusy} onPress={() => confirmIncomingTransfer(incomingTransfers[0])} style={{ backgroundColor: "#0D7A5F", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}>
            <Text style={{ color: "#FFF", fontWeight: "800" }}>{p2pBusy ? "جاري التأكيد..." : "تأكيد الاستلام وإيداع في صندوقي"}</Text>
          </Pressable>
        </View>
      )}
      {p2pModalOpen && (
        <View style={{ position: "absolute", left: 16, right: 16, top: 75, zIndex: 998, backgroundColor: "#FFF", borderRadius: 18, padding: 18, borderWidth: 1.5, borderColor: "#0D7A5F", elevation: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: "800", textAlign: "right", marginBottom: 10 }}>تحويل مالي لمستخدم آخر</Text>
          <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
            {accounts.map((acc) => {
              const sel = (p2pAccountId || accounts[0]?.id) === acc.id;
              return (
                <Pressable key={acc.id} onPress={() => setP2pAccountId(acc.id)} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, marginRight: 8, backgroundColor: sel ? "#0D7A5F" : "#EEF3F0" }}>
                  <Text style={{ color: sel ? "#FFF" : "#14221F", fontWeight: "700" }}>{acc.name} ({acc.balance})</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <TextInput value={p2pToUser} onChangeText={(t) => { setP2pToUser(t); setP2pVerifiedName(""); }} placeholder="اسم المستخدم المستلم" style={[styles.input, { flex: 1, marginBottom: 0 }]} textAlign="right" autoCapitalize="none" />
            <Pressable onPress={lookupRecipient} style={{ backgroundColor: "#2B5B4E", paddingHorizontal: 14, paddingVertical: 11, borderRadius: 10 }}>
              <Text style={{ color: "#FFF", fontWeight: "700" }}>تحقق</Text>
            </Pressable>
          </View>
          {p2pVerifiedName ? <Text style={{ color: "#0D7A5F", fontWeight: "800", textAlign: "right", marginBottom: 8 }}>المستلم: {p2pVerifiedName}</Text> : null}
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, marginBottom: 8 }}>
    <View style={{ flex: 1 }}><TextInput value={p2pAmount} onChangeText={setP2pAmount} keyboardType="numeric" placeholder="المبلغ" style={styles.input} textAlign="right" /></View>
    <View style={{ backgroundColor: "#E8F4EE", paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12 }}>
      <Text style={{ fontWeight: "900", fontSize: 15, color: "#0D7A5F" }}>
        {(() => {
          const a = accounts.find((x) => x.id === (p2pAccountId || accounts[0]?.id));
          const c = detectAccountCurrency(a).toUpperCase();
          return c === "USD" ? "$" : c === "LBP" ? "ل.ل" : c === "EUR" ? "€" : c;
        })()}
      </Text>
    </View>
  </View>
          {(() => {
              const curSrc = accounts.find((a) => a.id === (p2pAccountId || accounts[0]?.id));
              const curCode = curSrc ? detectAccountCurrency(curSrc).toUpperCase() : "USD";
              const availInBox = getP2pVaultNotes(curCode, curSrc?.id);
              return (
                <View style={{ marginBottom: 8 }}>
                  <Pressable onPress={() => setP2pVaultPickerOpen(true)} style={{ backgroundColor: "#E8F5F0", borderWidth: 1, borderColor: "#0D7A5F55", borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ color: "#0D7A5F", fontWeight: "900", fontSize: 13 }}>💵 اختيار أوراق نقدية من الصندوق ({curCode})</Text>
                    <Text style={{ color: "#0D7A5F", fontWeight: "800", fontSize: 12 }}>{p2pSelectedNotes.length > 0 ? `محدد: ${p2pSelectedNotes.length} ورقة` : `المتوفر: ${availInBox.length}`}</Text>
                  </Pressable>
                </View>
              );
            })()}
            <TextInput value={p2pNote} onChangeText={setP2pNote} placeholder="ملاحظة (اختياري)" style={styles.input} textAlign="right" />
          <Pressable disabled={p2pBusy} onPress={submitP2PTransfer} style={{ backgroundColor: "#0D7A5F", paddingVertical: 13, borderRadius: 12, alignItems: "center", marginTop: 4 }}>
            <Text style={{ color: "#FFF", fontWeight: "800" }}>{p2pBusy ? "جاري الإرسال..." : "إرسال الحوالة الآن"}</Text>
          </Pressable>
          <Pressable onPress={() => { setP2pModalOpen(false); setP2pReceiptsModalOpen(true); }} style={{ backgroundColor: "#EEF6F3", paddingVertical: 11, borderRadius: 12, alignItems: "center", marginTop: 8, borderWidth: 1, borderColor: "#0D7A5F" }}><Text style={{ color: "#0D7A5F", fontWeight: "800" }}>📋 كشف تأكيدات الاستلام ({p2pReceiptLogs.length})</Text></Pressable>
                  <Pressable onPress={() => setP2pModalOpen(false)} style={{ paddingVertical: 10, alignItems: "center" }}>
            <Text style={{ color: "#C62828", fontWeight: "700" }}>إلغاء</Text>
          </Pressable>
        </View>
      )}
    
      {p2pReceiptsModalOpen && (
                <Modal visible transparent animationType="slide" onRequestClose={() => setP2pReceiptsModalOpen(false)}>
                  <View style={styles.modalBackdrop}>
                    <View style={styles.formSheet}>
                      <View style={styles.sheetHandle} />
                      <View style={styles.receiptHeader}>
                        <Text style={styles.sheetTitle}>كشف إشعارات تأكيد الاستلام</Text>
                        <Pressable onPress={() => setP2pReceiptsModalOpen(false)} hitSlop={16} style={{ padding: 6 }}>
                          <MaterialIcons name="close" size={24} color="#1A2E25" />
                        </Pressable>
                      </View>
                      <ScrollView style={{ maxHeight: 380 }}>
                        {p2pReceiptLogs.length === 0 ? (
                          <Text style={{ textAlign: "center", color: "#6A7770", paddingVertical: 24 }}>لا توجد إشعارات تأكيد استلام مسجلة بعد.</Text>
                        ) : (
                          p2pReceiptLogs.map((log) => (
                            <View key={log.id} style={{ backgroundColor: "#F4F9F7", borderRadius: 12, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: "#D5E8E0" }}>
                              <Text style={{ fontWeight: "800", color: "#0D7A5F", textAlign: "right", fontSize: 15 }}>✅ استلم {log.toName} مبلغ {log.amount} {log.currency}</Text>
                              <Text style={{ color: "#4A5A53", textAlign: "right", fontSize: 12, marginTop: 4 }}>رقم الحوالة: {log.id}</Text>
                              <Text style={{ color: "#6A7770", textAlign: "right", fontSize: 12, marginTop: 2 }}>وقت التأكيد: {log.confirmedAt}</Text>
                            </View>
                          ))
                        )}
                      </ScrollView>
                      {p2pReceiptLogs.length > 0 && (
                        <Pressable onPress={() => { Alert.alert("مسح الكشف", "هل تريد مسح سجل إشعارات تأكيد الاستلام؟", [{ text: "إلغاء", style: "cancel" }, { text: "مسح", style: "destructive", onPress: () => { setP2pReceiptLogs([]); setAccountStorageItem("masrofi_p2p_receipts_v1", "[]").catch(() => {}); } }]); }} style={{ marginTop: 10, paddingVertical: 10, alignItems: "center" }}>
                          <Text style={{ color: "#C62828", fontWeight: "700" }}>مسح الكشف</Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                </Modal>
              )}
              {summaryListType && (() => {
        const items = (transactions || []).filter((tx) => tx.type === summaryListType);
        const isInc = summaryListType === "income";
        return (
          <Modal visible transparent animationType="slide" onRequestClose={() => setSummaryListType(null)}>
            <View style={styles.modalBackdrop}>
              <View style={styles.formSheet}>
                <View style={styles.sheetHandle} />
                <View style={styles.receiptHeader}>
                  <Text style={styles.sheetTitle}>{isInc ? "جميع المقبوضات" : "جميع المدفوعات"}</Text>
                  <Pressable onPress={() => setSummaryListType(null)} hitSlop={16} style={{ padding: 6 }}>
                    <MaterialIcons name="close" size={24} color="#1A2E25" />
                  </Pressable>
                </View>
                <ScrollView style={{ maxHeight: 380 }}>
                  {items.length === 0 ? (
                    <Text style={{ textAlign: "center", color: "#6A7770", paddingVertical: 20 }}>
                      {isInc ? "لا توجد مقبوضات مسجلة." : "لا توجد مدفوعات مسجلة."}
                    </Text>
                  ) : (
                    items.map((tx) => (
                      <Pressable
                        key={String(tx.id)}
                        onPress={() => {
                          setSummaryListType(null);
                          setSelectedTransaction(tx);
                        }}
                        style={{ flexDirection: "row-reverse", justifyContent: "space-between", paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#E8ECEA" }}
                      >
                        <View style={{ alignItems: "flex-end", flex: 1 }}><Text style={{ fontSize: 14, fontWeight: "700", color: "#1A2E25" }}>{tx.title || (isInc ? "قبض" : "دفع")}</Text><Text style={{ fontSize: 12, color: "#6A7770" }}>{tx.date || ""}</Text>{(Array.isArray(tx.attachments) && tx.attachments.length > 0) || /[A-Z\u0621-\u064A]{0,2}\d{7,11}/.test(String(tx.details || "")) ? <Pressable onPress={(e) => { e.stopPropagation(); setSummaryListType(null); setTimeout(() => setSelectedTransaction(tx), 220); }} style={{ alignSelf: "flex-end", backgroundColor: "#E8F5F0", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, marginTop: 4 }}><Text style={{ fontSize: 11, fontWeight: "800", color: "#0D7A5F" }}>📎 عرض المرفقات والتسلسلي</Text></Pressable> : null}</View>
                        <Text style={{ fontSize: 14, fontWeight: "800", color: isInc ? "#1F7A54" : "#C62828" }}>
                          {isInc ? "+" : "-"}{(() => { const acc = (accounts || []).find((a) => String(a.id) === String(tx.accountId)); const vaultCur = String(tx.details || "").match(/\[VAULT\|[^|]+\|(LBP|USD|EUR)\]/i)?.[1]?.toUpperCase(); const accC = acc ? detectAccountCurrency(acc) : ""; const rawC = String((tx as any).currency || "").toUpperCase(); const c = vaultCur || (accC === "LBP" || accC === "EUR" ? accC : (rawC && rawC !== "USD" ? rawC : (accC || (Number(tx.amount || 0) >= 5000 ? "LBP" : "USD")))); return formatNativeMoney(Number(tx.amount || 0), c as any); })()}
                        </Text>
                      </Pressable>
                    ))
                  )}
                </ScrollView>
              </View>
            </View>
          </Modal>
        );
      })()}

    
      {selectedAccountDetail && (() => {
        const accCurr = detectAccountCurrency(selectedAccountDetail);
        const accTxs = (transactions || []).filter(
          (tx) =>
            String(tx.accountId) === String(selectedAccountDetail.id) ||
            String(tx.toAccountId) === String(selectedAccountDetail.id)
        );
        const accIn = accTxs
          .filter((tx) => tx.type === "income" || (tx.type === "transfer" && String(tx.toAccountId) === String(selectedAccountDetail.id)))
          .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
        const accOut = accTxs
          .filter((tx) => tx.type === "expense" || (tx.type === "transfer" && String(tx.accountId) === String(selectedAccountDetail.id)))
          .reduce((sum, tx) => sum + Number(tx.amount || 0), 0);
        return (
          <Modal visible transparent animationType="slide" onRequestClose={() => setSelectedAccountDetail(null)}>
            <View style={styles.modalBackdrop}>
              <View style={styles.formSheet}>
                <View style={styles.sheetHandle} />
                <View style={styles.receiptHeader}>
                  <Text style={styles.sheetTitle}>{selectedAccountDetail.name || selectedAccountDetail.id}</Text>
                  <Pressable onPress={() => setSelectedAccountDetail(null)}>
                    <MaterialIcons name="close" size={23} color="#6A7770" />
                  </Pressable>
                </View>
                <Text style={{ fontSize: 22, fontWeight: "800", color: "#14533C", textAlign: "center", marginVertical: 8 }}>
                  {formatNativeMoney(Number(selectedAccountDetail.balance || 0), accCurr)}
                </Text>
                <View style={{ flexDirection: "row-reverse", justifyContent: "space-around", backgroundColor: "#F4F7F5", borderRadius: 14, padding: 10, marginBottom: 12 }}>
                  <View style={{ alignItems: "center" }}>
                    <Text style={{ fontSize: 12, color: "#6A7770" }}>الوارد (قبض/تحويل)</Text>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#1F7A54" }}>+{formatNativeMoney(accIn, accCurr)}</Text>
                  </View>
                  <View style={{ alignItems: "center" }}>
                    <Text style={{ fontSize: 12, color: "#6A7770" }}>الصادر (دفع/تحويل)</Text>
                    <Text style={{ fontSize: 14, fontWeight: "700", color: "#C62828" }}>-{formatNativeMoney(accOut, accCurr)}</Text>
                  </View>
                </View>
                <ScrollView style={{ maxHeight: 340 }}>
                        {(() => {
                        const accTxs = transactions.filter((tx) => String(tx.accountId) === String(selectedAccountDetail.id) || (tx.type === "transfer" && String(tx.toAccountId) === String(selectedAccountDetail.id)));
                    const vaultMap = new Map<string, any>();
                    const paidMap = new Map<string, any>();
                    const recvMap = new Map<string, any>();
                    const archMap = new Map<string, ArchiveNoteItem>();
                    for (const tx of accTxs) {
                      const isIn = tx.type === "income" || (tx.type === "transfer" && String(tx.toAccountId) === String(selectedAccountDetail.id));
                      const isRet = String(tx.id || "").startsWith("tx_ret_") || String(tx.title || "").includes("مرتجع");
                      for (const att of (Array.isArray(tx.attachments) ? tx.attachments : [])) {
                        const nm = String(att?.name || "");
                        if (!nm.startsWith("VAULT|")) continue;
                        const p = nm.split("|");
                        const c = (p[2] || accCurr).toUpperCase();
                        const sn = (p[4] || "").trim().toUpperCase();
                        if (!sn) continue;
                        const info = { date: String(tx.date || ""), party: String(tx.partyName || tx.title || "غير محدد"), reason: String(tx.category || tx.note || tx.title || "عام"), isRet };
                        if (isIn) recvMap.set(c + "_" + sn, info); else paidMap.set(c + "_" + sn, info);
                      }
                    }
                    for (const tx of accTxs) {
                      const isIn = tx.type === "income" || (tx.type === "transfer" && String(tx.toAccountId) === String(selectedAccountDetail.id));
                      for (const att of (Array.isArray(tx.attachments) ? tx.attachments : [])) {
                        const nm = String(att?.name || "");
                        const uriVal = typeof att?.uri === "string" ? att.uri : (att?.uri?.uri || "");
                        if (!nm.startsWith("VAULT|") && !uriVal) continue;
                        const p = nm.startsWith("VAULT|") ? nm.split("|") : [];
                        const c = (p[2] || accCurr).toUpperCase();
                        const denom = Number(p[3] || 0);
                        const sn = (p[4] || nm || "بدون رقم").trim().toUpperCase();
                        const k = c + "_" + sn;
                        const paid = paidMap.get(k);
                        const recv = recvMap.get(k);
                        if (isIn && !paid) vaultMap.set(k, { key: k, currency: c, denom, serial: sn, uri: uriVal, date: String(tx.date || "") });
                        if (uriVal) {
                          const rStr = recv ? "قُبضت بتاريخ " + recv.date + " من " + recv.party + " (" + recv.reason + ")" : "";
                          const pStr = paid ? (paid.isRet ? "أُرجعت بتاريخ " : "دُفعت بتاريخ ") + paid.date + " إلى " + paid.party + " • لأجل: " + paid.reason : "";
                          archMap.set(k, { key: k, currency: c, denom, serial: sn, uri: uriVal, statusLabel: paid ? (paid.isRet ? "مرتجعة" : "✓ مدفوعة") : "🟢 متوفرة في الصندوق", statusColor: paid ? "#DC2626" : "#15803D", date: paid?.date || recv?.date || String(tx.date || ""), party: paid?.party || recv?.party || "", reason: paid?.reason || recv?.reason || "", receivedInfo: rStr, paidInfo: pStr });
                        }
                      }
                    }
                    const archiveNotes: ArchiveNoteItem[] = Array.from(archMap.values());
                    const notesInBox = Array.from(vaultMap.values());
            const denomCounts: Record<string, number> = {};
            for (const n of notesInBox) { if (n.denom > 0) { const k = `${n.denom.toLocaleString()} ${n.currency}`; denomCounts[k] = (denomCounts[k] || 0) + 1; } }
            return (
              <View style={{ marginTop: 14, padding: 12, backgroundColor: "#F2F9F6", borderRadius: 14, borderWidth: 1.2, borderColor: "#B7DFD2" }}>
                <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <Text style={{ fontSize: 14, fontWeight: "900", color: "#0D7A5F", textAlign: "right" }}>خزينة الأوراق المتوفرة حالياً</Text>
                  <Pressable onPress={() => setShowBanknoteArchive(true)} style={{ backgroundColor: "#1E293B", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10 }}>
                    <Text style={{ color: "#FFFFFF", fontSize: 11, fontWeight: "800" }}>أرشيف كل الصور ({archiveNotes.length})</Text>
                  </Pressable>
                </View>
                <Text style={{ fontSize: 11, color: "#4A635B", textAlign: "right", marginBottom: 8 }}>تُضاف الورقة عند القبض وتُزال صورتها تلقائياً عند الدفع أو المرتجع ({notesInBox.length} ورقة حالياً)</Text>
                {Object.keys(denomCounts).length > 0 && (
                  <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    {Object.entries(denomCounts).map(([lbl, cnt]) => (
                      <View key={lbl} style={{ backgroundColor: "#0D7A5F", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}>
                        <Text style={{ color: "#FFF", fontSize: 12, fontWeight: "800" }}>{cnt} × {lbl}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {notesInBox.length === 0 ? (
                  <Text style={{ fontSize: 12, color: "#6A7770", textAlign: "center", paddingVertical: 8 }}>لا توجد أوراق نقدية متبقية في هذا الصندوق حالياً.</Text>
                ) : (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 10 }}>
                    {notesInBox.map((note, idx) => (
                      <Pressable
                        key={"vnote-" + idx}
                        onPress={() => {
                          const u = typeof note.uri === "string" ? note.uri : (note.uri && note.uri.uri ? note.uri.uri : null);
                          if (u) {
                            setPreviewPhotoMeta({ title: note.denom > 0 ? `${note.denom.toLocaleString()} ${note.currency}` : note.currency, serial: note.serial, status: "متوفر حالياً في الصندوق" });
                            setPreviewPhotoUri(u);
                          }
                        }}
                        style={{ width: 135, backgroundColor: "#FFFFFF", borderRadius: 12, padding: 8, borderWidth: 1, borderColor: "#CFE4DC" }}
                      >
                        <Image source={{ uri: note.uri }} style={{ width: "100%", height: 74, borderRadius: 8, marginBottom: 6 }} resizeMode="contain" />
                        <Text style={{ fontSize: 12, fontWeight: "900", color: "#0D7A5F", textAlign: "right" }}>{note.denom > 0 ? `${note.denom.toLocaleString()} ${note.currency}` : note.currency}</Text>
                        <Text style={{ fontSize: 11, fontWeight: "700", color: "#1F2E28", textAlign: "right" }} numberOfLines={1}>{note.serial}</Text>
                        <Text style={{ fontSize: 10, fontWeight: "700", color: "#2563EB", textAlign: "right", marginTop: 2 }}>اضغط للتكبير</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                )}
                <BanknoteImageViewerModal visible={Boolean(previewImageUri)} uri={previewImageUri} onClose={() => setPreviewImageUri(null)} />
      <BanknoteArchiveModal visible={showBanknoteArchive} notes={archiveNotes} onClose={() => setShowBanknoteArchive(false)} onSelectPhoto={(u, m) => { setPreviewPhotoMeta(m); setPreviewPhotoUri(u); }} />
              </View>
            );
          })()}
                </ScrollView>
              </View>
            </View>
          </Modal>
        );
      })()}
<FullScreenNoteViewer uri={previewPhotoUri} meta={previewPhotoMeta} onClose={() => { setPreviewPhotoUri(null); setPreviewPhotoMeta(null); }} />
    
      <Modal visible={quickVaultModal} transparent animationType="fade" onRequestClose={() => setQuickVaultModal(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 18 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18 }}>
            <Text style={{ fontSize: 17, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 4 }}>إدارة الصناديق وإضافة صندوق جديد</Text>
            <Text style={{ fontSize: 12, color: "#64748B", textAlign: "right", marginBottom: 12 }}>أضف صندوقاً جديداً مباشرة أو راجع صناديقك الحالية</Text>
            <TextInput value={quickVaultName} onChangeText={setQuickVaultName} placeholder="اسم الصندوق (مثلاً: صندوق دولار أو صندوق لبناني)" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 12, padding: 11, textAlign: "right", marginBottom: 10 }} />
            <Text style={{ fontSize: 12, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 6 }}>اختر عملة الصندوق:</Text>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
              {["USD", "LBP", "EUR", "SAR", "AED", "EGP"].map((c) => (
                <Pressable key={c} onPress={() => setQuickVaultCurr(c)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: quickVaultCurr === c ? "#0D7A5F" : "#CBD5E1", backgroundColor: quickVaultCurr === c ? "#0D7A5F" : "#F8FAFC" }}>
                  <Text style={{ color: quickVaultCurr === c ? "#FFFFFF" : "#1E293B", fontWeight: "900", fontSize: 13 }}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: "row-reverse", gap: 8 }}>
              <Pressable onPress={async () => {
                const vName = quickVaultName.trim();
                if (!vName) { Alert.alert("تنبيه", "يرجى كتابة اسم الصندوق أولاً."); return; }
                const newAcc: any = { id: "account-" + Date.now(), name: vName, balance: 0, currency: quickVaultCurr, icon: "account-balance-wallet", color: "#287B5B", softColor: "#E1F2E8" };
                const nextAccs = [...accounts, newAcc];
                setAccounts(nextAccs);
                await setAccountStorageItem(ACCOUNTS_KEY, JSON.stringify({ accounts: nextAccs, transactions })).catch(() => {});
                setQuickVaultModal(false);
              }} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}>
                <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>+ إضافة الصندوق الآن</Text>
              </Pressable>
              <Pressable onPress={() => setQuickVaultModal(false)} style={{ paddingHorizontal: 16, backgroundColor: "#F1F5F9", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}>
                <Text style={{ color: "#334155", fontWeight: "800" }}>إغلاق</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

    
      

    
      <Modal visible={p2pVaultPickerOpen} transparent animationType="fade" onRequestClose={() => setP2pVaultPickerOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 16 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 16, maxHeight: "82%" }}>
            {(() => {
              const curSrc = accounts.find((a) => a.id === (p2pAccountId || accounts[0]?.id));
              const curCode = curSrc ? detectAccountCurrency(curSrc).toUpperCase() : "USD";
              const availNotes = getP2pVaultNotes(curCode, curSrc?.id);
              return (
                <>
                  <Text style={{ fontSize: 16, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 6 }}>اختر أوراق {curSrc?.name || "الصندوق"} ({curCode})</Text>
                  <ScrollView style={{ maxHeight: 330 }}>
                    {availNotes.length === 0 ? <Text style={{ textAlign: "center", color: "#64748B", paddingVertical: 24 }}>لا توجد أوراق مصورة في هذا الصندوق ({curCode})</Text> : availNotes.map((note: any, iN: number) => {
                      const picked = p2pSelectedNotes.some((x: any) => (x.id && x.id === note.id) || (x.serial && x.serial === note.serial && x.uri === note.uri));
                      return (
                        <Pressable key={note.id || iN} onPress={() => {
                          const next = picked ? p2pSelectedNotes.filter((x: any) => !((x.id && x.id === note.id) || (x.serial && x.serial === note.serial && x.uri === note.uri))) : [...p2pSelectedNotes, note];
                          setP2pSelectedNotes(next);
                          const sum = next.reduce((acc: number, it: any) => acc + Number(it?.denom || 0), 0);
                          if (sum > 0) setP2pAmount(String(sum));
                        }} style={{ flexDirection: "row-reverse", alignItems: "center", padding: 10, borderRadius: 12, borderWidth: 1.5, borderColor: picked ? "#0D7A5F" : "#E2E8F0", backgroundColor: picked ? "#E8F5F0" : "#FFFFFF", marginBottom: 8, gap: 10 }}>
                          {note.uri ? <Image source={{ uri: note.uri }} style={{ width: 68, height: 44, borderRadius: 8 }} resizeMode="cover" /> : null}
                          <View style={{ flex: 1, alignItems: "flex-end" }}>
                            <Text style={{ fontWeight: "900", fontSize: 14, color: "#0F172A" }}>{note.denom} {curCode}</Text>
                            <Text style={{ fontSize: 11, color: "#64748B" }}>{note.serial || "بدون رقم تسلسلي"}</Text>
                          </View>
                          <MaterialIcons name={picked ? "check-box" : "check-box-outline-blank"} size={24} color={picked ? "#0D7A5F" : "#94A3B8"} />
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <View style={{ flexDirection: "row-reverse", gap: 8, marginTop: 10 }}>
                    <Pressable onPress={() => setP2pVaultPickerOpen(false)} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}><Text style={{ color: "#FFF", fontWeight: "900" }}>اعتماد المختار ({p2pSelectedNotes.length})</Text></Pressable>
                    <Pressable onPress={() => { setP2pSelectedNotes([]); setP2pVaultPickerOpen(false); }} style={{ paddingHorizontal: 14, backgroundColor: "#F1F5F9", paddingVertical: 12, borderRadius: 12, alignItems: "center" }}><Text style={{ color: "#334155", fontWeight: "800" }}>إلغاء</Text></Pressable>
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>

    </ScreenContainer>
  );
}

function QuickAction({
  icon,
  label,
  color,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.quickAction,
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={[styles.quickIcon, { backgroundColor: `${color}18` }]}>
        <MaterialIcons name={icon} size={21} color={color} />
</View>
      <Text style={styles.quickLabel}>{label}</Text>
    </Pressable>
  );
}

function SectionHeader({ title, action, onPressAction }: { title: string; action: string; onPressAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.seeAll}>{action}</Text>
    </View>
  );
}

function StatCard({
  label,
  value,
  icon,
  color,
  background,
}: {
  label: string;
  value: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  background: string;
}) {
  return (
    <View style={styles.statCard}>
      <View style={[styles.statIcon, { backgroundColor: background }]}>
        <MaterialIcons name={icon} size={18} color={color} />
      </View>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
    </View>
  );
}

function ReceiptLine({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.receiptLineRow}>
      <Text style={styles.receiptLineLabel}>{label}</Text>
      <Text style={styles.receiptLineValue}>{value}</Text>
    </View>
  );
}

function AccountDropdown({
  label,
  accounts,
  value,
  onChange,
}: {
  label: string;
  accounts: Account[];
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = accounts.find((account) => account.id === value);
  const { t, direction } = useAppLanguage();
  return (
    <View
      style={[
        styles.accountDropdownWrap,
        open && styles.accountDropdownWrapOpen,
      ]}
    >
      <Text
        style={[
          styles.inputLabel,
          { textAlign: direction === "rtl" ? "right" : "left" },
        ]}
      >
        {label}
      </Text>
      <Pressable
        style={styles.accountSelect}
        onPress={() => setOpen((current) => !current)}
      >
        <Text
          style={[
            selected
              ? styles.categorySelectValue
              : styles.categorySelectPlaceholder,
            { textAlign: direction === "rtl" ? "right" : "left" },
          ]}
        >
          {selected?.name || t("chooseAccount")}
        </Text>
        <MaterialIcons
          name={open ? "expand-less" : "expand-more"}
          size={20}
          color="#287B5B"
        />
      </Pressable>
      {open && (
        <View style={styles.accountDropdown}>
          {accounts.length === 0 ? (
            <View style={styles.accountEmpty}>
              <Text style={styles.accountEmptyTitle}>{t("noAccounts")}</Text>
              <Text style={styles.accountEmptyHint}>{t("addAccountHint")}</Text>
            </View>
          ) : (
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
              {accounts.map((account) => (
                <Pressable
                  key={account.id}
                  onPress={() => {
                    onChange(account.id);
                    setOpen(false);
                  }}
                  style={[
                    styles.accountOption,
                    value === account.id && styles.accountOptionActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.accountOptionText,
                      value === account.id && styles.accountOptionTextActive,
                    ]}
                  >
                    {account.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}

function TransactionModal({
  visible,
  kind,
  transactions = [], accounts,
  amount,
  title,
  details,
  category,
  categoryGroups,
  categorySuggestions,
  accountId,
  toAccountId,
  attachments,
  displayCurrency,
  exchangeRate,
  exchangeRates,
  setAmount,
  setTitle,
  setDetails,
  setCategory,
  setAccountId,
  setToAccountId,
  setAttachments, partyName = "", onChangePartyName, savedParties = [], changeReturnAmount = "", changeReturnCurrency = "LBP", onChangeReturnAmount, onChangeReturnCurrency,
  onClose,
  onSave,
}: {
  visible: boolean;
  kind: "income" | "expense" | "transfer";
  accounts: Account[];
  amount: string;
  title: string;
  details: string;
  category: string;
  categoryGroups: Record<string, string[]>;
  categorySuggestions: string[];
  accountId: string;
  toAccountId: string;
  attachments: Attachment[];
  displayCurrency: string;
  exchangeRate: number;
  exchangeRates: Record<string, number>;
  setAmount: (value: string) => void;
  setTitle: (value: string) => void;
  setDetails: (value: string) => void;
  setCategory: (value: string) => void;
  setAccountId: (value: string) => void;
  setToAccountId: (value: string) => void;
  setAttachments: (value: Attachment[]) => void;
  partyName?: string;
  onChangePartyName?: (v: string) => void;
  savedParties?: string[];
  changeReturnAmount?: string;
  changeReturnCurrency?: string;
  onChangeReturnAmount?: (v: string) => void;
  onChangeReturnCurrency?: (v: string) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const { accent: liveAccent } = useLiveTheme();
  const { t, direction } = useAppLanguage();
  const heading =
    kind === "income"
      ? t("income")
      : kind === "expense"
        ? t("expense")
        : t("transfer");
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [calculatorVisible, setCalculatorVisible] = useState(false);
  const [partyDropdownOpen, setPartyDropdownOpen] = useState(false);
  
  useEffect(() => { setPartyDropdownOpen(false); }, [visible, kind]);
  useEffect(() => {
    try {
      if (!visible || !String(amount || "").trim() || typeof setAccountId !== "function") return;
      const cur = String(displayCurrency || "USD").toUpperCase();
      const matched = (accounts || []).filter((a) => a && detectAccountCurrency(a).toUpperCase() === cur);
      if (matched.length > 0 && !matched.some((a) => a.id === accountId)) {
        setAccountId(matched[0].id);
      }
    } catch {}
  }, [amount, displayCurrency, visible]);
  const [categoryMenuVisible, setCategoryMenuVisible] = useState(false);
  const [modalCustomGroups, setModalCustomGroups] = useState<Record<string, string[]>>({});
  useEffect(() => {
    Promise.all([
      getAccountStorageItem(CATEGORY_GROUPS_STORAGE_KEY),
      AsyncStorage.getItem(CATEGORY_GROUPS_STORAGE_KEY),
      getAccountStorageItem(CATEGORY_STORAGE_KEY),
      AsyncStorage.getItem(CATEGORY_STORAGE_KEY),
    ]).then(([accG, globG, accC, globC]) => {
      const merged: Record<string, string[]> = {};
      for (const raw of [globG, accG]) {
        if (!raw) continue;
        try {
          const p = JSON.parse(raw);
          if (p && typeof p === "object" && !Array.isArray(p)) {
            for (const [k, v] of Object.entries(p)) {
              const main = canonicalCategory(String(k || "").trim());
              if (!main) continue;
              const subs = Array.isArray(v) ? v.map((s) => canonicalCategory(String(s || "").trim())).filter(Boolean) : [];
              merged[main] = Array.from(new Set([...(merged[main] || []), ...subs]));
            }
          }
        } catch {}
      }
      for (const raw of [globC, accC]) {
        if (!raw) continue;
        try {
          const p = JSON.parse(raw);
          if (Array.isArray(p)) {
            for (const item of p) {
              const name = canonicalCategory(String(item || "").trim());
              if (name && !merged[name]) merged[name] = [];
            }
          }
        } catch {}
      }
      setModalCustomGroups(merged);
    });
  }, []);
  const [calculatorValue, setCalculatorValue] = useState(amount || "");
  const [inputCurrency, setCurrency] = useState(displayCurrency);
  const [locationEnabled, setLocationEnabled] = useState(false);
  const inputUsdPerUnit =
    exchangeRates[inputCurrency] ?? DEFAULT_USD_PER_UNIT[inputCurrency] ?? 1;
  const targetUsdPerUnit = exchangeRates[displayCurrency] ?? exchangeRate;
  const convertedValue =
    ((Number(calculatorValue) || 0) * inputUsdPerUnit) / targetUsdPerUnit;
  const quickDescriptions =
    QUICK_DESCRIPTIONS[kind] ?? QUICK_DESCRIPTIONS.expense;
  const matchingCategories = category.trim()
    ? categorySuggestions
        .filter((item) =>
          item
            .toLocaleLowerCase()
            .includes(category.trim().toLocaleLowerCase()),
        )
        .slice(0, 12)
    : categorySuggestions.slice(0, 12);
  const mergedCategoryGroups: Record<string, string[]> = { ...modalCustomGroups };
  for (const [k, v] of Object.entries(categoryGroups)) {
    mergedCategoryGroups[k] = Array.from(new Set([...(mergedCategoryGroups[k] || []), ...v]));
  }
  const groupedCategoryOptions = Object.entries(mergedCategoryGroups)
    .map(([parent, children]) => ({
      parent,
      children: children.filter(
        (child) =>
          !category.trim() ||
          child
            .toLocaleLowerCase()
            .includes(category.trim().toLocaleLowerCase()) ||
          parent
            .toLocaleLowerCase()
            .includes(category.trim().toLocaleLowerCase()),
      ),
    }))
    /* show all categories in dropdown */;
  async function enableLocation() {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.granted) setLocationEnabled(true);
      else
        Alert.alert(
          "الموقع غير مفعّل",
          "اسمح للتطبيق بالوصول إلى الموقع حتى يحفظ مكان تسجيل العملية.",
        );
    } catch {
      Alert.alert(
        "تعذر تفعيل الموقع",
        "تحقق من إعدادات الموقع في الهاتف وحاول مرة أخرى.",
      );
    }
  }
  const [currencyPhotos, setCurrencyPhotos] = useState<string[]>([]);
  const [denomPickerState, setDenomPickerState] = useState<{ visible: boolean; serialText: string; detectedGuess: number; isReturn: boolean; curr: string }>({ visible: false, serialText: "", detectedGuess: 0, isReturn: false, curr: "USD" });
  const [returnPhotos, setReturnPhotos] = useState<string[]>([]);
  const [serialNumbersText, setSerialNumbersText] = useState<string>("");
  const [customQuickAmt, setCustomQuickAmt] = useState<string>("");
  const [expenseVaultPickerOpen, setExpenseVaultPickerOpen] = useState<boolean>(false);
  const [internalZoomUri, setInternalZoomUri] = useState<string | null>(null);
  const [scanningSerials, setScanningSerials] = useState<boolean>(false);
  const [detectedPhotoAmount, setDetectedPhotoAmount] = useState<number>(0);
  const [detectedPhotoCurrency, setDetectedPhotoCurrency] = useState<string>("");
  async function processBanknoteSource(useGallery: boolean, isReturnNote = false) {
    try {
      if (!useGallery) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return Alert.alert("صلاحية الكاميرا", "يرجى السماح بالوصول إلى الكاميرا.");
      }
      const result = useGallery ? await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.35, base64: true }) : await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], allowsEditing: false, quality: 0.35, base64: true });
      if (result.canceled || !result.assets?.[0]) return;
      let asset: any = result.assets[0];
      if (asset && asset.uri) {
        try {
          const actions: any[] = [];
          if (asset.height && asset.width && asset.height > asset.width) {
            actions.push({ rotate: -90 });
          }
          actions.push({ resize: { width: 1100 } });
          const resized = await ImageManipulator.manipulateAsync(
            asset.uri,
            actions,
            { compress: 0.75, format: ImageManipulator.SaveFormat.JPEG, base64: true }
          );
          if (resized && resized.uri) {
            asset = Object.assign({}, asset, { uri: resized.uri, base64: resized.base64 || asset.base64, mimeType: "image/jpeg" });
          }
        } catch {}
      }
      let savedUri = asset.uri;
      try { if (FileSystem.documentDirectory) { const dest = FileSystem.documentDirectory + (isReturnNote ? "return_" : "banknote_") + Date.now() + ".jpg"; await FileSystem.copyAsync({ from: asset.uri, to: dest }); savedUri = dest; } } catch {}
      let photoAccepted = false;
      let imgBase64 = asset.base64;
    if (!imgBase64 && savedUri) {
      try { imgBase64 = await FileSystem.readAsStringAsync(savedUri, { encoding: "base64" }); } catch {}
    }
    if (!imgBase64) { Alert.alert("تنبيه", "تعذّر قراءة الصورة بعد القص، حاول مجدداً."); return; }
      setScanningSerials(true);
      try {
        const runOcr = async (eng: string, ms: number) => {
          const fd = new FormData(); fd.append("base64Image", "data:" + (asset.mimeType || "image/jpeg") + ";base64," + imgBase64); fd.append("language", "eng"); fd.append("isOverlayRequired", "true"); fd.append("OCREngine", eng); fd.append("scale", "true"); fd.append("detectOrientation", "true");
          const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), ms);
          try { const r = await fetch("https://" + "api." + "ocr.space/parse/image", { method: "POST", headers: { apikey: "helloworld" }, body: fd, signal: ctrl.signal }); return await r.json(); } finally { clearTimeout(t); }
        };
        let ocrJson = await runOcr("2", 28000).catch(() => null);
        if (!ocrJson?.ParsedResults?.[0]?.ParsedText) ocrJson = await runOcr("1", 20000);
        const arMap: Record<string, string> = { "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9" };
        const rawText = String(ocrJson?.ParsedResults?.[0]?.ParsedText || "").replace(/[٠-٩]/g, (d) => arMap[d] || d);
        if (!rawText.trim()) { const errDetail = Array.isArray(ocrJson?.ErrorMessage) ? ocrJson.ErrorMessage.join(" ") : String(ocrJson?.ErrorMessage || ocrJson?.ErrorDetails || ""); Alert.alert("تنبيه الماسح", errDetail ? ("سبب فشل القراءة: " + errDetail) : "لم يتمكن الماسح من قراءة نص واضح، تأكد من وضوح الرقم التسلسلي والإنترنت."); return; }
    const fixDigits = (s: string) => s.replace(/[OQ]/gi, "0").replace(/[Il|]/g, "1").replace(/S/gi, "5").replace(/B/gi, "8");
    const normLines = rawText.split(/\r?\n/).map((ln) => ln.trim()).filter(Boolean);
    const usdM: string[] = [];
    const eurM: string[] = [];
    const lbpM: string[] = [];
    for (const ln of normLines) {
      // 1. الدولار الأمريكي (حرف أو حرفان + 7-9 أرقام + حرف اختياري)
      const uMatches = ln.match(/[A-Z]{1,2}[\s\-]*[0-9OQILSB]{7,9}[\s\-]*[A-Z]?/gi) || [];
      for (const rawM of uMatches) {
        const clean = rawM.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const pref = clean.match(/^[A-Z]{1,2}/)?.[0] || "";
        const suf = clean.slice(pref.length).match(/[A-Z]$/)?.[0] || "";
        const mid = fixDigits(clean.slice(pref.length, clean.length - suf.length));
        if (/^\d{7,9}$/.test(mid) && pref) usdM.push(pref + mid + suf);
      }
      // 2. اليورو (حرف أو حرفان + 9-11 رقماً)
      const eMatches = ln.match(/(?:^|[^A-Z0-9])([A-Z]{1,2}[\s\-]*[0-9OQIlSB]{9,11})(?=$|[^A-Z0-9])/gi) || [];
      for (const rawM of eMatches) {
        const clean = rawM.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const pref = clean.match(/^[A-Z]{1,2}/)?.[0] || "";
        const mid = fixDigits(clean.slice(pref.length));
        if (/^\d{9,11}$/.test(mid) && pref) eurM.push(pref + mid);
      }
      // 3. الليرة اللبنانية وبقية العملات (حرف عربي أو لاتيني قبل أو بعد 7-10 أرقام)
      const lMatches = ln.match(/(?:^|[^A-Z0-9\u0621-\u064A])([A-Z\u0621-\u064A]{0,2}[\s\-]*[0-9OQIlSB]{7,10}[\s\-]*[A-Z\u0621-\u064A]?)(?=$|[^A-Z0-9\u0621-\u064A])/gi) || [];
      for (const rawM of lMatches) {
        const clean = rawM.replace(/[\s\-]+/g, "");
        const pref = clean.match(/^[A-Z\u0621-\u064A]{1,2}/i)?.[0]?.toUpperCase() || "";
        const suf = !pref ? (clean.match(/[A-Z\u0621-\u064A]$/i)?.[0]?.toUpperCase() || "") : "";
        const numPart = clean.slice(pref.length, clean.length - suf.length);
        const mid = fixDigits(numPart);
        if (/^\d{7,10}$/.test(mid)) lbpM.push(pref + mid + suf);
      }
    }
    const up = rawText.toUpperCase();
    const combined = Array.from(new Set([...usdM, ...eurM, ...lbpM].map((x) => x.replace(/\s+/g, " ").trim().replace(/^8(\d{9})$/, "B$1")).filter((x) => !/^\d{1,3}(,\d{3})*$/.test(x) && !/^(100000|50000|20000|10000|5000|1000)$/.test(x)).filter((x, _, arr) => !(/^\d{8,10}$/.test(x) && arr.some((o) => new RegExp("^[A-Z]{1,2}\\s?" + x + "[A-Z*]?$").test(o))))));
        const resNote = analyzeBanknotes(up, combined);
              const existingUpper = String(serialNumbersText || "").toUpperCase();
              const filteredCross = resNote.dedup.filter((sn) => {
                const dg = String(sn || "").replace(/\D/g, "");
                return !(dg.length >= 7 && existingUpper.includes(dg));
              });
              if (resNote.dedup.length > 0 && filteredCross.length === 0) {
                setScanningSerials(false);
                Alert.alert("تنبيه التكرار", "هذا الرقم التسلسلي مسجل مسبقاً في نفس السند (لا يمكن تسجيل نفس الورقة كمقبوض ومرتجع معاً).");
                return;
              }
              resNote.dedup = filteredCross;
              
              const curr = resNote.curr;
              combined.length = 0;
              combined.push(...resNote.dedup);
              const singleDenom = resNote.singleDenom;
              const estTotal = resNote.estTotal;
              const prefixType = isReturnNote ? "RET" : "MAIN";
        const boxAccObj = accounts.find((a) => a.id === accountId);
        const targetVaultCurr = String(
    curr || (isReturnNote ? changeReturnCurrency : (inputCurrency || displayCurrency)) || (boxAccObj ? detectAccountCurrency(boxAccObj) : "USD")
  ).toUpperCase();

  const totalEnteredNow = Number(estTotal || singleDenom || 0) || (isReturnNote
    ? (Number(String(changeReturnAmount || "").replace(/[^0-9.]/g, "")) || 0)
    : (Number(String(amount || calculatorValue || "").replace(/[^0-9.]/g, "")) || 0));

  const serialListForVault = combined.length > 0 ? combined : new Array("SN-" + Date.now());
        const perNoteDenom = serialListForVault.length > 0 && totalEnteredNow > 0
          ? Math.round((totalEnteredNow / serialListForVault.length) * 100) / 100
          : Number(singleDenom || estTotal || 0);
        const newVaultAtts = serialListForVault.map((sn) => ({
          type: "image",
          uri: savedUri,
          name: "VAULT|" + prefixType + "|" + targetVaultCurr + "|" + perNoteDenom + "|" + sn,
        }));

        if (isReturnNote) {
          setReturnPhotos((prev) => prev.concat(savedUri));
          setAttachments((prev) => prev.concat(newVaultAtts));
          photoAccepted = true;
          if (estTotal > 0) {
            const prevR = Number(String(changeReturnAmount || "").replace(/[^0-9.]/g, "")) || 0;
            if (typeof onChangeReturnAmount === "function") onChangeReturnAmount(String(prevR + estTotal));
            if (typeof onChangeReturnCurrency === "function") onChangeReturnCurrency(targetVaultCurr);
          }
        } else {
          setCurrencyPhotos((prev) => prev.concat(savedUri));
          setAttachments((prev) => prev.concat(newVaultAtts));
          photoAccepted = true;
          if (estTotal > 0) {
            const prevA = Number(String(amount || calculatorValue || "").replace(/[^0-9.]/g, "")) || 0;
            const nextA = prevA + estTotal;
            setAmount(String(nextA));
            if (typeof setCalculatorValue === "function") setCalculatorValue(String(nextA));
            if (typeof setInputCurrency === "function") setInputCurrency(targetVaultCurr);
          }
          setDenomPickerState({ visible: false, serialText: combined.join(", "), detectedGuess: 0, isReturn: false, curr: targetVaultCurr });
        }
        const boxObj = accounts.find((a) => a.id === accountId);
        const boxCurr = boxObj ? detectAccountCurrency(boxObj).toUpperCase() : "";
        const warn = curr && boxCurr && curr !== boxCurr ? `\n⛔ تنبيه: الصورة (${curr}) والصندوق (${boxCurr})!` : "";
        if (combined.length > 0) {
          setSerialNumbersText((prev) => {
            const ex = prev.trim() ? prev.trim().split("\n").filter(Boolean) : [];
            const nw = combined.map((sn) => (isReturnNote ? `↩️ مرتجع: ${sn}` : sn)).join("\n");
            const mg = ex.length > 0 ? ex.join("\n") + "\n" + nw : nw;
            setDetails((d) => { const c = String(d || "").replace(/\n?الأرقام التسلسلية:[\s\S]*$/, "").trim(); return c ? c + "\nالأرقام التسلسلية:\n" + mg : "الأرقام التسلسلية:\n" + mg; });
            return mg;
          });
          Alert.alert(warn ? "⛔ اختلاف العملة" : isReturnNote ? "تم رصد المرتجع وطرحه" : "تم استخراج الأرقام", `تم رصد ${combined.length} رقم تسلسلي${estTotal > 0 ? ` (القيمة: ${estTotal.toLocaleString()})` : ""}.${warn}`);
        } else Alert.alert("ملاحظة", "تم حفظ الصورة" + (estTotal > 0 ? ` بقيمة ${estTotal.toLocaleString()}` : "") + "." + warn);
      } catch (ocrErr: any) {
      if (!photoAccepted) { if (isReturnNote) setReturnPhotos((prev) => [...prev, savedUri]); else setCurrencyPhotos((prev) => [...prev, savedUri]); setAttachments((prev) => [...prev, { type: "image", uri: savedUri, name: isReturnNote ? "صورة عملة مرتجعة" : "صورة عملة ورقية" }]); }
        Alert.alert("تنبيه الماسح", "تم إرفاق الصورة، لكن تعذّر استخراج التسلسلي: " + String(ocrErr?.message || "يرجى تقريب الكاميرا على الرقم التسلسلي"));
      } finally { setScanningSerials(false); }
    } catch (e: any) { Alert.alert("خطأ", e?.message || "تعذر فتح الكاميرا"); }
  }
  function scanCurrencySerials() {
    Alert.alert("تصوير أو اختيار عملة", "اختر الطريقة:", [{ text: "إلغاء", style: "cancel" }, { text: "🖼️ من المعرض", onPress: () => processBanknoteSource(true, false) }, { text: "📷 الكاميرا", onPress: () => processBanknoteSource(false, false) }]);
  }

  async function addImage() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });
    if (!result.canceled && result.assets[0])
      setAttachments([
        ...attachments,
        { type: "image", uri: result.assets[0].uri, name: "صورة مرفقة" },
      ]);
  }
  async function addFile() {
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
    });
    if (!result.canceled && result.assets[0])
      setAttachments([
        ...attachments,
        {
          type: "file",
          uri: result.assets[0].uri,
          name: result.assets[0].name,
        },
      ]);
  }
  async function toggleRecording() {
    if (recording) {
      await recorder.stop();
      if (recorder.uri)
        setAttachments([
          ...attachments,
          { type: "audio", uri: recorder.uri, name: "تسجيل صوتي" },
        ]);
      setRecording(false);
      return;
    }
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        "إذن التسجيل مطلوب",
        "اسمح للتطبيق باستخدام الميكروفون لإرفاق تسجيل صوتي.",
      );
      return;
    }
    await recorder.prepareToRecordAsync();
    recorder.record();
    setRecording(true);
  }
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.modalBackdrop}
      >
        <View style={styles.formSheet}>
          <View style={styles.sheetHandle} />
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 85 }}>
          <View style={styles.receiptHeader}>
            <Text style={styles.sheetTitle}>{heading}</Text>
            <Pressable onPress={onClose}>
              <MaterialIcons name="close" size={23} color="#6A7770" />
            </Pressable>
          </View>
          <View style={styles.amountLabelRow}>
            <Text style={styles.inputLabel}>المبلغ</Text>
            <Pressable
              style={styles.calculatorButton}
              onPress={() => {
                setCalculatorValue(amount);
                setCurrency(displayCurrency);
                setCalculatorVisible(true);
              }}
            >
              <MaterialIcons name="calculate" size={17} color="#287B5B" />
              <Text style={styles.calculatorButtonText}>آلة حاسبة</Text>
            </Pressable>
          </View>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1.5, borderColor: "#287B5B", paddingHorizontal: 12 }}>
                  <TextInput
                    value={amount}
                    onChangeText={setAmount}
                    keyboardType="decimal-pad"
                    placeholder={inputCurrency === "LBP" ? "100,000" : "0.00"}
                    placeholderTextColor="#A7B1AA"
                    style={[styles.amountInput, { flex: 1, borderWidth: 0, backgroundColor: "transparent" }]}
                    textAlign="right"
                    autoFocus
                  />
                  <View style={{ backgroundColor: "#E8F4EE", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, marginLeft: 6 }}>
                    <Text style={{ fontWeight: "900", fontSize: 17, color: "#1F7A54" }}>
                      {inputCurrency === "USD" ? "$" : inputCurrency === "LBP" ? "ل.ل" : inputCurrency === "EUR" ? "€" : inputCurrency === "GBP" ? "£" : inputCurrency}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, marginTop: 8, marginBottom: 6 }}>
                  {["USD", "LBP", "EUR", "GBP", "SAR", "AED"].map((cur) => (
                    <Pressable
                      key={cur}
                      onPress={() => {
                        try {
    setCurrency(cur);
    const matched = (accounts || []).filter((a) => detectAccountCurrency(a).toUpperCase() === cur);
    if (matched.length > 0) setAccountId(matched[0].id);
    else setAccountId("");
  } catch {}
                      }}
                      style={{
                        paddingVertical: 6,
                        paddingHorizontal: 11,
                        borderRadius: 10,
                        backgroundColor: inputCurrency === cur ? "#1F7A54" : "#EEF4F1",
                      }}
                    >
                      <Text style={{ color: inputCurrency === cur ? "#FFF" : "#1A2E25", fontWeight: "800", fontSize: 12 }}>
                        {cur === "USD" ? "$ دولار" : cur === "LBP" ? "ل.ل لبناني" : cur === "EUR" ? "€ يورو" : cur === "GBP" ? "£ باوند" : cur}
                      </Text>
                    </Pressable>
                  ))}
                </View>
          {(kind === "expense" || kind === "income") && (
              <>
                <Text style={styles.inputLabel}>{kind === "expense" ? "المستلم" : "جهة الدفع"}</Text>
                <TextInput
                  value={partyName}
                  onChangeText={onChangePartyName}
                  onFocus={() => setPartyDropdownOpen(true)} placeholder={kind === "expense" ? "أدخل أو اختر اسم المستلم..." : "أدخل أو اختر اسم جهة الدفع..."}
                  placeholderTextColor="#90A4AE"
                  style={styles.input}
                  textAlign="right"
                />
              </>
            )}
            {(kind === "expense" || kind === "income") && (
              <View style={{ marginTop: 6, marginBottom: 8, padding: 10, borderRadius: 12, backgroundColor: "#F8FAFC", borderWidth: 1, borderColor: "#CBD5E1" }}>
                {(partyDropdownOpen || savedParties.length > 0) && savedParties.length > 0 && (
                  <View style={{ marginTop: 4, marginBottom: 6 }}>
                    <Pressable onPress={() => setPartyDropdownOpen((v) => !v)} style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingVertical: 5, paddingHorizontal: 10, backgroundColor: "#EFF6FF", borderRadius: 8, borderWidth: 1, borderColor: "#BFDBFE" }}>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: "#1D4ED8" }}>{partyDropdownOpen ? "إخفاء القائمة المحفوظة ▲" : `اختر من القائمة المحفوظة (${savedParties.length}) ▼`}</Text>
                    </Pressable>
                    {partyDropdownOpen && (
                      <View style={{ maxHeight: 140, marginTop: 4, borderRadius: 10, borderWidth: 1, borderColor: "#CBD5E1", backgroundColor: "#FFFFFF", overflow: "hidden" }}>
                        <ScrollView nestedScrollEnabled>
                          {savedParties.map((item, i) => (
                            <Pressable key={i} onPress={() => { onChangePartyName && onChangePartyName(item); setPartyDropdownOpen(false); }} style={{ paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: i < savedParties.length - 1 ? 1 : 0, borderBottomColor: "#F1F5F9" }}>
                              <Text style={{ textAlign: "right", fontSize: 13, fontWeight: "600", color: "#0F172A" }}>{item}</Text>
                            </Pressable>
                          ))}
                        
                      </ScrollView>
                      </View>
                    )}
                  </View>
                )}
                <Text style={styles.inputLabel}>{kind === "expense" ? "الباقي المرتجع لك (اختياري)" : "الباقي المرتجع للزبون (اختياري)"}</Text>
                <View style={{ flexDirection: "row", gap: 6, marginBottom: 6, justifyContent: "flex-end" }}>
                  {["LBP", "USD", "EUR"].map((c) => (
                    <Pressable key={c} onPress={() => onChangeReturnCurrency && onChangeReturnCurrency(c)} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, backgroundColor: changeReturnCurrency === c ? "#1D4ED8" : "#E2E8F0" }}>
                      <Text style={{ fontSize: 12, fontWeight: "700", color: changeReturnCurrency === c ? "#FFF" : "#1E293B" }}>{c}</Text>
                    </Pressable>
                  ))}
                </View>
                <TextInput
                  value={changeReturnAmount}
                  onChangeText={onChangeReturnAmount}
                  keyboardType="decimal-pad"
                  placeholder="مثال: 100000"
                  placeholderTextColor="#90A4AE"
                  style={styles.input}
                  textAlign="right"
                />
                  <Pressable
                    onPress={() => {
                      Alert.alert("تصوير عملة المرتجع", "اختر طريقة إدخال صورة المال المرتجع:", [
                        { text: "إلغاء", style: "cancel" },
                        { text: "🖼️ من المعرض", onPress: () => processBanknoteSource(true, true) },
                        { text: "📷 الكاميرا", onPress: () => processBanknoteSource(false, true) },
                      ]);
                    }}
                    style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 6, backgroundColor: "#EEF6FF", borderWidth: 1, borderColor: "#93C5FD", borderRadius: 10, paddingVertical: 9, marginTop: 4 }}
                  >
                    <MaterialIcons name="photo-camera" size={18} color="#1D4ED8" />
                    <Text style={{ fontSize: 12, fontWeight: "800", color: "#1D4ED8" }}>💵 تصوير عملة المرتجع واستخراج التسلسلي</Text>
                  </Pressable>
                  {(() => {
                    const grossAmt = Number(String(amount || "").replace(/[^0-9.]/g, "")) || 0;
                    const retAmtNum = Number(String(changeReturnAmount || "").replace(/[^0-9.]/g, "")) || 0;
                    if (grossAmt <= 0 && retAmtNum <= 0) return null;
                    const selAccObj = (accounts || []).find((a) => String(a.id) === String(accountId));
                    const mainCur = String(inputCurrency || displayCurrency || (selAccObj ? detectAccountCurrency(selAccObj) : "USD") || "USD").toUpperCase();
                    const retCur = String(changeReturnCurrency || "LBP").toUpperCase();
                    const sameCur = mainCur === retCur;
                    const rawLbp = Number(exchangeRates?.LBP || (Number(exchangeRate) > 100 ? exchangeRate : (Number(exchangeRate) > 0 ? 1 / Number(exchangeRate) : 89500))) || 89500;
                    const lbpPerUsd = rawLbp > 100 ? rawLbp : 89500;
                    let customerNet = grossAmt;
                    if (retAmtNum > 0) {
                      if (sameCur) customerNet = grossAmt - retAmtNum;
                      else if (mainCur === "USD" && retCur === "LBP") customerNet = grossAmt - retAmtNum / lbpPerUsd;
                      else if (mainCur === "LBP" && retCur === "USD") customerNet = grossAmt - retAmtNum * lbpPerUsd;
                    }
                    const fmtNum = (n: number) => Math.abs(n) >= 1000 ? Math.round(n).toLocaleString("en-US") : n.toFixed(2).replace(/\.00$/, "");
                    return (
                      <View style={{ marginTop: 10, padding: 12, backgroundColor: "#ECFDF5", borderRadius: 12, borderWidth: 1, borderColor: "#6EE7B7" }}>
                        <Text style={{ fontSize: 13, fontWeight: "900", color: "#065F46", textAlign: "right", marginBottom: 6 }}>ملخص حركة الصناديق والتوتال:</Text>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: "#047857", textAlign: "right" }}>
                      • {kind === "expense" ? "يُخصم من" : "يُضاف إلى"} صندوق {mainCur}: {kind === "expense" ? "-" : "+"}{fmtNum(grossAmt)} {mainCur}
                    </Text>
                    {retAmtNum > 0 ? (
                      <>
                        <Text style={{ fontSize: 13, fontWeight: "800", color: kind === "expense" ? "#047857" : "#B91C1C", textAlign: "right", marginTop: 4 }}>
                          • {kind === "expense" ? "يُضاف إلى" : "يُخصم من"} صندوق {retCur}: {kind === "expense" ? "+" : "-"}{fmtNum(retAmtNum)} {retCur}
                        </Text>
                        <View style={{ height: 1, backgroundColor: "#A7F3D0", marginVertical: 6 }} />
                        <Text style={{ fontSize: 13, fontWeight: "900", color: "#064E3B", textAlign: "right" }}>
                          • صافي قيمة العملية مع الزبون: {fmtNum(customerNet)} {mainCur}
                        </Text>
                      </>
                    ) : null}
                  </View>
                );
              })()}
              </View>
            )}
            <Text style={styles.inputLabel}>البيان</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="مثال: فاتورة الكهرباء"
            placeholderTextColor="#A7B1AA"
            style={styles.textInput}
            textAlign="right"
          />
          <DescriptionPresetsDropdown
                value={title}
                options={quickDescriptions}
                onSelect={(label) => {
                  setTitle(label);
                  try {
                    const matched = Array.isArray(transactions)
                      ? transactions.find((tx) => tx && typeof tx.title === "string" && tx.title.trim() === label.trim() && tx.category)
                      : null;
                    if (matched && matched.category) setCategory(matched.category);
                  } catch {}
                }}
              />
          <AccountDropdown
            label={kind === "transfer" ? t("fromAccount") : t("account")}
            accounts={kind === "transfer" ? accounts : accounts.filter((a) => detectAccountCurrency(a) === String(inputCurrency || "USD").toUpperCase())}
              value={accountId}
              onChange={setAccountId}
          />
          {kind === "transfer" && (
            <AccountDropdown
              label={t("toAccount")}
              accounts={accounts.filter((account) => account.id !== accountId)}
              value={toAccountId}
              onChange={setToAccountId}
            />
          )}
          <Text style={styles.inputLabel}>التصنيف والتفاصيل *</Text>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", marginBottom: 8 }}>
            <TextInput
              value={category}
              onChangeText={(txt) => {
                setCategory(txt);
                setCategoryMenuVisible(true);
              }}
              onFocus={() => setCategoryMenuVisible(true)}
              placeholder="اكتب اسم التصنيف للبحث المباشر..."
              placeholderTextColor="#8B9A8E"
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              textAlign="right"
            />
            {category.trim().length > 0 && (
              <Pressable
                onPress={() => {
                  setCategory("");
                  setCategoryMenuVisible(true);
                }}
                style={{ paddingHorizontal: 10, paddingVertical: 8 }}
              >
                <Text style={{ color: "#C62828", fontWeight: "700", fontSize: 16 }}>✕</Text>
              </Pressable>
            )}
          </View>
          <Pressable
            style={[
              styles.categorySelect,
              !category.trim() && styles.categorySelectRequired,
            ]}
            onPress={() => setCategoryMenuVisible((value) => !value)}
          >
            <Text
              style={
                category.trim()
                  ? styles.categorySelectValue
                  : styles.categorySelectPlaceholder
              }
            >
              {category.trim() || "اختر التصنيف من القائمة"}
            </Text>
            <MaterialIcons
              name={categoryMenuVisible ? "expand-less" : "expand-more"}
              size={20}
              color="#287B5B"
            />
          </Pressable>
          {categoryMenuVisible && (
            <View style={styles.categoryDropdown}>
              <Text style={styles.categoryDropdownTitle}>
                اختر التصنيف الرئيسي أو الفرعي
              </Text>
              <ScrollView
                style={styles.categoryDropdownScroll}
                nestedScrollEnabled
              >
                {groupedCategoryOptions.map((group) => (
                  <View key={group.parent}>
                    <Pressable
                      onPress={() => {
                        setCategory(group.parent);
                        setCategoryMenuVisible(false);
                      }}
                      style={styles.categoryParentOption}
                    >
                      <Text style={styles.categoryParentText}>
                        {group.parent}
                      </Text>
                      <Text style={styles.categoryParentHint}>رئيسي</Text>
                    </Pressable>
                    {group.children.map((item) => (
                      <Pressable
                        key={item}
                        onPress={() => {
                          setCategory(item);
                          setCategoryMenuVisible(false);
                        }}
                        style={styles.categoryChildOption}
                      >
                        <Text style={styles.categoryChildText}>{item}</Text>
                      </Pressable>
                    ))}
                  </View>
                ))}
                {matchingCategories
                  .filter((item) => !DEFAULT_CATEGORIES.includes(item))
                  .map((item) => (
                    <Pressable
                      key={item}
                      onPress={() => {
                        setCategory(item);
                        setCategoryMenuVisible(false);
                      }}
                      style={styles.categoryChildOption}
                    >
                      <Text style={styles.categoryChildText}>
                        {item} · محفوظ سابقًا
                      </Text>
                    </Pressable>
                  ))}
              </ScrollView>
            </View>
          )}
          <TextInput
            value={category}
            onChangeText={(txt) => { setCategory(txt); if (txt.trim().length > 0) setCategoryMenuVisible(true); }}
            placeholder="أو اكتب تصنيفًا جديدًا"
            placeholderTextColor="#A7B1AA"
            style={styles.textInput}
            textAlign="right"
          />
          <Text style={styles.categorySuggestionHint}>
            التصنيف إلزامي، ويمكنك اختيار اقتراح محفوظ أو كتابة تصنيف جديد
          </Text>
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="ملاحظات اختيارية"
            placeholderTextColor="#A7B1AA"
            style={[styles.textInput, styles.detailsInput]}
            textAlign="right"
            multiline
          />
          <Pressable
            style={[
              styles.locationButton,
              locationEnabled && styles.locationButtonActive,
            ]}
            onPress={enableLocation}
          >
            <MaterialIcons
              name={locationEnabled ? "location-on" : "location-off"}
              size={18}
              color={locationEnabled ? "#287B5B" : "#68766E"}
            />
            <Text style={styles.locationButtonText}>
              {locationEnabled
                ? "الموقع مفعّل وسيُحفظ مع العملية"
                : "تفعيل الموقع الجغرافي"}
            </Text>
          </Pressable>
          <Text style={styles.inputLabel}>المرفقات</Text>
          {kind === "expense" ? (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setExpenseVaultPickerOpen((v) => !v)} style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#FEF2F2", borderWidth: 1.5, borderColor: "#DC2626", borderRadius: 12, paddingVertical: 12 }}>
        <MaterialIcons name="account-balance-wallet" size={20} color="#DC2626" />
        <Text style={{ fontSize: 13, fontWeight: "900", color: "#991B1B" }}>💰 فتح أرشيف الصندوق لاختيار العملات المدفوعة</Text>
      </Pressable>
      {expenseVaultPickerOpen && (() => {
        const safeAllTxs = (typeof transactions !== "undefined" && Array.isArray(transactions)) ? transactions : new Array();
        const boxTxs = safeAllTxs.filter((t) => String(t.accountId) === String(accountId) || (t.type === "transfer" && String(t.toAccountId) === String(accountId))).sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
        const inBoxMap = new Map<string, { serial: string; denom: number; currency: string; uri: string }>();
                          const paidSerials = new Set<string>();
                          for (const t of boxTxs) {
                            const isInTx = t.type === "income" || (t.type === "transfer" && String(t.toAccountId) === String(accountId));
                            if (!isInTx) {
                              for (const a of (Array.isArray(t.attachments) ? t.attachments : new Array())) {
                                const nm = String(a?.name || "");
                                if (nm.startsWith("VAULT|")) {
                                  const sn = (nm.split("|")[4] || "").trim().toUpperCase();
                                  if (sn) paidSerials.add(sn);
                                }
                              }
                            }
                          }
                          for (const t of boxTxs) {
                            const isInTx = t.type === "income" || (t.type === "transfer" && String(t.toAccountId) === String(accountId));
                            if (!isInTx) continue;
                            for (const a of (Array.isArray(t.attachments) ? t.attachments : new Array())) {
                              const nm = String(a?.name || "");
                              if (nm.startsWith("VAULT|")) {
                                const p = nm.split("|");
                                const c = (p[2] || "USD").toUpperCase();
                                const d = Number(p[3] || 0);
                                const sn = (p[4] || "").trim().toUpperCase();
                                if (sn && !paidSerials.has(sn)) {
                                  inBoxMap.set(c + "_" + sn, { serial: sn, denom: d, currency: c, uri: typeof a.uri === "string" ? a.uri : "" });
                                }
                              }
                            }
                          }
                          const notesList = Array.from(inBoxMap.values());
                          const selectedSet = new Set(String(serialNumbersText || "").split(/[\s,\n]+/).map((s) => s.trim().toUpperCase()).filter(Boolean));
                                  return (
          <View style={{ backgroundColor: "#FFF", borderWidth: 1.5, borderColor: "#DC2626", borderRadius: 12, padding: 10 }}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <Text style={{ fontSize: 12, fontWeight: "900", color: "#991B1B" }}>أرشيف الصندوق ({notesList.length})</Text>
              <Pressable onPress={() => setExpenseVaultPickerOpen(false)} style={{ backgroundColor: "#1E6F50", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}><Text style={{ color: "#FFF", fontSize: 11, fontWeight: "800" }}>✓ تم</Text></Pressable>
            </View>
            {notesList.length === 0 ? <Text style={{ fontSize: 12, color: "#6B7280", textAlign: "center" }}>الصندوق فارغ من الأوراق المسجلة.</Text> : (
              <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8 }}>
                {notesList.map((n) => {
                  const active = selectedSet.has(n.serial);
                  return (
                    <Pressable key={"vn-" + n.currency + "-" + n.serial} onPress={() => {
                      const next = new Set(selectedSet);
                      if (active) next.delete(n.serial); else next.add(n.serial);
                      setSerialNumbersText(Array.from(next).join("\n"));
                      const tag = "VAULT|MAIN|" + n.currency + "|" + n.denom + "|" + n.serial;
                                        const noteVal = Number(n.denom || 0);
                                        if (!active) {
                                          setAttachments((p) => p.some((a) => String(a?.name || "") === tag) ? p : p.concat({ type: "image", uri: n.uri || "", name: tag }));
                                          if (n.uri) setCurrencyPhotos((p) => p.includes(n.uri) ? p : p.concat(n.uri));
                                          if (noteVal > 0) {
                                            setAmount((prev) => {
                                              const cur = Number(String(prev || "").replace(/[^0-9.]/g, "")) || 0;
                                              return String(cur + noteVal);
                                            });
                                          }
                                        } else {
                                          setAttachments((p) => p.filter((a) => String(a?.name || "") !== tag));
                                          if (n.uri) setCurrencyPhotos((p) => p.filter((u) => u !== n.uri));
                                          if (noteVal > 0) {
                                            setAmount((prev) => {
                                              const cur = Number(String(prev || "").replace(/[^0-9.]/g, "")) || 0;
                                              const rem = Math.max(0, cur - noteVal);
                                              return rem > 0 ? String(rem) : "";
                                            });
                                          }
                                        }
                                      }} style={{ backgroundColor: active ? "#DC2626" : "#F9FAFB", borderWidth: 1.5, borderColor: active ? "#7F1D1D" : "#D1D5DB", borderRadius: 10, padding: 6, alignItems: "center", width: "47%" }}>
                      {n.uri ? (
                        <View style={{ width: "100%", marginBottom: 4 }}>
                          <Image source={{ uri: n.uri }} style={{ width: "100%", height: 54, borderRadius: 6 }} resizeMode="cover" />
                          <Pressable
                            onPress={(e) => {
                              if (e && typeof e.stopPropagation === "function") e.stopPropagation();
                              setInternalZoomUri(n.uri);
                            }}
                            style={{ marginTop: 4, backgroundColor: "#1F2937", borderRadius: 6, paddingVertical: 4, alignItems: "center" }}
                          >
                            <Text style={{ color: "#FFF", fontSize: 10, fontWeight: "800" }}>🔍 تكبير الصورة</Text>
                          </Pressable>
                        </View>
                      ) : null}
                      <Text style={{ color: active ? "#FFF" : "#111827", fontSize: 11, fontWeight: "900" }}>{n.denom > 0 ? n.denom.toLocaleString() + " " + n.currency : n.currency}</Text>
                      <Text style={{ color: active ? "#FEE2E2" : "#B91C1C", fontSize: 10, fontWeight: "800" }}>#{n.serial} {active ? "✓" : ""}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })()}
    </View>
  ) : (<Pressable onPress={scanCurrencySerials} disabled={scanningSerials} style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: "#EEF6F3", borderWidth: 1.5, borderColor: "#0D7A5F", borderRadius: 12, paddingVertical: 11, marginBottom: 10 }}>
            <MaterialIcons name="photo-camera" size={20} color="#0D7A5F" />
            <Text style={{ color: "#0D7A5F", fontWeight: "800", fontSize: 14 }}>{scanningSerials ? "جاري قراءة الأرقام التسلسلية..." : "💵 تصوير عملة واستخراج التسلسلي"}</Text>
          </Pressable>)}
          {(currencyPhotos.length > 0 || serialNumbersText.trim().length > 0) && (
            <View style={{ backgroundColor: "#F8FBFA", borderRadius: 12, padding: 10, marginBottom: 10, borderWidth: 1, borderColor: "#D5E8E0" }}>
              {currencyPhotos.length > 0 && (
                <View style={{ marginBottom: 8 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 6 }}>
                    📸 صور العملات الملتقطة ({currencyPhotos.length}) — يمكنك التصوير مجدداً لإضافة المزيد:
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", gap: 8 }}>
                    {currencyPhotos.map((uri, idx) => (
                      <View key={"cphoto-" + idx} style={{ position: "relative" }}>
                        <Image source={{ uri }} style={{ width: 96, height: 76, borderRadius: 10, borderWidth: 1, borderColor: "#CFE4DC" }} resizeMode="contain" />
                        <Pressable
                          onPress={() => {
                            setCurrencyPhotos((prev) => prev.filter((_, i) => i !== idx));
                            setAttachments((prev) => prev.filter((att) => att.uri !== uri));
                          }}
                          style={{ position: "absolute", top: 4, left: 4, backgroundColor: "rgba(198,40,40,0.88)", width: 20, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" }}
                        >
                          <Text style={{ color: "#FFF", fontSize: 11, fontWeight: "900" }}>✕</Text>
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                  <View style={{ marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: "#E2EFE8" }}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: denomPickerState.visible ? "#C0392B" : "#1E5631", textAlign: "right", marginBottom: 6 }}>
                      {denomPickerState.visible ? "⚠️ اختر فئة الورقة أو اكتب المبلغ لإضافته:" : "⚡ إضافة سريعة للمبلغ (دولار $ أو ليرة ل.ل):"}
                    </Text>
                    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6, justifyContent: "space-between", marginBottom: 8 }}>
                      {[1, 5, 10, 20, 50, 100].map((val) => (
                        <Pressable
                          key={"qdenom-" + val}
                          onPress={() => {
                            const curA = Number(String(amount || "").replace(/[^0-9.]/g, "")) || 0;
                            setAmount(String(curA + val)); if (typeof setCalculatorValue === "function") setCalculatorValue(String(curA + val));
                            setDetectedPhotoAmount((prev) => prev + val);
                            if (typeof setAccountId === "function" && Array.isArray(accounts)) { const usdAcc = accounts.find((a) => a && detectAccountCurrency(a).toUpperCase() === "USD"); if (usdAcc) setAccountId(usdAcc.id); }
                            setDenomPickerState((prev) => ({ ...prev, visible: false }));
                          }}
                          style={{
                            backgroundColor: denomPickerState.visible ? "#1E6F50" : "#E8F5EE",
                            borderWidth: 1,
                            borderColor: "#1E6F50",
                            borderRadius: 8,
                            paddingVertical: 6,
                            paddingHorizontal: 8,
                            minWidth: "14%",
                            alignItems: "center",
                          }}
                        >
                          <Text style={{ color: denomPickerState.visible ? "#FFFFFF" : "#1E6F50", fontWeight: "800", fontSize: 12 }}>
                            +{val}$
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 5, justifyContent: "space-between", marginBottom: 8 }}>
                      {[5000, 10000, 20000, 50000, 100000].map((lbpVal) => (
                        <Pressable
                          key={"qlbp-" + lbpVal}
                          onPress={() => {
                            const curA = Number(String(amount || calculatorValue || "").replace(/[^0-9.]/g, "")) || 0;
                            const nextA = curA + lbpVal;
                            setAmount(String(nextA));
                            if (typeof setCalculatorValue === "function") setCalculatorValue(String(nextA));
                            if (typeof setInputCurrency === "function") setInputCurrency("LBP");
                          }}
                          style={{
                            backgroundColor: "#FFF8E1",
                            borderWidth: 1,
                            borderColor: "#F59E0B",
                            borderRadius: 8,
                            paddingVertical: 6,
                            paddingHorizontal: 6,
                            minWidth: "18%",
                            alignItems: "center",
                          }}
                        >
                          <Text style={{ color: "#B45309", fontWeight: "800", fontSize: 11 }}>
                            +{lbpVal.toLocaleString()} ل.ل
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8 }}>
                      <TextInput
                        value={customQuickAmt}
                        onChangeText={setCustomQuickAmt}
                        placeholder="أدخل مبلغاً حراً (مثلاً 21)"
                        placeholderTextColor="#888"
                        keyboardType="numeric"
                        style={{
                          flex: 1,
                          backgroundColor: "#FFFFFF",
                          borderWidth: 1,
                          borderColor: "#1E6F50",
                          borderRadius: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          textAlign: "right",
                          fontSize: 13,
                          color: "#111",
                        }}
                      />
                      <Pressable
                        onPress={() => {
                          const num = Number(String(customQuickAmt || "").replace(/[^0-9.]/g, "")) || 0;
                          if (num > 0) {
                            const curA = Number(String(amount || "").replace(/[^0-9.]/g, "")) || 0;
                            setAmount(String(curA + num)); if (typeof setCalculatorValue === "function") setCalculatorValue(String(curA + num));
                            setDetectedPhotoAmount((prev) => prev + num);
                            setCustomQuickAmt("");
                            setDenomPickerState((prev) => ({ ...prev, visible: false }));
                          }
                        }}
                        style={{
                          backgroundColor: "#1E6F50",
                          borderRadius: 8,
                          paddingVertical: 8,
                          paddingHorizontal: 14,
                        }}
                      >
                        <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 12 }}>+ إضافة</Text>
                      </Pressable>
                    </View></View>
                </View>
              )}
              <Text style={{ fontSize: 12, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 4 }}>🔢 الأرقام التسلسلية للعملة (تُحفظ تلقائياً مع السند):</Text>
              {(kind === "expense" || kind === "transfer") && (() => {
                    const safeAllTxs = (typeof transactions !== "undefined" && Array.isArray(transactions)) ? transactions : new Array();
                    const boxTxs = safeAllTxs.filter((t) => String(t.accountId) === String(accountId)).sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
                    const inBoxMap = new Map<string, { serial: string; denom: number; currency: string; uri: string }>();
                    for (const t of boxTxs) {
                      const isInTx = t.type === "income" || (t.type === "transfer" && String(t.toAccountId) === String(accountId));
                      for (const a of (Array.isArray(t.attachments) ? t.attachments : new Array())) {
                        const nm = String(a?.name || "");
                        if (nm.startsWith("VAULT|")) {
                          const p = nm.split("|");
                          const c = (p[2] || "USD").toUpperCase();
                          const d = Number(p[3] || 0);
                          const s = (p[4] || "").trim();
                          if (s) {
                            const k = c + "_" + s;
                            if (isInTx) inBoxMap.set(k, { serial: s, denom: d, currency: c, uri: typeof a.uri === "string" ? a.uri : "" });
                            else inBoxMap.delete(k);
                          }
                        }
                      }
                    }
                    const availableNotes = Array.from(inBoxMap.values());
                    if (availableNotes.length === 0) return null;
                    const selectedSet = new Set(serialNumbersText.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean));
                    return (
                      <View style={{ marginBottom: 8, padding: 8, backgroundColor: "#FEF2F2", borderRadius: 10, borderWidth: 1, borderColor: "#FECACA" }}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: "#991B1B", textAlign: "right", marginBottom: 6 }}>
                          اختر الأوراق المدفوعة/المحوّلة من الصندوق (تُخصم تلقائياً عند الحفظ):
                        </Text>
                        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }}>
                          {availableNotes.map((n) => {
                            const active = selectedSet.has(n.serial);
                            return (
                              <Pressable
                                key={"pick-vault-" + n.currency + "-" + n.serial}
                                onPress={() => {
                                  const nextSet = new Set(selectedSet);
                                  if (active) nextSet.delete(n.serial);
                                  else nextSet.add(n.serial);
                                  setSerialNumbersText(Array.from(nextSet).join("\n"));
                                  if (!active && n.uri) {
                                    setAttachments((prev) => prev.concat({ type: "image", uri: n.uri, name: "VAULT|MAIN|" + n.currency + "|" + n.denom + "|" + n.serial }));
                                  } else if (active) {
                                    setAttachments((prev) => prev.filter((a) => String(a?.name || "") !== "VAULT|MAIN|" + n.currency + "|" + n.denom + "|" + n.serial));
                                  }
                                }}
                                style={{
                                  backgroundColor: active ? "#DC2626" : "#FFFFFF",
                                  borderWidth: 1,
                                  borderColor: "#DC2626",
                                  borderRadius: 8,
                                  paddingHorizontal: 8,
                                  paddingVertical: 5,
                                }}
                              >
                                <Text style={{ color: active ? "#FFFFFF" : "#991B1B", fontSize: 11, fontWeight: "800" }}>
                                  {n.denom > 0 ? n.denom.toLocaleString() + " " + n.currency + " " : ""}#{n.serial}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  })()}
                  <TextInput value={serialNumbersText} onChangeText={setSerialNumbersText} placeholder="ستظهر الأرقام التسلسلية المستخرجة هنا أو اكتبها..." multiline style={[styles.input, { minHeight: 68, textAlignVertical: "top", marginBottom: 0 }]} textAlign="right" />
            </View>
          )}
          <View style={styles.attachmentRow}>
            <Pressable style={styles.attachmentButton} onPress={addImage}>
              <MaterialIcons name="photo" size={18} color="#287B5B" />
              <Text style={styles.attachmentText}>صورة</Text>
            </Pressable>
            <Pressable style={styles.attachmentButton} onPress={addFile}>
              <MaterialIcons name="attach-file" size={18} color="#287B5B" />
              <Text style={styles.attachmentText}>ملف</Text>
            </Pressable>
            <Pressable
              style={[
                styles.attachmentButton,
                recording && styles.recordingButton,
              ]}
              onPress={toggleRecording}
            >
              <MaterialIcons
                name={recording ? "stop" : "mic"}
                size={18}
                color={recording ? "#C95F52" : "#287B5B"}
              />
              <Text style={styles.attachmentText}>
                {recording ? "إيقاف" : "صوت"}
              </Text>
            </Pressable>
          </View>
          {attachments.length > 0 && (
            <Text style={styles.attachmentsSummary}>
              تم إرفاق {attachments.length} ملف/صورة/تسجيل
            </Text>
          )}
          <Pressable style={[styles.saveButton, { backgroundColor: liveAccent }]} onPress={() => {
    const pClean = partyName.trim();
    if (pClean && (kind === "expense" || kind === "income")) {
      const tag = (kind === "expense" ? "المستلم: " : "جهة الدفع: ") + pClean;
      if (!String(title || "").includes(tag)) {
        setTitle(title.trim() ? title.trim() + " (" + tag + ")" : tag);
      }
    }
    const proceedSave = () => {
      // ضابطة صارمة: في سند الدفع أو التحويل، لا يُسمح بدفع أو تحويل أي ورقة نقدية غير موجودة فعلياً في الصندوق
      if (kind === "expense" || kind === "transfer") {
        const outSerials = serialNumbersText
          .split(/[,\n]+/)
          .map((s) => s.replace(/^مرتجع:\s*/i, "").trim().toUpperCase())
          .filter(Boolean);
        if (outSerials.length > 0) {
          const safeTxs = (typeof transactions !== "undefined" && Array.isArray(transactions)) ? transactions : new Array();
          const boxTxs = safeTxs
            .filter((t) => String(t.accountId) === String(accountId) || (t.type === "transfer" && String(t.toAccountId) === String(accountId)))
            .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
          const availableSerials = new Set<string>();
          for (const t of boxTxs) {
            const isIn = t.type === "income" || (t.type === "transfer" && String(t.toAccountId) === String(accountId));
            for (const a of (Array.isArray(t.attachments) ? t.attachments : new Array())) {
              const nm = String(a?.name || "");
              if (nm.startsWith("VAULT|")) {
                const sn = String(nm.split("|")[4] || "").trim().toUpperCase();
                if (sn) {
                  if (isIn) availableSerials.add(sn);
                  else availableSerials.delete(sn);
                }
              }
            }
          }
          const missingSerials = outSerials.filter((sn) => !availableSerials.has(sn));
          if (missingSerials.length > 0) {
            Alert.alert(
              "تنبيه الصندوق — ورقة غير متوفرة",
              "لا يمكن إتمام الدفع أو التحويل لأن الأوراق التالية غير موجودة في هذا الصندوق:\n" + missingSerials.join(" ، ")
            );
            return;
          }
        }
      }
      
      // مزامنة أي أرقام تسلسلية مدخلة مع مرفقات VAULT| لضمان دخولها للصندوق (في القبض) أو خصمها منه (في الدفع/التحويل)
      const manualSerials = serialNumbersText
        .split(/[,\n]+/)
        .map((s) => s.replace(/^مرتجع:\s*/i, "").trim())
        .filter(Boolean);
      if (manualSerials.length > 0) {
        const curBox = accounts.find((a) => a.id === accountId);
        const vCurr = String(displayCurrency || (curBox ? detectAccountCurrency(curBox) : "USD")).toUpperCase();
        const vTot = Number(String(amount || calculatorValue || "").replace(/[^0-9.]/g, "")) || 0;
        const vDenom = vTot > 0 ? Math.round((vTot / manualSerials.length) * 100) / 100 : 0;
        setAttachments((prevAtts) => {
          const existingVaultSerials = new Set(
            prevAtts
              .filter((a) => String(a?.name || "").startsWith("VAULT|MAIN|"))
              .map((a) => String(a.name).split("|")[4] || "")
          );
          const fallbackUri = currencyPhotos[0] || "";
          const added = manualSerials
            .filter((sn) => !existingVaultSerials.has(sn))
            .map((sn) => ({
              type: "image",
              uri: fallbackUri,
              name: "VAULT|MAIN|" + vCurr + "|" + vDenom + "|" + sn,
            }));
          return added.length > 0 ? prevAtts.concat(added) : prevAtts;
        });
      }
      
              if (serialNumbersText.trim()) {
                const snBlock = "الأرقام التسلسلية:\n" + serialNumbersText.trim();
                if (!String(details || "").includes(serialNumbersText.trim())) {
                  setDetails(details.trim() ? details.trim() + "\n" + snBlock : snBlock);
                }
              }
              setCurrencyPhotos([]);
              setSerialNumbersText("");
              setDetectedPhotoAmount(0);
              setDetectedPhotoCurrency("");
              setTimeout(onSave, 0);
            };
            const finalBoxObj = accounts.find((a) => a.id === accountId);
            const finalBoxCurr = finalBoxObj ? detectAccountCurrency(finalBoxObj).toUpperCase() : "";
            const chkAmt = Number(String(amount || "").replace(/[^0-9.]/g, "")) || 0;
    if (finalBoxCurr === "LBP" && chkAmt > 0 && chkAmt < 1000) {
              Alert.alert(
                "⚠️ مبلغ غير صحيح بالليرة",
                `المبلغ المدخل (${chkAmt}) ليرة لبنانية غير منطقي! أقل ورقة نقدية هي 1,000 ل.ل (هل تقصد ${(chkAmt * 1000).toLocaleString()} ل.ل؟).`
              );
              return;
            }
            if (detectedPhotoCurrency && finalBoxCurr && detectedPhotoCurrency !== finalBoxCurr) {
              Alert.alert(
                "⛔ عملة غير متطابقة",
                `لا يمكن حفظ العملية! العملة المصوَّرة هي (${detectedPhotoCurrency === "LBP" ? "ليرة لبنانية LBP" : "دولار أمريكي USD"}) بينما الصندوق المختار هو (${finalBoxCurr}).\nيرجى اختيار الصندوق الموازي لعملة الصورة.`
              );
              return;
            }
            const enteredAmt = Number(String(amount || "").replace(/[^0-9.]/g, "")) || 0;
            if (detectedPhotoAmount > 0 && Math.abs(enteredAmt - detectedPhotoAmount) > 0.01) {
              Alert.alert("⛔ المبلغ لا يطابق الصور", "مجموع العملات المصورة هو " + detectedPhotoAmount.toLocaleString() + " ولا يمكن حفظ " + enteredAmt.toLocaleString(), [
                { text: "إلغاء", style: "cancel" },
                { text: "تصحيح إلى " + detectedPhotoAmount.toLocaleString(), onPress: () => setAmount(String(detectedPhotoAmount)) }
              ]);
              return;
            }
            if (detectedPhotoAmount > 0 && enteredAmt > 0 && Math.abs(enteredAmt - detectedPhotoAmount) > 0.01) {
              Alert.alert(
                "⚠️ تنبيه اختلاف المبلغ",
                `المبلغ المدخل (${enteredAmt.toLocaleString()}) لا يطابق قيمة العملة المصورة (${detectedPhotoAmount.toLocaleString()}). هل تريد تعديل المبلغ أم متابعة الحفظ؟`,
                [
                  { text: "تعديل المبلغ", style: "cancel" },
                  { text: "متابعة الحفظ", onPress: proceedSave },
                ]
              );
              return;
            }
            proceedSave();
  }}>
            <Text style={styles.saveButtonText}>{t("save")}</Text>
            <MaterialIcons name="check" size={20} color="#FFFFFF" />
          </Pressable>

            <Pressable
              style={[styles.saveButton, { backgroundColor: "#FFF1F0", borderWidth: 1.5, borderColor: "#E53935", marginTop: 10 }]}
              onPress={() => {
                Alert.alert(
                  "مسح محتويات السند",
                  "هل أنت متأكد أنك تريد مسح كل الحقول والصور والأرقام التسلسلية في هذا السند؟",
                  [
                    { text: "إلغاء", style: "cancel" },
                    {
                      text: "مسح الكل",
                      style: "destructive",
                      onPress: () => {
                        try {
                          if (typeof setAmount === "function") setAmount("");
                          if (typeof setCalculatorValue === "function") setCalculatorValue("");
                          if (typeof setDetails === "function") setDetails("");
                          if (typeof setCategory === "function") setCategory("");
                          if (typeof onChangeCategory === "function") onChangeCategory("");
                          if (typeof setParty === "function") setParty("");
                          if (typeof onChangeParty === "function") onChangeParty("");
                          if (typeof setCurrencyPhotos === "function") setCurrencyPhotos([]);
                          if (typeof setReturnPhotos === "function") setReturnPhotos([]);
                          if (typeof setAttachments === "function") setAttachments([]);
                          if (typeof setSerialNumbersText === "function") setSerialNumbersText("");
                          if (typeof setCustomQuickAmt === "function") setCustomQuickAmt("");
                          if (typeof setDetectedPhotoAmount === "function") setDetectedPhotoAmount(0);
                          if (typeof setDetectedPhotoCurrency === "function") setDetectedPhotoCurrency("");
                          if (typeof onChangeReturnAmount === "function") onChangeReturnAmount("");
                          setDenomPickerState({ visible: false, serialText: "", detectedGuess: 0, isReturn: false, curr: "USD" });
                        } catch (err) {}
                      }},
                  ]
                );
              }}
            >
              <Text style={[styles.saveButtonText, { color: "#D32F2F" }]}>مسح كل شيء في السند</Text>
              <MaterialIcons name="delete-sweep" size={20} color="#D32F2F" />
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      <Modal
        visible={calculatorVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCalculatorVisible(false)}
      >
        <View style={styles.calculatorBackdrop}>
          <View style={styles.calculatorSheet}>
            <Text style={styles.calculatorTitle}>آلة حاسبة وتحويل العملة</Text>
            <Text style={styles.calculatorHint}>
              اختر عملة المبلغ وسيحوّلها التطبيق إلى العملة الأساسية:{" "}
              {displayCurrency}
            </Text>
            <ScrollView horizontal nestedScrollEnabled directionalLockEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, paddingHorizontal: 4, paddingVertical: 4 }}>
              {CURRENCY_OPTIONS.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => { setCurrency(item); const found = accounts.find((a) => detectAccountCurrency(a).toUpperCase() === item.toUpperCase()); if (found) setAccountId(found.id); }}
                  style={[
                    styles.calculatorCurrencyChip,
                    inputCurrency === item &&
                      styles.calculatorCurrencyChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.calculatorCurrencyText,
                      inputCurrency === item &&
                        styles.calculatorCurrencyTextActive,
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              value={calculatorValue}
              onChangeText={setCalculatorValue}
              keyboardType="decimal-pad"
              autoFocus
              placeholder="0.00"
              placeholderTextColor="#A7B1AA"
              style={styles.calculatorInput}
              textAlign="right"
            />
            <Text style={styles.calculatorResult}>
              {(Number(calculatorValue) || 0).toFixed(2)} {inputCurrency} ={" "}
              {convertedValue.toFixed(2)} {displayCurrency}
            </Text>
            <View style={styles.calculatorActions}>
              <Pressable
                style={styles.calculatorCancel}
                onPress={() => setCalculatorVisible(false)}
              >
                <Text style={styles.calculatorCancelText}>إلغاء</Text>
              </Pressable>
              <Pressable
                style={styles.calculatorUse}
                onPress={() => {
                  setAmount(String(convertedValue));
                  setCalculatorVisible(false);
                }}
              >
                <Text style={styles.calculatorUseText}>استخدام المبلغ</Text>
              </Pressable>
            </View>
          </View>
<UsdDenomPickerModal
        visible={denomPickerState.visible}
        serialText={denomPickerState.serialText}
        detectedGuess={denomPickerState.detectedGuess}
        onClose={() => setDenomPickerState((prev) => ({ ...prev, visible: false }))}
        onSelectAmount={(val) => {
          if (denomPickerState.isReturn) {
            const prevR = Number(String(changeReturnAmount || "").replace(/[^0-9.]/g, "")) || 0;
            onChangeReturnAmount && onChangeReturnAmount(String(prevR + val));
            if (denomPickerState.curr) onChangeReturnCurrency && onChangeReturnCurrency(denomPickerState.curr);
          } else {
            const tot = detectedPhotoAmount + val;
            setDetectedPhotoAmount(tot);
            setAmount(String(tot));
          }
          setDenomPickerState((prev) => ({ ...prev, visible: false }));
        }}
      />
</View>
      </Modal>
      <BanknoteImageViewerModal visible={Boolean(internalZoomUri)} uri={internalZoomUri} onClose={() => setInternalZoomUri(null)} />
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 135 },
  headerRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: "#287B5B",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#287B5B",
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  eyebrow: {
    color: "#6A7770",
    fontSize: 12,
    textAlign: "right",
    marginBottom: 5,
    fontWeight: "600",
  },
  greeting: {
    color: "#14221F",
    fontSize: 24,
    textAlign: "right",
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  creatorLine: {
    color: "#87938C",
    fontSize: 11,
    textAlign: "right",
    marginTop: 4,
  },
  balanceCard: {
    borderRadius: 24,
    backgroundColor: "#173D32",
    padding: 20,
    marginBottom: 14,
    shadowColor: "#173D32",
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 5,
  },
  balanceTopRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardLabel: {
    color: "#BBD6C7",
    fontSize: 13,
    textAlign: "right",
    fontWeight: "600",
  },
  currencyBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    backgroundColor: "#DFF2E6",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
  },
  currencyText: { color: "#287B5B", fontWeight: "800", fontSize: 11 },
  totalBalance: {
    color: "#FFFFFF",
    fontSize: 34,
    fontWeight: "800",
    textAlign: "right",
    marginTop: 7,
    letterSpacing: -0.8,
  },
  balanceMetaRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    marginTop: 18,
    gap: 16,
  },
  controlLabel: {
    color: "#52625A",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
    marginTop: 7,
    marginBottom: 7,
  },
  currencySwitchRow: { flexDirection: "row-reverse", gap: 7, paddingBottom: 8 },
  currencySwitchChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  currencySwitchChipActive: {
    borderColor: "#287B5B",
    backgroundColor: "#E1F2E8",
  },
  currencySwitchText: { color: "#68766E", fontSize: 11, fontWeight: "700" },
  currencySwitchTextActive: { color: "#287B5B", fontWeight: "800" },
  metaDivider: { width: 1, height: 33, backgroundColor: "#4A7365" },
  metaLabel: {
    color: "#A7C4B6",
    fontSize: 11,
    textAlign: "right",
    marginBottom: 3,
  },
  metaValue: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "right",
  },
  quickActions: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginBottom: 25,
    paddingHorizontal: 12,
  },
  quickAction: { alignItems: "center", width: 72 },
  quickIcon: {
    width: 48,
    height: 48,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  quickLabel: { color: "#34453E", fontSize: 13, fontWeight: "700" },
  sectionHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: {
    color: "#14221F",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "right",
  },
  seeAll: { color: "#287B5B", fontSize: 12, fontWeight: "700" },
  accountScroller: { gap: 10, paddingBottom: 96, flexDirection: "row-reverse" },
  accountCard: {
    width: 142,
    minHeight: 132,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 13,
    justifyContent: "space-between",
    shadowColor: "#14221F",
    shadowOpacity: 0.03,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  accountIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-end",
  },
  accountName: {
    color: "#52625A",
    fontSize: 12,
    fontWeight: "600",
    textAlign: "right",
    marginTop: 8,
  },
  accountBalance: {
    color: "#14221F",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "right",
    marginTop: 6,
  },
  monthCaption: { color: "#7A8981", fontSize: 12 },
  statsGrid: { flexDirection: "row-reverse", gap: 10, marginBottom: 26 },
  statCard: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    minHeight: 117,
    shadowColor: "#14221F",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  statIcon: {
    width: 31,
    height: 31,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-end",
    marginBottom: 9,
  },
  statLabel: {
    color: "#69776F",
    fontSize: 12,
    textAlign: "right",
    marginBottom: 5,
  },
  statValue: { fontSize: 18, fontWeight: "800", textAlign: "right" },
  recentHeader: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  transactionsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingHorizontal: 14,
    shadowColor: "#14221F",
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  transactionRow: {
    minHeight: 76,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
  },
  transactionBorder: { borderTopWidth: 1, borderTopColor: "#EFF2EF" },
  transactionIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  transactionCopy: { flex: 1 },
  transactionTitle: {
    color: "#25352E",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "right",
  },
  transactionDetails: {
    color: "#819087",
    fontSize: 11,
    textAlign: "right",
    marginTop: 4,
  },
  transactionAmount: {
    fontSize: 13,
    fontWeight: "800",
    minWidth: 75,
    textAlign: "left",
  },
  hint: { color: "#9AA59E", fontSize: 11, textAlign: "center", marginTop: 12 },
  reportsLink: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#E4F4EA",
  },
  reportsLinkText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 30, 24, 0.38)",
  },
  formSheet: {
    backgroundColor: "#F8FAF8",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 96,
    maxHeight: "92%",
  },
  receiptSheet: {
    backgroundColor: "#F8FAF8",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 96,
    maxHeight: "91%",
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: 3,
    backgroundColor: "#CBD4CE",
    alignSelf: "center",
    marginBottom: 14,
  },
  receiptHeader: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  sheetTitle: {
    color: "#14221F",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "right",
  },
  inputLabel: {
    color: "#52625A",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 7,
    marginTop: 10,
  },
  amountLabelRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
  },
  calculatorButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#E4F4EA",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  calculatorButtonText: { color: "#287B5B", fontSize: 11, fontWeight: "800" },
  amountInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE8E1",
    borderRadius: 14,
    fontSize: 25,
    fontWeight: "800",
    color: "#173D32",
    paddingHorizontal: 15,
    paddingVertical: 13,
  },
  textInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE8E1",
    borderRadius: 13,
    fontSize: 14,
    color: "#25352E",
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  quickHint: {
    color: "#87938C",
    fontSize: 10,
    textAlign: "right",
    marginTop: 5,
  },
  quickDescriptionRow: {
    flexDirection: "row-reverse",
    gap: 7,
    paddingVertical: 8,
  },
  quickDescriptionChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  quickDescriptionChipActive: {
    borderColor: "#287B5B",
    backgroundColor: "#E4F4EA",
  },
  quickDescriptionText: { color: "#68766E", fontSize: 10, fontWeight: "700" },
  quickDescriptionTextActive: { color: "#287B5B", fontWeight: "800" },
  detailsInput: { minHeight: 58, textAlignVertical: "top" },
  attachmentRow: { flexDirection: "row-reverse", gap: 8, marginBottom: 3 },
  locationButton: {
    minHeight: 43,
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 13,
  },
  locationButtonActive: { borderColor: "#9DD4B2", backgroundColor: "#E4F4EA" },
  locationButtonText: { color: "#68766E", fontSize: 12, fontWeight: "800" },
  attachmentButton: {
    flex: 1,
    minHeight: 43,
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  recordingButton: { borderColor: "#F0C9C4", backgroundColor: "#FFF5F3" },
  attachmentText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  attachmentsSummary: {
    color: "#287B5B",
    fontSize: 11,
    textAlign: "right",
    marginTop: 6,
  },
  accountDropdownWrap: { marginBottom: 8, position: "relative", zIndex: 1 },
  accountDropdownWrapOpen: { zIndex: 50, elevation: 20 },
  accountSelect: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#CFE0D3",
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
  },
  accountDropdown: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    padding: 5,
    marginTop: 5,
    maxHeight: 170,
    zIndex: 60,
    elevation: 22,
  },
  accountEmpty: { padding: 12, backgroundColor: "#F7FBF8", borderRadius: 9 },
  accountEmptyTitle: {
    color: "#34453E",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
  },
  accountEmptyHint: {
    color: "#819087",
    fontSize: 10,
    textAlign: "right",
    marginTop: 4,
  },
  accountOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
  },
  accountOptionActive: { backgroundColor: "#E4F4EA" },
  accountOptionText: { color: "#34453E", fontSize: 12, textAlign: "right" },
  accountOptionTextActive: { color: "#287B5B", fontWeight: "800" },
  categorySelect: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#CFE0D3",
    borderRadius: 12,
    paddingHorizontal: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFFFFF",
  },
  categorySelectRequired: {
    borderColor: "#D7A85B",
    backgroundColor: "#FFFDF7",
  },
  categorySelectValue: { color: "#25352E", fontSize: 13, fontWeight: "700" },
  categorySelectPlaceholder: {
    color: "#A17835",
    fontSize: 12,
    fontWeight: "700",
  },
  categoryDropdown: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    padding: 8,
    marginTop: 6,
    maxHeight: 230,
  },
  categoryDropdownTitle: {
    color: "#68766E",
    fontSize: 10,
    fontWeight: "800",
    textAlign: "right",
    paddingHorizontal: 5,
    paddingBottom: 5,
  },
  categoryDropdownScroll: { maxHeight: 195 },
  categoryParentOption: {
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#E4F4EA",
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 5,
  },
  categoryParentText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  categoryParentHint: { color: "#6B9B80", fontSize: 9 },
  categoryChildOption: {
    borderBottomWidth: 1,
    borderBottomColor: "#F0F4F0",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  categoryChildText: { color: "#34453E", fontSize: 11, textAlign: "right" },
  categorySuggestionHint: {
    color: "#87938C",
    fontSize: 10,
    textAlign: "right",
    marginTop: 6,
    marginBottom: 4,
  },
  categoryPickerRow: { flexDirection: "row-reverse", gap: 7, paddingBottom: 4 },
  categoryChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  categoryChipActive: { borderColor: "#287B5B", backgroundColor: "#E1F2E8" },
  categoryChipText: { color: "#637168", fontSize: 11, fontWeight: "600" },
  categoryChipTextActive: { color: "#287B5B", fontWeight: "800" },
  pickerRow: { flexDirection: "row-reverse", gap: 8, paddingBottom: 2 },
  pickerChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  pickerChipActive: { borderColor: "#287B5B", backgroundColor: "#E1F2E8" },
  pickerChipText: { color: "#637168", fontSize: 12, fontWeight: "600" },
  pickerChipTextActive: { color: "#287B5B", fontWeight: "800" },
  saveButton: {
    backgroundColor: "#287B5B",
    borderRadius: 15,
    minHeight: 52,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 18,
  },
  saveButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  calculatorBackdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(15, 30, 24, 0.48)",
    padding: 22,
  },
  calculatorSheet: {
    width: "100%",
    backgroundColor: "#F8FAF8",
    borderRadius: 22,
    padding: 20,
  },
  calculatorTitle: {
    color: "#14221F",
    fontSize: 19,
    fontWeight: "800",
    textAlign: "right",
  },
  calculatorHint: {
    color: "#7B8981",
    fontSize: 11,
    textAlign: "right",
    lineHeight: 17,
    marginTop: 6,
  },
  calculatorCurrencyRow: {
    flexDirection: "row-reverse",
    gap: 7,
    paddingVertical: 12,
  },
  calculatorCurrencyChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
    backgroundColor: "#FFFFFF",
  },
  calculatorCurrencyChipActive: {
    borderColor: "#287B5B",
    backgroundColor: "#E1F2E8",
  },
  calculatorCurrencyText: { color: "#68766E", fontSize: 11, fontWeight: "700" },
  calculatorCurrencyTextActive: { color: "#287B5B", fontWeight: "800" },
  calculatorInput: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE8E1",
    borderRadius: 13,
    color: "#173D32",
    fontSize: 25,
    fontWeight: "800",
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginTop: 15,
  },
  calculatorResult: {
    color: "#287B5B",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
    marginVertical: 16,
  },
  calculatorActions: { flexDirection: "row-reverse", gap: 9 },
  calculatorCancel: {
    flex: 1,
    minHeight: 45,
    borderRadius: 13,
    backgroundColor: "#EFF3F0",
    alignItems: "center",
    justifyContent: "center",
  },
  calculatorCancelText: { color: "#68766E", fontSize: 13, fontWeight: "800" },
  calculatorUse: {
    flex: 1.5,
    minHeight: 45,
    borderRadius: 13,
    backgroundColor: "#287B5B",
    alignItems: "center",
    justifyContent: "center",
  },
  calculatorUseText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  receiptPreview: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 19,
    shadowColor: "#14221F",
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  receiptLogo: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#287B5B",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
  },
  receiptBrand: {
    color: "#173D32",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 7,
  },
  receiptKind: {
    color: "#819087",
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
  },
  receiptAmount: {
    color: "#14221F",
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
    marginTop: 12,
  },
  receiptLine: { height: 1, backgroundColor: "#EDF1EE", marginVertical: 14 },
  receiptLineRow: {
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    marginVertical: 5,
    gap: 12,
  },
  receiptLineLabel: { color: "#86928B", fontSize: 11 },
  receiptLineValue: {
    color: "#33443B",
    fontSize: 12,
    fontWeight: "700",
    flex: 1,
    textAlign: "left",
  },
  receiptActions: { flexDirection: "row-reverse", gap: 10, marginTop: 14 },
  shareButton: {
    flex: 1,
    minHeight: 48,
    backgroundColor: "#E4F4EA",
    borderRadius: 14,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  shareButtonText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  editActions: { flexDirection: "row-reverse", gap: 10, marginTop: 10 },
  editButton: {
    flex: 1,
    minHeight: 45,
    borderWidth: 1,
    borderColor: "#D8E2F2",
    backgroundColor: "#F0F5FD",
    borderRadius: 14,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  editButtonText: { color: "#4D6FAE", fontSize: 12, fontWeight: "800" },
  deleteButton: {
    flex: 1,
    minHeight: 45,
    borderWidth: 1,
    borderColor: "#F3D9D5",
    backgroundColor: "#FFF5F3",
    borderRadius: 14,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  deleteButtonText: { color: "#C95F52", fontSize: 12, fontWeight: "800" },
  whatsappButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: "#1F9D60",
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 10,
  },
  smsButton: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: "#4D6FAE",
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },
  whatsappText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
});
