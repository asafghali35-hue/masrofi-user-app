import { saveThemeAndBgNow, useLiveTheme } from "@/lib/live-theme";
import { getApiBaseUrl } from "@/constants/oauth";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useEffect,
  useState } from "react";
import { Share,
} from "react-native";
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { ScreenContainer } from "@/components/screen-container";
import {
  clearSyncWorkspace,
  createSyncWorkspace,
  getSyncWorkspace,
  joinSyncWorkspace,
  pullSyncWorkspace,
  pushSyncWorkspace,
  type SyncWorkspace,
} from "@/lib/sync";
import {
  getAccountStorageItem,
  removeAccountStorageItem,
  setAccountStorageItem,
} from "@/lib/account-storage";
import { logout as logoutApi } from "@/lib/_core/api";
import { clearUserInfo, getUserInfo, removeSessionToken } from "@/lib/_core/auth";
import { useRouter } from "expo-router";
import { setAppLanguage, useAppLanguage, type AppLanguage } from "@/lib/i18n";

const PROFILE_KEY = "masrofi-profile-v1";
const ACCOUNTS_KEY = "masrofi-dashboard-v1";
const SETTINGS_KEY = "masrofi-settings-v1";
const CATEGORY_GROUPS_KEY = "masrofi-category-groups-v1";
const CURRENCY_OPTIONS = ["USD", "LBP", "SAR", "EGP", "AED", "EUR", "GBP"];
const DEFAULT_RATES: Record<string, number> = {
  USD: 1,
  LBP: 1 / 89500,
  SAR: 1 / 3.75,
  EGP: 1 / 50,
  AED: 1 / 3.67,
  EUR: 1.08,
};
const RATE_SOURCE =
  "https://api.frankfurter.dev/v2/rates?base=USD&quotes=EUR,LBP,SAR,EGP,AED&expand=providers";
const DEFAULT_CATEGORIES = [
  "راتب",
  "طعام",
  "فواتير",
  "مواصلات",
  "منزل",
  "إيجار",
  "علاج",
  "تسوق",
  "تعليم",
  "ترفيه",
  "أقساط",
  "تحويل",
  "أخرى",
];
const BUILT_IN_CATEGORY_GROUPS: Record<string, string[]> = {
  الوقود: ["وقود سيارة", "وقود دراجة نارية", "وقود تدفئة"],
  التنقلات: ["تاكسي", "Service", "مواصلات عامة", "مواصلات أخرى"],
  المشتريات: ["علكة", "بسكوت", "بطاطا", "مشتريات منزلية", "مشتريات شخصية"],
  الطعام: ["مطعم", "قهوة", "مواد غذائية"],
  الفواتير: ["كهرباء", "ماء", "إنترنت", "هاتف"],
  المنزل: ["إيجار", "صيانة منزل", "أثاث"],
  الصحة: ["علاج", "دواء", "طبيب"],
  التعليم: ["مدرسة", "كتب", "دورة تدريبية"],
};
const LANGUAGE_OPTIONS = [
  { id: "ar", label: "العربية" },
  { id: "fr", label: "Français" },
  { id: "en", label: "English" },
];
const COLOR_OPTIONS = [
  { id: "green", label: "زمردي", color: "#287B5B" },
  { id: "blue", label: "أزرق ملكي", color: "#2563EB" },
  { id: "purple", label: "بنفسجي", color: "#7C3AED" },
  { id: "orange", label: "برتقالي", color: "#D97706" },
  { id: "crimson", label: "ياقوتي", color: "#DC2626" },
  { id: "teal", label: "تركوازي", color: "#0D9488" },
  { id: "navy", label: "كحلي", color: "#1E3A8A" },
  { id: "magenta", label: "وردي", color: "#DB2777" },
  { id: "olive", label: "زيتوني", color: "#65A30D" },
  { id: "charcoal", label: "فحمي", color: "#334155" },
];
const BACKGROUND_OPTIONS = [
  { id: "marble", label: "ورق رخامي", color: "#F4F6F5" },
  { id: "sand", label: "رمال ذهبية", color: "#F6EEDB" },
  { id: "waves", label: "موجات سماوية", color: "#E4F1FB" },
  { id: "mintleaf", label: "أوراق نعناع", color: "#E2F4EB" },
  { id: "lavender", label: "هندسي بنفسجي", color: "#EFE9F9" },
  { id: "sunset", label: "غروب دافئ", color: "#FCECE3" },
  { id: "rosepetal", label: "بتلات وردية", color: "#FBE8EF" },
  { id: "royalnight", label: "ليل ملكي", color: "#DCE4F0" },
];
const NOTIFICATION_TONES = [
  { id: "default", label: "نغمة النظام" },
  { id: "soft", label: "نغمة هادئة" },
  { id: "bright", label: "نغمة واضحة" },
];
type SavedAccount = {
  id: string;
  name: string;
  balance: number;
  icon: keyof typeof MaterialIcons.glyphMap;
  color: string;
  softColor: string;
};

export default function SettingsScreen() {
  const { accent: liveAccent } = useLiveTheme();
  const router = useRouter();
  const { t } = useAppLanguage();
  const [name, setName] = useState("powersol");
  const [email, setEmail] = useState("alifat@ymail.com");
  const [notifications, setNotifications] = useState(true);
  const [notificationSound, setNotificationSound] = useState("default");
  const [biometric, setBiometric] = useState(false);
  const [saved, setSaved] = useState(false);
  const [accountCount, setAccountCount] = useState(0);
  const [currency, setCurrency] = useState("USD");
  const [exchangeRate, setExchangeRate] = useState("1");
  const [currencySaved, setCurrencySaved] = useState(false);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [language, setLanguage] = useState("ar");
  const [themeColor, setThemeColor] = useState("green");
  const [background, setBackground] = useState("light");
  const [rates, setRates] = useState<Record<string, number>>(DEFAULT_RATES);
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesUpdatedAt, setRatesUpdatedAt] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [accountModalVisible, setAccountModalVisible] = useState(false);
  const [correctionModalVisible, setCorrectionModalVisible] = useState(false);
  const [correctionAccountId, setCorrectionAccountId] = useState("");
  const [correctionBalance, setCorrectionBalance] = useState("");
  const [correctionReason, setCorrectionReason] = useState("");
  const [categoryGroups, setCategoryGroups] = useState<
    Record<string, string[]>
  >(BUILT_IN_CATEGORY_GROUPS);
  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [userGuideVisible, setUserGuideVisible] = useState(false);
  const [accountInfo, setAccountInfo] = useState({ fullName: "", username: "", phone: "", email: "", expiresText: "غير محدد" });
  const [pwdModalVisible, setPwdModalVisible] = useState(false);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  useEffect(() => {
    (async () => {
      try {
        const parseSafe = (raw: string | null) => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };
        let merged: any = {};
        const secUser: any = await getUserInfo().catch(() => null);
        if (secUser && typeof secUser === "object") merged = { ...merged, ...(secUser.user || secUser) };

        const wsRaw = await AsyncStorage.getItem("masrofi_sync_workspace").catch(() => null);
        const ws = parseSafe(wsRaw);
        if (ws && typeof ws === "object") merged = { ...merged, ...ws };

        const r1 = await AsyncStorage.getItem("masrofi-user-info").catch(() => null);
        const o1 = parseSafe(r1);
        if (o1 && typeof o1 === "object") merged = { ...merged, ...(o1.user || o1) };

        const r2 = await AsyncStorage.getItem("masrofi_offline_creds").catch(() => null);
        const o2 = parseSafe(r2);
        if (o2 && typeof o2 === "object") merged = { ...merged, ...(o2.user || o2) };

        const r3 = await AsyncStorage.getItem("masrofi_active_account_user").catch(() => null);
        const o3 = parseSafe(r3);
        if (o3 && typeof o3 === "object") merged = { ...merged, ...(o3.user || o3) };

        const lastU = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
        let rawU = String(lastU || merged.username || (syncWorkspace as any)?.username || "").trim().replace(/^@+/, "");
        if (!rawU || rawU.toLowerCase() === "default") {
          for (const guessU of ["alifat4", "alifat1", "alifat"]) {
            const tryReg = await AsyncStorage.getItem("masrofi_reg_info_" + guessU).catch(() => null);
            if (tryReg) { rawU = guessU; break; }
          }
        }
        const u = rawU && rawU.toLowerCase() !== "default" ? rawU : "";

        if (u) {
          const rReg = await AsyncStorage.getItem("masrofi_reg_info_" + u.toLowerCase()).catch(() => null);
          const oReg = parseSafe(rReg);
          if (oReg && typeof oReg === "object") merged = { ...oReg, ...merged };

          const resp = await fetch("https://masrofi-admin-new.onrender.com/api/user-status/" + encodeURIComponent(u.toLowerCase())).then((x) => x.json()).catch(() => null);
          const srv = resp?.user || resp?.data || resp;
          if (srv && typeof srv === "object") merged = { ...merged, ...srv };
        }

        const cachedExp = u ? await AsyncStorage.getItem("masrofi_sub_exp_" + u.toLowerCase()).catch(() => null) : null;
        const isLife = Boolean(merged.lifetime || merged.isLifetime || merged.is_lifetime);
        const expRaw = merged.expiresAt || merged.expires_at || merged.expiryDate || merged.expiry_date || merged.subscriptionEnd || merged.endDate || cachedExp || null;
        if (expRaw && u) {
          await AsyncStorage.setItem("masrofi_sub_exp_" + u.toLowerCase(), String(expRaw)).catch(() => {});
        }

        let expTxt = (merged.status === "active" || merged.accountStatus === "active") ? "نشط ومفعّل (مفتوح)" : "نشط";
        if (isLife) {
          expTxt = "مدى الحياة (مفتوحة)";
        } else if (expRaw) {
          const d = new Date(expRaw);
          if (!isNaN(d.getTime())) {
            const daysLeft = Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86400000));
            expTxt = d.toISOString().slice(0, 10) + " (متبقي " + daysLeft + " يوم)";
          }
        } else if (typeof merged.remainingDays === "number") {
          expTxt = "متبقي " + merged.remainingDays + " يوم";
        }

        const fullDisplay = String(
          merged.fullName || merged.full_name || (merged.name && merged.familyName ? merged.name + " " + merged.familyName : merged.name) || u || "-"
        ).trim();

        setAccountInfo({
          fullName: fullDisplay,
          username: String(merged.username || u || "-").trim().replace(/^@+/, ""),
          birthDate: String(merged.birthDate || merged.dateOfBirth || merged.dob || "غير محدد").trim(),
          phone: String(merged.phone || merged.phoneNumber || merged.mobile || "غير مسجل").trim(),
          email: String(merged.email || email || "غير مدرج").trim(),
          country: String(merged.country || merged.countryName || "غير محدد").trim(),
          expiresText: expTxt,
        });
      } catch {
        setAccountInfo((prev) => ({ ...prev, expiresText: "نشط" }));
      }
    })();
  }, [name, email, syncWorkspace]);

  async function handleChangePassword() {
    if (!oldPassword.trim() || !newPassword.trim() || !confirmPassword.trim()) return Alert.alert("تنبيه", "يرجى تعبئة جميع الحقول.");
    if (newPassword.trim().length < 4) return Alert.alert("تنبيه", "كلمة المرور الجديدة قصيرة جداً.");
    if (newPassword.trim() !== confirmPassword.trim()) return Alert.alert("خطأ", "كلمة المرور الجديدة وتأكيدها غير متطابقتين!");
    try {
      setPwdBusy(true);
      const ws = await getSyncWorkspace().catch(() => null);
      const u = String(ws?.username || accountInfo.username || "").trim();
      const res = await fetch("https://masrofi-admin-new.onrender.com/api/change-password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, oldPassword: oldPassword.trim(), newPassword: newPassword.trim() }) }).then((x) => x.json()).catch(() => null);
      if (res && res.ok === false) return Alert.alert("فشل التغيير", res.error || "كلمة المرور القديمة غير صحيحة.");
      setOldPassword(""); setNewPassword(""); setConfirmPassword(""); setPwdModalVisible(false);
      Alert.alert("تم بنجاح", "تم تغيير كلمة المرور بنجاح.");
    } catch (e: any) { Alert.alert("خطأ", e?.message || "خطأ في الاتصال"); } finally { setPwdBusy(false); }
  }
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] = useState<"main" | "sub">(
    "main",
  );
  const [newCategoryParent, setNewCategoryParent] = useState("");
  const [newAccountName, setNewAccountName] = useState("");
  const [newAccountBalance, setNewAccountBalance] = useState("0");
  const [newAccountCurrency, setNewAccountCurrency] = useState("USD");
  const [deleteTarget, setDeleteTarget] = useState<SavedAccount | null>(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [syncWorkspace, setSyncWorkspace] = useState<SyncWorkspace | null>(
    null,
  );
  const [syncCode, setSyncCode] = useState("");
  const [syncLoading, setSyncLoading] = useState(false);
  useEffect(() => {
    getAccountStorageItem(PROFILE_KEY).then((value) => {
      if (!value) return;
      try {
        const profile = JSON.parse(value);
        setName(profile.name ?? "powersol");
        setEmail(profile.email ?? "alifat@ymail.com");
        setAvatarUri(profile.avatarUri ?? null);
      } catch {
        /* defaults */
      }
    });
    getAccountStorageItem(ACCOUNTS_KEY).then((value) => {
      if (!value) return;
      try {
        const data = JSON.parse(value);
        setAccounts(data.accounts ?? []);
        setAccountCount(data.accounts?.length ?? 0);
      } catch {
        /* defaults */
      }
    });
    getAccountStorageItem(CATEGORY_GROUPS_KEY).then((value) => {
      if (!value) return;
      try {
        const data = JSON.parse(value);
        if (data && typeof data === "object")
          setCategoryGroups({ ...BUILT_IN_CATEGORY_GROUPS, ...data });
      } catch {
        /* defaults */
      }
    });
    getSyncWorkspace().then(setSyncWorkspace);
    getAccountStorageItem(SETTINGS_KEY).then((value) => {
      if (!value) return;
      try {
        const settings = JSON.parse(value);
        const legacyRates = { ...DEFAULT_RATES, ...(settings.rates ?? {}) };
        const savedRates =
          settings.rateBasis === "usd-per-unit"
            ? legacyRates
            : Object.fromEntries(
                CURRENCY_OPTIONS.map((item) => [
                  item,
                  item === "USD" ? 1 : 1 / (Number(legacyRates[item]) || 1),
                ]),
              );
        setRates(savedRates);
        setRatesUpdatedAt(settings.ratesUpdatedAt ?? null);
        setCurrency(settings.currency ?? "USD");
        setExchangeRate(
          String(
            savedRates[settings.currency ?? "USD"] ??
              settings.exchangeRate ??
              1,
          ),
        );
        setLanguage(settings.language ?? "ar");
        setThemeColor(settings.themeColor ?? "green");
        setBackground(settings.background ?? "light");
        setNotificationSound(settings.notificationSound ?? "default");
      } catch {
        /* defaults */
      }
    });
  }, []);
  async function saveProfile() {
    await setAccountStorageItem(
      PROFILE_KEY,
      JSON.stringify({ name, email, avatarUri }),
    );
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  }
  async function addCategory() {
    const nameValue = newCategoryName.trim();
    if (!nameValue) {
      Alert.alert("اسم التصنيف مطلوب", "اكتب اسم التصنيف أولًا.");
      return;
    }
    if (newCategoryType === "sub" && !newCategoryParent) {
      Alert.alert(
        "التصنيف الرئيسي مطلوب",
        "اختر التصنيف الرئيسي للتصنيف الفرعي.",
      );
      return;
    }
    const next = { ...categoryGroups };
    if (newCategoryType === "main") {
      if (next[nameValue]) {
        Alert.alert("التصنيف موجود", "هذا التصنيف الرئيسي موجود مسبقًا.");
        return;
      }
      next[nameValue] = [];
    } else {
      const children = next[newCategoryParent] ?? [];
      if (
        children.some(
          (item) =>
            item.trim().toLocaleLowerCase() === nameValue.toLocaleLowerCase(),
        )
      ) {
        Alert.alert("التصنيف موجود", "هذا التصنيف الفرعي موجود مسبقًا.");
        return;
      }
      next[newCategoryParent] = [...children, nameValue];
    }
    await setAccountStorageItem(CATEGORY_GROUPS_KEY, JSON.stringify(next));
    setCategoryGroups(next);
    setNewCategoryName("");
    setNewCategoryParent("");
    setCategoryModalVisible(false);
    Alert.alert("تمت الإضافة", "سيظهر التصنيف الجديد في قوائم العمليات.");
  }
  async function persistAccounts(nextAccounts: SavedAccount[], nextTransactions: unknown[], forceReset = false) {
    await setAccountStorageItem(
      ACCOUNTS_KEY,
      JSON.stringify({
        accounts: nextAccounts,
        transactions: nextTransactions,
      }),
    );
    const workspace = await getSyncWorkspace();
    if (workspace) {
      try {
        const remote = await pullSyncWorkspace(workspace);
        const result = await pushSyncWorkspace(remote.workspace, {
          accounts: nextAccounts,
          transactions: nextTransactions,
        });
        setSyncWorkspace(result.workspace);
      } catch {
        // Keep the corrected local data available when the network is temporarily offline.
      }
    }
    setAccounts(nextAccounts);
    setAccountCount(nextAccounts.length);
  }
  function resetTransactions(kind: "income" | "expense") {
    const label = kind === "income" ? "المقبوضات" : "المدفوعات";
    Alert.alert(
      `تصفير ${label}`,
      `سيتم حذف جميع حركات ${label} فقط، مع إبقاء الحسابات والتحويلات. لا يمكن التراجع عن ذلك.`,
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: `تصفير ${label}`,
          style: "destructive",
          onPress: async () => {
            const savedData = await getAccountStorageItem(ACCOUNTS_KEY);
            let data: { accounts?: SavedAccount[]; transactions?: any[] } = {};
            try {
              data = JSON.parse(savedData ?? "{}");
            } catch {
              /* keep empty */
            }
            const nextTransactions = (data.transactions ?? []).filter(
              (item) => item.type !== kind,
            );
            const zeroedAccounts = (data.accounts ?? accounts).map((acc: SavedAccount) => ({ ...acc, balance: 0 }));
          await persistAccounts(zeroedAccounts, nextTransactions, true);
            Alert.alert("تم التصفير", `تم حذف ${label} بنجاح.`);
          },
        },
      ],
    );
  }
  function resetAccount(account: SavedAccount) {
    Alert.alert(
      "تصفير الحساب",
      `سيتم جعل رصيد «${account.name}» صفرًا. لا يمكن التراجع عن ذلك.`,
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: "تصفير الحساب",
          style: "destructive",
          onPress: async () => {
            const savedData = await getAccountStorageItem(ACCOUNTS_KEY);
            let transactions: unknown[] = [];
            try {
              transactions = JSON.parse(savedData ?? "{}").transactions ?? [];
            } catch {
              /* keep empty */
            }
            await persistAccounts(
              accounts.map((item) => (String(item.id) === String(account.id) ? { ...item, balance: 0 } : item)),
          transactions.filter((tx: any) => String(tx.accountId) !== String(account.id) && String(tx.toAccountId) !== String(account.id)),
          true,
        );
            Alert.alert("تم التصفير", `تم تصفير ${account.name}.`);
          },
        },
      ],
    );
  }
  function openCorrection(account: SavedAccount) {
    setCorrectionAccountId(account.id);
    setCorrectionBalance(String(account.balance));
    setCorrectionReason("");
    setCorrectionModalVisible(true);
  }
  async function saveCorrection() {
    const account = accounts.find((item) => item.id === correctionAccountId);
    const target = Number(correctionBalance.replace(",", "."));
    if (!account) {
      Alert.alert("اختر الحساب", "اختر الحساب أو الصندوق المراد تصحيحه.");
      return;
    }
    if (!Number.isFinite(target) || target < 0) {
      Alert.alert("الرصيد غير صحيح", "أدخل رصيدًا صحيحًا لا يقل عن صفر.");
      return;
    }
    if (!correctionReason.trim()) {
      Alert.alert("التبرير مطلوب", "يجب كتابة تبرير إلزامي قبل تصحيح الرصيد.");
      return;
    }
    const delta = target - account.balance;
    if (delta === 0) {
      Alert.alert("لا يوجد تغيير", "الرصيد الجديد يساوي الرصيد الحالي.");
      return;
    }
    const savedData = await getAccountStorageItem(ACCOUNTS_KEY);
    let transactions: any[] = [];
    try {
      transactions = JSON.parse(savedData ?? "{}").transactions ?? [];
    } catch {
      /* keep empty */
    }
    const nextTransaction = {
      id: `correction-${Date.now()}`,
      type: delta > 0 ? "income" : "expense",
      amount: Math.abs(delta),
      title: "تصحيح رصيد",
      details: correctionReason.trim(),
      date: new Date().toISOString().slice(0, 10),
      timestamp: new Date().toISOString(),
      accountId: account.id,
      category: "تصحيح رصيد",
      currency: currency,
    };
    await persistAccounts(
      accounts.map((item) =>
        item.id === account.id ? { ...item, balance: target } : item,
      ),
      [nextTransaction, ...transactions],
    );
    setCorrectionModalVisible(false);
    Alert.alert(
      "تم تصحيح الرصيد",
      `تم تعديل ${account.name} مع حفظ التبرير ضمن الحركات.`,
    );
  }
  function resetApplication() {
    Alert.alert(
      "تصفير البرنامج",
      "سيتم حذف الحسابات والحركات والإعدادات المحلية من هذا الهاتف. لا يمكن التراجع عن هذه العملية.",
      [
        { text: "إلغاء", style: "cancel" },
        {
          text: "تصفير وحذف",
          style: "destructive",
          onPress: async () => {
            await Promise.all([
              removeAccountStorageItem(ACCOUNTS_KEY),
              removeAccountStorageItem(SETTINGS_KEY),
              removeAccountStorageItem(PROFILE_KEY),
              removeAccountStorageItem("masrofi-custom-categories-v1"),
              removeAccountStorageItem(CATEGORY_GROUPS_KEY),
              clearSyncWorkspace(),
            ]);
            setAccounts([]);
            setAccountCount(0);
            setCategoryGroups({});
            setSyncWorkspace(null);
            setName("powersol");
            setEmail("alifat@ymail.com");
            setAvatarUri(null);
            Alert.alert(
              "تم التصفير",
              "تم حذف البيانات المحلية. أعد فتح التطبيق للبدء من جديد.",
            );
          },
        },
      ],
    );
  }
  async function pickAvatar() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (!result.canceled && result.assets[0]) {
      setAvatarUri(result.assets[0].uri);
      await setAccountStorageItem(
        PROFILE_KEY,
        JSON.stringify({ name, email, avatarUri: result.assets[0].uri }),
      );
    }
  }
  function signOut() {
    Alert.alert("تسجيل الخروج", "هل تريد تسجيل الخروج من هذا الحساب؟", [
      { text: "إلغاء", style: "cancel" },
      {
        text: "تسجيل الخروج",
        style: "destructive",
        onPress: async () => {
          try {
            await logoutApi();
          } catch {
            /* Clear the local session even if the network is unavailable. */
          }
          await AsyncStorage.multiRemove(["masrofi_last_active_user", "masrofi_offline_creds", "masrofi-dashboard-v1", "masrofi-settings-v1", "masrofi-profile-v1"]).catch(() => {});
              await Promise.all([clearUserInfo(), removeSessionToken()]);
          router.replace("/login");
        },
      },
    ]);
  }
  async function saveCurrencySettings(
    nextRates = rates,
    nextCurrency = currency,
  ) {
    const selectedRate = Number(nextRates[nextCurrency]) || 1;
    setRates(nextRates);
    setExchangeRate(String(selectedRate));
    await setAccountStorageItem(
      SETTINGS_KEY,
      JSON.stringify({
        currency: nextCurrency,
        exchangeRate: selectedRate,
        rates: nextRates,
        rateBasis: "usd-per-unit",
        ratesUpdatedAt,
        ratesSource: RATE_SOURCE,
        usedCurrencies: CURRENCY_OPTIONS,
        language,
        themeColor,
        background,
        notificationSound,
      }),
    );
    setCurrencySaved(true);
    setTimeout(() => setCurrencySaved(false), 1600);
  }
  async function saveNotificationTone(value: string) {
    setNotificationSound(value);
    const existing = await getAccountStorageItem(SETTINGS_KEY);
    let current: Record<string, unknown> = {};
    try {
      current = existing ? JSON.parse(existing) : {};
    } catch {
      current = {};
    }
    await setAccountStorageItem(
      SETTINGS_KEY,
      JSON.stringify({ ...current, notificationSound: value }),
    );
  }
  async function applyLanguage() {
    await setAppLanguage(language as AppLanguage);
    await saveCurrencySettings(rates, currency);
    Alert.alert(
      language === "ar"
        ? "تم تطبيق اللغة"
        : language === "fr"
          ? "Langue appliquée"
          : "Language applied",
      language === "ar"
        ? "تم تغيير لغة الواجهات المدعومة."
        : language === "fr"
          ? "La langue des interfaces prises en charge a été modifiée."
          : "The supported interface language has been changed.",
    );
  }
  async function selectCurrency(item: string) {
    setCurrency(item);
    await saveCurrencySettings(rates, item);
  }
  async function refreshRates() {
    setRatesLoading(true);
    try {
      const apiBase = getApiBaseUrl();
      const response = await fetch(apiBase ? `${apiBase}/api/rates` : RATE_SOURCE);
      if (!response.ok) throw new Error("rates_http");
      const data = await response.json();
      const remoteRates = data?.rates && typeof data.rates === "object" ? data.rates : {};
      const nextRates = { ...rates, ...remoteRates };
      const updatedAt = new Date().toISOString();
      setRatesUpdatedAt(updatedAt);
      await setAccountStorageItem(
        SETTINGS_KEY,
        JSON.stringify({
          currency,
          exchangeRate: nextRates[currency] ?? 1,
          rates: nextRates,
          rateBasis: "usd-per-unit",
          ratesUpdatedAt: updatedAt,
          ratesSource: RATE_SOURCE,
          usedCurrencies: CURRENCY_OPTIONS,
          language,
          themeColor,
          background,
        }),
      );
      setRates(nextRates);
      setCurrencySaved(true);
      setTimeout(() => setCurrencySaved(false), 2200);
    } catch {
      Alert.alert(
        "تعذر تحديث الأسعار",
        "تحقق من اتصال الإنترنت وحاول مرة أخرى.",
      );
    } finally {
      setRatesLoading(false);
    }
  }
  
  function requestDeleteAccount(account: SavedAccount) {
    if (Number(account.balance) !== 0) {
      Alert.alert("لا يمكن حذف الصندوق", `رصيد الصندوق "${account.name}" ليس صفراً. يجب تصفيره أولاً قبل حذفه.`);
      return;
    }
    setDeleteReason("");
    setDeleteTarget(account);
  }
  async function confirmDeleteAccount() {
    if (!deleteTarget) return;
    if (!deleteReason.trim()) {
      Alert.alert("ملاحظة مطلوبة", "يرجى كتابة ملاحظة توضح سبب تصفير وحذف الصندوق.");
      return;
    }
    const nextAccounts = accounts.filter((a) => a.id !== deleteTarget.id);
    const savedData = await getAccountStorageItem(ACCOUNTS_KEY);
    let transactions: any[] = [];
    try { transactions = JSON.parse(savedData ?? "{}").transactions ?? []; } catch {}
    const deleteTx = {
      id: `delete-${Date.now()}`,
      type: "expense",
      amount: deleteTarget.balance ?? 0,
      title: "حذف صندوق",
      details: `${deleteTarget.name} (${deleteTarget.currency || "USD"}) — ${deleteReason.trim()}`,
      category: "عمليات استثنائية",
      accountId: deleteTarget.id,
      date: new Date().toISOString().slice(0, 10),
    };
    await persistAccounts(nextAccounts, [deleteTx, ...transactions]);
    setDeleteTarget(null);
    setDeleteReason("");
    Alert.alert("تم الحذف", "تم حذف الصندوق وتسجيل ملاحظة الحذف بنجاح.");
  }

  async function addAccount() {
    const nameValue = newAccountName.trim();
    if (!nameValue) {
      Alert.alert("اسم الحساب مطلوب", "اكتب اسم الحساب أو الصندوق أولًا.");
      return;
    }
    const account: SavedAccount = {
      id: `account-${Date.now()}`,
      name: nameValue,
      balance: Number(newAccountBalance) || 0,
      currency: newAccountCurrency,
      icon: "account-balance-wallet",
      color: "#287B5B",
      softColor: "#E1F2E8",
    };
    const nextAccounts = [...accounts, account];
    const savedTransactions = await getAccountStorageItem(ACCOUNTS_KEY);
    let transactions: unknown[] = [];
    try {
      transactions = JSON.parse(savedTransactions ?? "{}").transactions ?? [];
    } catch {
      /* defaults */
    }
    await setAccountStorageItem(
      ACCOUNTS_KEY,
      JSON.stringify({ accounts: nextAccounts, transactions }),
    );
    const workspace = await getSyncWorkspace();
    if (workspace) {
      try {
        const remote = await pullSyncWorkspace(workspace);
        await pushSyncWorkspace(remote.workspace, {
          accounts: nextAccounts,
          transactions: (remote.payload.transactions ??
            transactions) as unknown[],
        });
      } catch {
        /* Local save remains available if offline. */
      }
    }
    setAccounts(nextAccounts);
    setAccountCount(nextAccounts.length);
    setNewAccountName("");
    setNewAccountBalance("0");
    setAccountModalVisible(false);
  }
  async function createFamilySync() {
    setSyncLoading(true);
    try {
      const savedData = await getAccountStorageItem(ACCOUNTS_KEY);
      const local = JSON.parse(savedData ?? "{}");
      const result = await createSyncWorkspace({
        accounts: local.accounts ?? [],
        transactions: local.transactions ?? [],
      });
      setSyncWorkspace({
        spaceId: result.spaceId,
        inviteCode: result.inviteCode,
        name: result.name,
        version: result.version,
      });
      Alert.alert(
        "تم إنشاء مساحة المزامنة",
        `أرسل هذا الكود إلى زوجتك: ${result.inviteCode}`,
      );
    } catch (error) {
      Alert.alert(
        "تعذر إنشاء المزامنة",
        error instanceof Error ? error.message : "حاول مرة أخرى.",
      );
    } finally {
      setSyncLoading(false);
    }
  }
  async function joinFamilySync() {
    if (!syncCode.trim()) {
      Alert.alert(
        "الكود مطلوب",
        "أدخل كود المزامنة الذي أرسله لك الطرف الآخر.",
      );
      return;
    }
    setSyncLoading(true);
    try {
      const result = await joinSyncWorkspace(syncCode);
      await setAccountStorageItem(
        ACCOUNTS_KEY,
        JSON.stringify({
          accounts: result.payload.accounts ?? [],
          transactions: result.payload.transactions ?? [],
        }),
      );
      setSyncWorkspace({
        spaceId: result.spaceId,
        inviteCode: result.inviteCode,
        name: result.name,
        version: result.version,
      });
      setSyncCode("");
      Alert.alert(
        "تم الربط بنجاح",
        "أصبحت الحسابات والحركات مشتركة. افتح الرئيسية لرؤية البيانات.",
      );
    } catch (error) {
      Alert.alert(
        "تعذر الانضمام",
        error instanceof Error
          ? error.message
          : "تحقق من الكود وحاول مرة أخرى.",
      );
    } finally {
      setSyncLoading(false);
    }
  }
  async function shareSyncCode() {
    if (!syncWorkspace) return;
    await Share.share({
      message: `كود مزامنة حساباتي: ${syncWorkspace.inviteCode}`,
    });
  }
  async function exportBackup() {
    try {
      const [accountsData, settingsData, profileData, categoriesData] =
        await Promise.all([
          getAccountStorageItem(ACCOUNTS_KEY),
          getAccountStorageItem(SETTINGS_KEY),
          getAccountStorageItem(PROFILE_KEY),
          getAccountStorageItem(CATEGORY_GROUPS_KEY),
        ]);
      const payload = {
        format: "masrofi-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        accounts: accountsData
          ? JSON.parse(accountsData)
          : { accounts: [], transactions: [] },
        settings: settingsData ? JSON.parse(settingsData) : {},
        profile: profileData ? JSON.parse(profileData) : {},
        categoryGroups: categoriesData ? JSON.parse(categoriesData) : {},
      };
      const fileUri = `${FileSystem.cacheDirectory}masrofi-backup-${new Date().toISOString().slice(0, 10)}.json`;
      await FileSystem.writeAsStringAsync(
        fileUri,
        JSON.stringify(payload, null, 2),
      );
      if (await Sharing.isAvailableAsync())
        await Sharing.shareAsync(fileUri, {
          dialogTitle: "مشاركة نسخة احتياطية لحساباتي",
          mimeType: "application/json",
        });
      else Alert.alert("تم إنشاء النسخة", fileUri);
    } catch {
      Alert.alert("تعذر إنشاء النسخة", "تحقق من مساحة التخزين وحاول مرة أخرى.");
    }
  }
  async function importBackup() {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: "application/json",
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets[0]) return;
      const raw = await FileSystem.readAsStringAsync(result.assets[0].uri);
      const payload = JSON.parse(raw);
      if (
        payload?.format !== "masrofi-backup" ||
        !payload.accounts ||
        !Array.isArray(payload.accounts.accounts) ||
        !Array.isArray(payload.accounts.transactions)
      )
        throw new Error("invalid_backup");
      await Promise.all([
        setAccountStorageItem(ACCOUNTS_KEY, JSON.stringify(payload.accounts)),
        setAccountStorageItem(
          SETTINGS_KEY,
          JSON.stringify(payload.settings ?? {}),
        ),
        setAccountStorageItem(
          PROFILE_KEY,
          JSON.stringify(payload.profile ?? {}),
        ),
        setAccountStorageItem(
          CATEGORY_GROUPS_KEY,
          JSON.stringify(payload.categoryGroups ?? {}),
        ),
      ]);
      setAccounts(payload.accounts.accounts);
      setAccountCount(payload.accounts.accounts.length);
      setCategoryGroups(payload.categoryGroups ?? BUILT_IN_CATEGORY_GROUPS);
      Alert.alert(
        "تمت الاستعادة",
        "تمت استعادة الحسابات والحركات والإعدادات. افتح الرئيسية لرؤية البيانات.",
      );
    } catch {
      Alert.alert("تعذر استعادة النسخة", "الملف غير صالح أو لا يمكن قراءته.");
    }
  }
  function comingSoon(message: string) {
    Alert.alert("قريبًا", message);
  }
  return (
    <ScreenContainer
      containerClassName="bg-[#F5F7F4]"
      safeAreaClassName="bg-[#F5F7F4]"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Text style={styles.kicker}>حساباتي · powersol</Text>
        <View style={styles.titleRow}>
          <View style={styles.titleCopy}>
            <Text style={styles.title}>{t("settings")}</Text>
            <Text style={styles.subtitle}>
              تحكم في هوية التطبيق وطريقة استخدامه
            </Text>
          </View>
          <Pressable onPress={signOut} style={styles.logoutButton}>
            <MaterialIcons name="logout" size={18} color="#C95F52" />
            <Text style={styles.logoutButtonText}>تسجيل الخروج</Text>
          </Pressable>
        </View>
        <View style={styles.profileCard}>
          <Pressable onPress={pickAvatar} style={styles.profileAvatar}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>P</Text>
            )}
            <View style={styles.cameraBadge}>
              <MaterialIcons name="photo-camera" size={12} color="#FFFFFF" />
            </View>
          </Pressable>
          <View style={styles.profileCopy}>
            <Text style={styles.profileName}>{accountInfo.fullName || name}</Text>
            <Text style={styles.profileEmail}>{email}</Text>
          </View>
          <MaterialIcons name="verified" size={20} color="#287B5B" />
        </View>
        <Text style={styles.sectionTitle}>معلومات صاحب الحساب والأمان</Text>
        <View style={styles.card}>
          <View style={{ backgroundColor: "#F4F9F7", borderRadius: 12, padding: 12, borderWidth: 1, borderColor: "#D5E8E0", marginBottom: 10 }}>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>👤 الاسم الكامل: </Text>{accountInfo.fullName || name || "—"}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>🆔 اسم المستخدم: </Text>@{accountInfo.username}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>🎂 تاريخ الولادة: </Text>{accountInfo.birthDate || "غير محدد"}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>📱 رقم الهاتف: </Text>{accountInfo.phone}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>✉️ البريد الإلكتروني: </Text>{accountInfo.email}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right", marginBottom: 5 }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>🌍 البلد: </Text>{accountInfo.country || "غير محدد"}</Text>
            <Text style={{ fontSize: 13, color: "#1F2E28", textAlign: "right" }}><Text style={{ fontWeight: "800", color: "#0D7A5F" }}>⏳ صلاحية البرنامج: </Text>{accountInfo.expiresText}</Text>
          </View>
          <Pressable onPress={() => setPwdModalVisible(true)} style={[styles.primaryButton, { backgroundColor: "#0D7A5F" }]}><Text style={styles.primaryText}>🔐 تغيير كلمة المرور</Text><MaterialIcons name="lock-reset" size={19} color="#FFFFFF" /></Pressable>
        </View>
        <Text style={styles.sectionTitle}>بيانات صاحب التطبيق</Text>
        <View style={styles.card}>
          <Pressable onPress={pickAvatar} style={styles.photoPickerRow}>
            <MaterialIcons name="add-a-photo" size={19} color="#287B5B" />
            <Text style={styles.photoPickerText}>
              إضافة أو تغيير صورة صاحب الحساب
            </Text>
          </Pressable>
          <Text style={styles.label}>اسم المنشئ أو النشاط</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            style={styles.input}
            textAlign="right"
            placeholderTextColor="#9AA59E"
          />
          <Text style={styles.label}>البريد الإلكتروني</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            style={styles.input}
            textAlign="right"
            keyboardType="email-address"
            placeholderTextColor="#9AA59E"
          />
          <Pressable onPress={saveProfile} style={[styles.primaryButton, { backgroundColor: liveAccent }]}>
            <Text style={styles.primaryText}>
              {saved ? "تم الحفظ" : "حفظ البيانات"}
            </Text>
            <MaterialIcons
              name={saved ? "check" : "save"}
              size={18}
              color="#FFFFFF"
            />
          </Pressable>
        </View>
        <Text style={styles.sectionTitle}>العملات وسعر الصرف</Text>
        <View style={styles.card}>
          <Text style={styles.label}>العملة الأساسية للعرض</Text>
          <View style={styles.currencyRow}>
            {CURRENCY_OPTIONS.map((item) => (
              <Pressable
                key={item}
                onPress={() => selectCurrency(item)}
                style={[
                  styles.currencyChip,
                  currency === item && styles.currencyChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.currencyChipText,
                    currency === item && styles.currencyChipTextActive,
                  ]}
                >
                  {item}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>قيمة وحدة العملة بالدولار الأمريكي</Text>
          <View style={styles.rateList}>
            {CURRENCY_OPTIONS.map((item) => (
              <View key={item} style={styles.rateRow}>
                <Text style={styles.rateName}>{item}</Text>
                <TextInput
                  value={String(rates[item] ?? "")}
                  onChangeText={(value) =>
                    setRates((current) => ({
                      ...current,
                      [item]: Number(value.replace(",", ".")) || 0,
                    }))
                  }
                  style={styles.rateInput}
                  textAlign="right"
                  keyboardType="decimal-pad"
                />
              </View>
            ))}
          </View>
          <Text style={styles.helper}>
            اكتب قيمة وحدة كل عملة بالدولار. سيتم استخدامه تلقائيًا في الآلة
            الحاسبة والأرصدة والعمليات.
          </Text>
          <TextInput
            value={exchangeRate}
            onChangeText={setExchangeRate}
            style={[styles.input, { display: "none" }]}
            textAlign="right"
            keyboardType="decimal-pad"
            placeholder="مثال: 3.75"
            placeholderTextColor="#9AA59E"
          />
          <Text style={styles.helper}>
            المثال: 1 EUR = 1.08 USD. يتم استخدام هذه القيم في الآلة الحاسبة
            والأرصدة والعمليات.
          </Text>
          {ratesUpdatedAt && (
            <Text style={styles.helper}>
              آخر تحديث: {new Date(ratesUpdatedAt).toLocaleString("ar-EG")}
            </Text>
          )}
          <View style={styles.rateActions}>
            <Pressable onPress={refreshRates} style={styles.refreshButton}>
              <MaterialIcons name="refresh" size={18} color="#287B5B" />
              <Text style={styles.refreshText}>
                {ratesLoading ? "جارٍ التحديث" : "تحديث الأسعار من الإنترنت"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => saveCurrencySettings()}
              style={[styles.primaryButton, { backgroundColor: liveAccent }]}
            >
              <Text style={styles.primaryText}>
                {currencySaved ? "تم حفظ العملات" : "حفظ إعدادات العملة"}
              </Text>
              <MaterialIcons
                name={currencySaved ? "check" : "currency-exchange"}
                size={18}
                color="#FFFFFF"
              />
            </Pressable>
          </View>
        </View>
        <Text style={styles.sectionTitle}>لغة ومظهر البرنامج</Text>
        <View style={styles.card}>
          <Text style={styles.label}>{t("language")}</Text>
          <View style={styles.optionRow}>
            {LANGUAGE_OPTIONS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => setLanguage(item.id)}
                style={[
                  styles.optionChip,
                  language === item.id && styles.optionChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    language === item.id && styles.optionChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={applyLanguage} style={[styles.primaryButton, { backgroundColor: liveAccent }]}>
            <Text style={styles.primaryText}>{t("applyLanguage")}</Text>
            <MaterialIcons name="translate" size={18} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.label}>لون البرنامج</Text>
          <View style={styles.optionRow}>
            {COLOR_OPTIONS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => { setThemeColor(item.id); getAccountStorageItem(SETTINGS_KEY).then((r) => setAccountStorageItem(SETTINGS_KEY, JSON.stringify({ ...(r ? JSON.parse(r) : {}), themeColor: item.id, color: item.id }))).catch(() => {}); }}
                style={[
                  styles.optionChip,
                  themeColor === item.id && styles.optionChipActive,
                ]}
              >
                <View
                  style={[styles.colorDot, { backgroundColor: item.color }]}
                />
                <Text
                  style={[
                    styles.optionChipText,
                    themeColor === item.id && styles.optionChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.label}>خلفية البرنامج</Text>
          <View style={styles.optionRow}>
            {BACKGROUND_OPTIONS.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => { setBackground(item.id); getAccountStorageItem(SETTINGS_KEY).then((r) => setAccountStorageItem(SETTINGS_KEY, JSON.stringify({ ...(r ? JSON.parse(r) : {}), background: item.id }))).catch(() => {}); }}
                style={[
                  styles.optionChip,
                  background === item.id && styles.optionChipActive,
                ]}
              >
                <View
                  style={[styles.colorDot, { backgroundColor: item.color }]}
                />
                <Text
                  style={[
                    styles.optionChipText,
                    background === item.id && styles.optionChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={async () => {
              await saveThemeAndBgNow(themeColor, background);
              Alert.alert("تم التثبيت", "تم تثبيت لون الأزرار وشكل الخلفية بنجاح على جميع صفحات التطبيق.");
            }}
            style={{
              backgroundColor: liveAccent,
              paddingVertical: 12,
              borderRadius: 14,
              alignItems: "center",
              marginTop: 12,
              marginBottom: 4,
            }}
          >
            <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 15 }}>
              تثبيت لون الأزرار وشكل الخلفية ✓
            </Text>
          </Pressable>
          <Text style={styles.helper}>
            اختر اللغة ثم اضغط «تأكيد وتطبيق اللغة». ستتغير الواجهات المدعومة
            مباشرة، مع حفظ الاختيار للحساب الحالي.
          </Text>
        </View>
        <Text style={styles.sectionTitle}>الحسابات والتصنيفات</Text>
        <View style={styles.card}>
          <SettingRow
            icon="account-balance-wallet"
            title="إدارة الحسابات والصناديق"
            description={`${accountCount} حسابات مضافة · إضافة حساب أو صندوق جديد`}
            onPress={() => setAccountModalVisible(true)}
          />
          <Text style={styles.accountManagementTitle}>
            تصفير أو تصحيح رصيد صندوق
          </Text>
          {accounts.length === 0 ? (
            <Text style={styles.helper}>لا توجد حسابات محفوظة حاليًا.</Text>
          ) : (
            accounts.map((account) => (
              <AccountManagementRow
                key={account.id}
                account={account}
                onReset={() => resetAccount(account)} onDelete={() => requestDeleteAccount(account)}
                onCorrect={() => openCorrection(account)}
              />
            ))
          )}
          <SettingRow
            icon="label"
            title="إدارة التصنيفات"
            description="اضغط على التصنيف الرئيسي لإظهار أو إخفاء التصنيفات الفرعية"
            onPress={() => setCategoryModalVisible(true)}
          />
          <CategoryTree
            groups={categoryGroups}
            standalone={DEFAULT_CATEGORIES}
          />
        </View>
        <Text style={styles.sectionTitle}>الخصوصية والتنبيهات</Text>
        <View style={styles.card}>
          <ToggleRow
            icon="notifications-none"
            title="تنبيهات الفواتير"
            value={notifications}
            onValueChange={setNotifications}
          />
          <Text style={styles.label}>نغمة الإشعارات</Text>
          <View style={styles.optionRow}>
            {NOTIFICATION_TONES.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => saveNotificationTone(item.id)}
                style={[
                  styles.optionChip,
                  notificationSound === item.id && styles.optionChipActive,
                ]}
              >
                <Text
                  style={[
                    styles.optionChipText,
                    notificationSound === item.id &&
                      styles.optionChipTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.helper}>
            يتم تطبيق النغمة على إشعارات العمليات القادمة من الهاتف المزامَن.
          </Text>
          <ToggleRow
            icon="fingerprint"
            title="قفل التطبيق بالبصمة"
            value={biometric}
            onValueChange={setBiometric}
          />
        </View>
        <Text style={styles.sectionTitle}>المزامنة العائلية</Text>
        <View style={styles.card}>
          <Text style={styles.syncTitle}>مزامنة مباشرة بين الهاتفين</Text>
          <Text style={styles.helper}>
            لا نستخدم البريد الإلكتروني أو IMEI. ينشئ التطبيق معرّف تثبيت آمنًا
            لهذا الهاتف، ويربطه بكود الدعوة.
          </Text>
          {syncWorkspace ? (
            <>
              <View style={styles.syncCodeBox}>
                <Text style={styles.syncCodeLabel}>كود المزامنة</Text>
                <Text style={styles.syncCodeValue}>
                  {syncWorkspace.inviteCode}
                </Text>
              </View>
              <Pressable onPress={shareSyncCode} style={styles.refreshButton}>
                <MaterialIcons name="share" size={18} color="#287B5B" />
                <Text style={styles.refreshText}>إرسال الكود إلى زوجتك</Text>
              </Pressable>
            </>
          ) : (
            <Pressable onPress={createFamilySync} style={[styles.primaryButton, { backgroundColor: liveAccent }]}>
              <Text style={styles.primaryText}>
                {syncLoading ? "جارٍ الإنشاء" : "إنشاء كود مزامنة"}
              </Text>
              <MaterialIcons name="cloud-upload" size={18} color="#FFFFFF" />
            </Pressable>
          )}
          <TextInput
            value={syncCode}
            onChangeText={setSyncCode}
            style={styles.input}
            textAlign="right"
            autoCapitalize="characters"
            placeholder="أدخل كود الدعوة للانضمام"
            placeholderTextColor="#9AA59E"
          />
          <Pressable onPress={joinFamilySync} style={styles.secondaryButton}>
            <Text style={styles.secondaryText}>
              {syncLoading ? "جارٍ الربط" : "الربط بكود مزامنة"}
            </Text>
            <MaterialIcons name="link" size={18} color="#287B5B" />
          </Pressable>
        </View>
        <Text style={styles.sectionTitle}>البيانات</Text>
        <View style={styles.card}>
          <SettingRow
            icon="backup"
            title="تصدير نسخة احتياطية"
            description="حفظ الحسابات والحركات والإعدادات في ملف آمن"
            onPress={exportBackup}
          />
          <SettingRow
            icon="restore"
            title="استعادة نسخة احتياطية"
            description="استيراد ملف حساباتي واستعادة البيانات"
            onPress={importBackup}
          />
          <SettingRow
            icon="remove-circle-outline"
            title="تصفير المدفوعات"
            description="حذف كل حركات الدفع فقط مع إبقاء الحسابات والتحويلات"
            onPress={() => resetTransactions("expense")}
          />
          <SettingRow
            icon="add-circle-outline"
            title="تصفير المقبوضات"
            description="حذف كل حركات القبض فقط مع إبقاء الحسابات والتحويلات"
            onPress={() => resetTransactions("income")}
          />
          <SettingRow
            icon="delete-forever"
            title="تصفير البرنامج"
            description="حذف الحسابات والحركات والإعدادات من هذا الهاتف"
            onPress={resetApplication}
          />
          <SettingRow
            icon="logout"
            title="تسجيل الخروج"
            description="الخروج من الحساب والعودة إلى شاشة الدخول"
            onPress={signOut}
          />
          <SettingRow
            icon="menu-book"
            title="📖 دليل تشغيل البرنامج"
            description="شرح خطوة بخطوة لجميع ميزات الصناديق، السندات، التصوير، والتحويلات"
            onPress={() => setUserGuideVisible(true)}
          />
          <SettingRow
            icon="info-outline"
            title="عن التطبيق"
            description="تطبيق مصروفي — نظام متكامل لإدارة الصناديق المالية. تصميم وتطوير: أبو محمد دهيني"
            onPress={() =>
              Alert.alert(
                "عن تطبيق مصروفي",
                "تطبيق مصروفي — نظام متكامل لإدارة الصناديق المالية، متابعة المقبوضات والمدفوعات، وتوثيق الحوالات بدقة وأمان.\n\nتصميم وتطوير: أبو محمد دهيني."
              )
            }
          />
          <View style={{ marginTop: 12, backgroundColor: "#F4F9F7", borderRadius: 14, padding: 14, borderWidth: 1, borderColor: "#CFE4DC" }}>
            <Text style={{ fontSize: 13, lineHeight: 22, color: "#1F2E28", textAlign: "right" }}>
              «تطبيق مصروفي — نظام متكامل لإدارة الصناديق المالية، متابعة المقبوضات والمدفوعات، وتوثيق الحوالات بدقة وأمان.{" "}
              <Text style={{ color: "#0D7A5F", fontWeight: "900", backgroundColor: "#DFF2EA" }}>
                تصميم وتطوير: أبو محمد دهيني.
              </Text>
              »
            </Text>
          </View>
        </View>
      </ScrollView>
      <Modal visible={pwdModalVisible} transparent animationType="slide" onRequestClose={() => setPwdModalVisible(false)}><View style={{ flex: 1, backgroundColor: "rgba(15,28,22,0.55)", justifyContent: "center", padding: 18 }}><View style={{ backgroundColor: "#FFF", borderRadius: 20, padding: 18 }}><Text style={{ fontSize: 17, fontWeight: "900", color: "#0D7A5F", textAlign: "right", marginBottom: 12 }}>🔐 تغيير كلمة المرور</Text><Text style={styles.label}>كلمة المرور القديمة</Text><TextInput value={oldPassword} onChangeText={setOldPassword} secureTextEntry placeholder="كلمة المرور القديمة" style={styles.input} textAlign="right" /><Text style={styles.label}>كلمة المرور الجديدة</Text><TextInput value={newPassword} onChangeText={setNewPassword} secureTextEntry placeholder="كلمة المرور الجديدة" style={styles.input} textAlign="right" /><Text style={styles.label}>تأكيد كلمة المرور الجديدة</Text><TextInput value={confirmPassword} onChangeText={setConfirmPassword} secureTextEntry placeholder="تأكيد كلمة المرور الجديدة" style={styles.input} textAlign="right" /><View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 10 }}><Pressable onPress={handleChangePassword} disabled={pwdBusy} style={[styles.primaryButton, { flex: 1, backgroundColor: "#0D7A5F" }]}><Text style={styles.primaryText}>{pwdBusy ? "جاري الحفظ..." : "حفظ"}</Text></Pressable><Pressable onPress={() => setPwdModalVisible(false)} style={[styles.primaryButton, { flex: 1, backgroundColor: "#E5ECE9" }]}><Text style={[styles.primaryText, { color: "#1F2E28" }]}>إلغاء</Text></Pressable></View></View></View></Modal>
      <Modal
        visible={userGuideVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setUserGuideVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: "rgba(15, 28, 22, 0.55)", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: "#FFFFFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: "88%" }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#E3ECE8" }}>
              <Text style={{ fontSize: 18, fontWeight: "900", color: "#0D7A5F" }}>📖 دليل تشغيل برنامج مصروفي</Text>
              <Pressable onPress={() => setUserGuideVisible(false)} style={{ padding: 6 }}>
                <MaterialIcons name="close" size={24} color="#1A2E25" />
              </Pressable>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {[
                {
                  t: "1. إدارة الصناديق والعملات المتعددة",
                  b: "• من الواجهة الرئيسية يمكنك إنشاء صناديق مالية متعددة (مثل: دولار USD، ليرة لبنانية LBP، أو أي عملة أخرى).\n• يظهر رصيد كل صندوق بشكل مستقل ومباشر في الأعلى."
                },
                {
                  t: "2. تسجيل سندات القبض والدفع",
                  b: "• اضغط على (سند قبض) لإضافة مبلغ وارد إلى الصندوق، أو (سند دفع) لتسجيل مصروف أو دفعة صادرة.\n• حدد الصندوق، المبلغ، واختر أو اكتب اسم جهة الدفع أو المستلم لحفظه في السجل."
                },
                {
                  t: "3. تصوير العملات واستخراج الأرقام التسلسلية",
                  b: "• داخل أي سند، اضغط على زر (💵 تصوير عملة واستخراج التسلسلي) ووجّه الكاميرا نحو زاوية الرقم التسلسلي للورقة أو رزمة الأوراق.\n• سيستخرج التطبيق الأرقام التسلسلية تلقائياً ويحفظها مع الصورة داخل تفاصيل السند.\n• ينبّهك التطبيق تلقائياً إذا اختلفت عملة الصورة أو قيمتها عن الصندوق أو المبلغ المدخل."
                },
                {
                  t: "4. التحويلات المالية بين المستخدمين (P2P)",
                  b: "• اختر (تحويل مالي لمستخدم آخر)، أدخل اسم المستخدم واضغط (تحقق) للتأكد من اسمه الكامل، ثم أدخل المبلغ وأرسل الحوالة.\n• عند استلام حوالة واردة، تُوضع حصراً في الصندوق الموازي لعملتها، وتُقفل الحوالات المؤكدة لحمايتها من التعديل أو الحذف.\n• يصلك إشعار فوري بمجرد تأكيد المستلم استلام الحوالة، ويمكنك مراجعة جميع التأكيدات في (كشف تأكيدات الاستلام)."
                },
                {
                  t: "5. الكشوفات وجرد الحركات",
                  b: "• من تبويب (الكشوفات) يمكنك تصفية الحركات حسب التاريخ، الصندوق، أو العملة.\n• يعرض الكشف مجموع التحويلات الواردة لحال والتحويلات الصادرة لحال، وعند الضغط على أي تحويلة تظهر تفاصيلها الكاملة مع صور العملات المرفقة."
                }
              ].map((sec, i) => (
                <View key={"guide-" + i} style={{ backgroundColor: "#F6FAF8", borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: "#DCEAE3" }}>
                  <Text style={{ fontSize: 15, fontWeight: "800", color: "#0D7A5F", textAlign: "right", marginBottom: 6 }}>{sec.t}</Text>
                  <Text style={{ fontSize: 13, lineHeight: 21, color: "#24352E", textAlign: "right" }}>{sec.b}</Text>
                </View>
              ))}
              <View style={{ alignItems: "center", paddingVertical: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: "#0D7A5F" }}>تصميم وتطوير: أبو محمد دهيني</Text>
              </View>
            </ScrollView>
            <Pressable onPress={() => setUserGuideVisible(false)} style={{ backgroundColor: "#0D7A5F", borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 8 }}>
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>إغلاق الدليل</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      <Modal
        visible={categoryModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCategoryModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.accountSheet}>
            <Text style={styles.modalTitle}>إضافة تصنيف</Text>
            <Text style={styles.label}>نوع التصنيف</Text>
            <View style={styles.correctionAccountList}>
              <Pressable
                onPress={() => setNewCategoryType("main")}
                style={[
                  styles.correctionAccountChip,
                  newCategoryType === "main" &&
                    styles.correctionAccountChipActive,
                ]}
              >
                <Text style={styles.correctionAccountText}>تصنيف رئيسي</Text>
              </Pressable>
              <Pressable
                onPress={() => setNewCategoryType("sub")}
                style={[
                  styles.correctionAccountChip,
                  newCategoryType === "sub" &&
                    styles.correctionAccountChipActive,
                ]}
              >
                <Text style={styles.correctionAccountText}>تصنيف فرعي</Text>
              </Pressable>
            </View>
            {newCategoryType === "sub" && (
              <>
                <Text style={styles.label}>التصنيف الرئيسي</Text>
                <View style={styles.correctionAccountList}>
                  {Object.keys(categoryGroups).map((parent) => (
                    <Pressable
                      key={parent}
                      onPress={() => setNewCategoryParent(parent)}
                      style={[
                        styles.correctionAccountChip,
                        newCategoryParent === parent &&
                          styles.correctionAccountChipActive,
                      ]}
                    >
                      <Text style={styles.correctionAccountText}>{parent}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}
            <Text style={styles.label}>اسم التصنيف</Text>
            <TextInput
              value={newCategoryName}
              onChangeText={setNewCategoryName}
              style={styles.input}
              textAlign="right"
              placeholder={
                newCategoryType === "main" ? "مثال: السفر" : "مثال: تذكرة طيران"
              }
              placeholderTextColor="#9AA59E"
            />
            <View style={[styles.modalActions, { paddingBottom: 24, marginTop: 12 }]}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setCategoryModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>إلغاء</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, { backgroundColor: liveAccent }]} onPress={addCategory}>
                <Text style={styles.primaryText}>إضافة التصنيف</Text>
                <MaterialIcons name="add" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={correctionModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCorrectionModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.accountSheet}>
            <Text style={styles.modalTitle}>تصحيح رصيد الحساب</Text>
            <Text style={styles.label}>الحساب أو الصندوق</Text>
            <View style={styles.correctionAccountList}>
              {accounts.map((account) => (
                <Pressable
                  key={account.id}
                  onPress={() => {
                    setCorrectionAccountId(account.id);
                    setCorrectionBalance(String(account.balance));
                  }}
                  style={[
                    styles.correctionAccountChip,
                    correctionAccountId === account.id &&
                      styles.correctionAccountChipActive,
                  ]}
                >
                  <Text style={styles.correctionAccountText}>
                    {account.name}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>الرصيد الصحيح</Text>
            <TextInput
              value={correctionBalance}
              onChangeText={setCorrectionBalance}
              style={styles.input}
              textAlign="right"
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor="#9AA59E"
            />
            <Text style={styles.label}>عملة الصندوق</Text>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              {["USD", "LBP", "SAR", "EGP", "AED", "EUR"].map((cur) => (
                <Pressable key={cur} onPress={() => setNewAccountCurrency(cur)} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, backgroundColor: newAccountCurrency === cur ? "#1F7A54" : "#EEF4F1" }}>
                  <Text style={{ color: newAccountCurrency === cur ? "#FFF" : "#1A2E25", fontWeight: "800" }}>{cur}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={styles.label}>التبرير (إلزامي)</Text>
            <TextInput
              value={correctionReason}
              onChangeText={setCorrectionReason}
              style={[styles.input, styles.reasonInput]}
              textAlign="right"
              multiline
              placeholder="اكتب سبب تصحيح الرصيد"
              placeholderTextColor="#9AA59E"
            />
            <Text style={styles.helper}>
              سيتم حفظ التصحيح كحركة موثقة مع التبرير، ولن يتم تعديل الرصيد
              بصمت.
            </Text>
            <View style={[styles.modalActions, { paddingBottom: 24, marginTop: 12 }]}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setCorrectionModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>إلغاء</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, { backgroundColor: liveAccent }]} onPress={saveCorrection}>
                <Text style={styles.primaryText}>حفظ التصحيح</Text>
                <MaterialIcons name="check" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <Modal
        visible={accountModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAccountModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.accountSheet}>
<ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.modalTitle}>إضافة حساب أو صندوق</Text>
            <Text style={styles.label}>اسم الحساب أو الصندوق</Text>
            <TextInput
              value={newAccountName}
              onChangeText={setNewAccountName}
              style={styles.input}
              textAlign="right"
              placeholder="مثال: صندوق السيارة"
              placeholderTextColor="#9AA59E"
            />
            <Text style={styles.label}>الرصيد الافتتاحي</Text>
            <TextInput
              value={newAccountBalance}
              onChangeText={setNewAccountBalance}
              style={styles.input}
              textAlign="right"
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor="#9AA59E"
            />
            
            <Text style={styles.label}>عملة الصندوق الجديد</Text>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
              {CURRENCY_OPTIONS.map((cur) => (
                <Pressable
                  key={cur}
                  onPress={() => setNewAccountCurrency(cur)}
                  style={{
                    paddingVertical: 8,
                    paddingHorizontal: 14,
                    borderRadius: 10,
                    backgroundColor: newAccountCurrency === cur ? "#1F7A54" : "#EEF4F1",
                  }}
                >
                  <Text style={{ color: newAccountCurrency === cur ? "#FFF" : "#1A2E25", fontWeight: "800" }}>
                    {cur}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.modalActions, { paddingBottom: 24, marginTop: 12 }]}>
              <Pressable
                style={styles.modalCancel}
                onPress={() => setAccountModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>إلغاء</Text>
              </Pressable>
              <Pressable style={[styles.primaryButton, { backgroundColor: liveAccent }]} onPress={addAccount}>
                <Text style={styles.primaryText}>إضافة الحساب</Text>
                <MaterialIcons name="add" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
</ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={Boolean(deleteTarget)} transparent animationType="fade" onRequestClose={() => setDeleteTarget(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 20 }}>
          <View style={{ backgroundColor: "#FFF", borderRadius: 20, padding: 18 }}>
            <Text style={{ fontSize: 17, fontWeight: "800", textAlign: "right", marginBottom: 8 }}>حذف الصندوق: {deleteTarget?.name}</Text>
            <Text style={{ textAlign: "right", color: "#4E6359", marginBottom: 10 }}>اكتب ملاحظة توضح سبب تصفير وحذف هذا الصندوق:</Text>
            <TextInput value={deleteReason} onChangeText={setDeleteReason} placeholder="سبب الحذف..." textAlign="right" multiline style={[styles.input, { minHeight: 80 }]} />
            <View style={{ flexDirection: "row-reverse", gap: 10, marginTop: 12 }}>
              <Pressable onPress={confirmDeleteAccount} style={{ flex: 1, backgroundColor: "#C93B3B", padding: 12, borderRadius: 12, alignItems: "center" }}>
                <Text style={{ color: "#FFF", fontWeight: "800" }}>تأكيد الحذف</Text>
              </Pressable>
              <Pressable onPress={() => setDeleteTarget(null)} style={{ flex: 1, backgroundColor: "#EEF4F1", padding: 12, borderRadius: 12, alignItems: "center" }}>
                <Text style={{ fontWeight: "800" }}>إلغاء</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

function CategoryTree({
  groups,
  standalone,
}: {
  groups: Record<string, string[]>;
  standalone: string[];
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const groupedNames = new Set([
    ...Object.keys(groups),
    ...Object.values(groups).flat(),
  ]);
  return (
    <View style={styles.categoryTree}>
      {Object.entries(groups).map(([parent, children]) => (
        <View key={parent} style={styles.categoryTreeGroup}>
          <Pressable
            onPress={() =>
              setExpanded((current) => ({
                ...current,
                [parent]: !current[parent],
              }))
            }
            style={styles.categoryParentRow}
          >
            <View style={styles.categoryParentCopy}>
              <Text style={styles.categoryParentLabel}>{parent}</Text>
              <Text style={styles.categoryParentCount}>
                {children.length} فرعي
              </Text>
            </View>
            <MaterialIcons
              name={expanded[parent] ? "expand-less" : "expand-more"}
              size={20}
              color="#287B5B"
            />
          </Pressable>
          {expanded[parent] && (
            <View style={styles.categoryChildren}>
              {children.map((child) => (
                <View key={child} style={styles.subCategoryBadge}>
                  <Text style={styles.subCategoryBadgeText}>{child}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      ))}
      <View style={styles.categoryList}>
        {standalone
          .filter((item) => !groupedNames.has(item))
          .map((item) => (
            <View key={item} style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>{item}</Text>
            </View>
          ))}
      </View>
    </View>
  );
}

function AccountManagementRow({
  account,
  onReset,
  onCorrect,
  onDelete,
}: {
  account: SavedAccount;
  onReset: () => void;
  onCorrect: () => void;
  onDelete?: () => void;
}) {
  return (
    <View style={styles.accountManagementRow}>
      <View style={styles.accountManagementCopy}>
        <Text style={styles.accountManagementName}>{account.name}</Text>
        <Text style={styles.accountManagementBalance}>
          {account.balance.toFixed(2)}
        </Text>
      </View>
      <Pressable onPress={onCorrect} style={styles.correctButton}>
        <MaterialIcons name="edit" size={15} color="#287B5B" />
        <Text style={styles.correctButtonText}>تصحيح</Text>
      </Pressable>
      <Pressable onPress={onReset} style={styles.resetAccountButton}>
        <MaterialIcons name="restart-alt" size={15} color="#C95F52" />
        <Text style={styles.resetAccountText}>تصفير</Text>
      </Pressable>
        {onDelete ? (<Pressable onPress={onDelete} style={[styles.resetAccountButton, { backgroundColor: "#FDECEC", borderColor: "#F5C2C2" }]}><MaterialIcons name="delete-outline" size={16} color="#C93B3B" /><Text style={[styles.resetAccountText, { color: "#C93B3B" }]}>حذف</Text></Pressable>) : null}
    </View>
  );
}

function SettingRow({
  icon,
  title,
  description,
  onPress,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  description: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={styles.settingRow}>
      <View style={styles.rowIcon}>
        <MaterialIcons name={icon} size={19} color="#287B5B" />
      </View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDescription}>{description}</Text>
      </View>
      <MaterialIcons name="chevron-left" size={20} color="#A7B1AA" />
    </Pressable>
  );
}
function ToggleRow({
  icon,
  title,
  value,
  onValueChange,
}: {
  icon: keyof typeof MaterialIcons.glyphMap;
  title: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.rowIcon}>
        <MaterialIcons name={icon} size={19} color="#287B5B" />
      </View>
      <Text style={[styles.rowTitle, { flex: 1 }]}>{title}</Text>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: "#DDE5DF", true: "#9DD4B2" }}
        thumbColor={value ? "#287B5B" : "#FFFFFF"}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    marginBottom: 18,
  },
  titleCopy: { flex: 1 },
  logoutButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderColor: "#F0B8AF",
    backgroundColor: "#FFF4F2",
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  logoutButtonText: { color: "#C95F52", fontSize: 11, fontWeight: "800" },
  categoryTree: { marginTop: 8 },
  categoryTreeGroup: {
    borderWidth: 1,
    borderColor: "#E4ECE5",
    borderRadius: 12,
    marginBottom: 7,
    overflow: "hidden",
  },
  categoryParentRow: {
    minHeight: 46,
    paddingHorizontal: 11,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#F5FAF6",
  },
  categoryParentCopy: { flex: 1 },
  categoryParentLabel: {
    color: "#287B5B",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
  },
  categoryParentCount: {
    color: "#87938C",
    fontSize: 9,
    textAlign: "right",
    marginTop: 2,
  },
  categoryChildren: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 6,
    padding: 8,
    backgroundColor: "#FFFFFF",
  },
  accountManagementTitle: {
    color: "#596961",
    fontSize: 11,
    fontWeight: "800",
    textAlign: "right",
    marginTop: 13,
    marginBottom: 6,
  },
  accountManagementRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#EEF3EF",
    borderRadius: 12,
    padding: 8,
    marginBottom: 7,
  },
  accountManagementCopy: { flex: 1 },
  accountManagementName: {
    color: "#34453E",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
  },
  accountManagementBalance: {
    color: "#87938C",
    fontSize: 10,
    textAlign: "right",
    marginTop: 2,
  },
  correctButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#E4F4EA",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  correctButtonText: { color: "#287B5B", fontSize: 10, fontWeight: "800" },
  resetAccountButton: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 3,
    backgroundColor: "#FCE9E5",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 7,
  },
  resetAccountText: { color: "#C95F52", fontSize: 10, fontWeight: "800" },
  correctionAccountList: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 7,
    marginBottom: 8,
  },
  correctionAccountChip: {
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 8,
  },
  correctionAccountChipActive: {
    borderColor: "#287B5B",
    backgroundColor: "#E4F4EA",
  },
  correctionAccountText: { color: "#52625A", fontSize: 11, fontWeight: "700" },
  reasonInput: { minHeight: 70, textAlignVertical: "top" },
  content: { padding: 18, paddingBottom: 120 },
  kicker: {
    color: "#287B5B",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 5,
  },
  title: {
    color: "#14221F",
    fontSize: 27,
    fontWeight: "800",
    textAlign: "right",
  },
  subtitle: {
    color: "#7B8981",
    fontSize: 12,
    textAlign: "right",
    marginTop: 5,
    marginBottom: 18,
  },
  profileCard: {
    backgroundColor: "#173D32",
    borderRadius: 20,
    padding: 16,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 11,
    marginBottom: 25,
  },
  profileAvatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: "#DFF2E6",
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  avatarImage: { width: 48, height: 48, borderRadius: 16 },
  cameraBadge: {
    position: "absolute",
    bottom: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#287B5B",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: "#287B5B", fontSize: 21, fontWeight: "800" },
  profileCopy: { flex: 1 },
  profileName: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "right",
  },
  profileEmail: {
    color: "#BBD6C7",
    fontSize: 11,
    textAlign: "right",
    marginTop: 4,
  },
  sectionTitle: {
    color: "#14221F",
    fontSize: 17,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 10,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 15,
    marginBottom: 22,
  },
  photoPickerRow: {
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: "#E4F4EA",
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginBottom: 9,
  },
  photoPickerText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  label: {
    color: "#596961",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#DFE8E1",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: "#25352E",
    fontSize: 14,
    marginBottom: 10,
  },
  rateList: { flexDirection: "column", gap: 7, marginBottom: 8 },
  rateRow: { flexDirection: "row-reverse", alignItems: "center", gap: 8 },
  rateName: {
    width: 42,
    color: "#52625A",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
  },
  rateInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#DFE8E1",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: "#25352E",
    fontSize: 13,
  },
  rateActions: { gap: 8, marginTop: 8 },
  refreshButton: {
    minHeight: 43,
    borderWidth: 1,
    borderColor: "#B9DCC5",
    backgroundColor: "#F1FAF4",
    borderRadius: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  refreshText: { color: "#287B5B", fontSize: 12, fontWeight: "800" },
  currencyRow: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  optionChip: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  optionChipActive: { borderColor: "#287B5B", backgroundColor: "#E1F2E8" },
  optionChipText: { color: "#68766E", fontSize: 11, fontWeight: "700" },
  optionChipTextActive: { color: "#287B5B", fontWeight: "800" },
  colorDot: { width: 12, height: 12, borderRadius: 6 },
  currencyChip: {
    minWidth: 52,
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 11,
    paddingHorizontal: 11,
    paddingVertical: 9,
    alignItems: "center",
  },
  currencyChipActive: { borderColor: "#287B5B", backgroundColor: "#E1F2E8" },
  currencyChipText: { color: "#68766E", fontSize: 12, fontWeight: "700" },
  currencyChipTextActive: { color: "#287B5B", fontWeight: "800" },
  helper: {
    color: "#87938C",
    fontSize: 10,
    textAlign: "right",
    lineHeight: 16,
    marginBottom: 10,
  },
  categoryList: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 7,
    paddingTop: 10,
  },
  categoryBadge: {
    backgroundColor: "#F0F5F1",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  categoryBadgeText: { color: "#5F6E65", fontSize: 11, fontWeight: "700" },
  subCategoryBadge: {
    backgroundColor: "#F7FAF7",
    borderWidth: 1,
    borderColor: "#DCE6DE",
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  subCategoryBadgeText: { color: "#68766E", fontSize: 10, fontWeight: "600" },
  syncTitle: {
    color: "#25352E",
    fontSize: 15,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 5,
  },
  syncUser: {
    color: "#68766E",
    fontSize: 11,
    textAlign: "right",
    marginBottom: 8,
  },
  syncCodeBox: {
    backgroundColor: "#173D32",
    borderRadius: 14,
    padding: 14,
    marginVertical: 8,
    alignItems: "center",
  },
  syncCodeLabel: { color: "#BBD6C7", fontSize: 11 },
  syncCodeValue: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "800",
    letterSpacing: 3,
    marginTop: 5,
  },
  secondaryButton: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#B9DCC5",
    borderRadius: 12,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 5,
  },
  secondaryText: { color: "#287B5B", fontSize: 13, fontWeight: "800" },
  primaryButton: {
    backgroundColor: "#287B5B",
    borderRadius: 13,
    minHeight: 47,
    flexDirection: "row-reverse",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    marginTop: 5,
  },
  primaryText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15, 30, 24, 0.38)",
  },
  accountSheet: {
    backgroundColor: "#F8FAF8",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
  },
  modalTitle: {
    color: "#14221F",
    fontSize: 20,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 8,
  },
  modalActions: {
    flexDirection: "row-reverse",
    gap: 10,
    alignItems: "center",
    marginTop: 8,
  },
  modalCancel: {
    flex: 1,
    minHeight: 47,
    borderRadius: 13,
    backgroundColor: "#EFF3F0",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: { color: "#68766E", fontSize: 13, fontWeight: "800" },
  settingRow: {
    minHeight: 64,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#EFF2EF",
  },
  rowIcon: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#E4F4EA",
    alignItems: "center",
    justifyContent: "center",
  },
  rowCopy: { flex: 1 },
  rowTitle: {
    color: "#34453E",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "right",
  },
  rowDescription: {
    color: "#87938C",
    fontSize: 10,
    textAlign: "right",
    marginTop: 3,
  },
});
