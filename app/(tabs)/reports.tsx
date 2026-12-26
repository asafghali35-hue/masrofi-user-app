import { getAccountStorageItem } from "@/lib/account-storage";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Alert, Modal, Platform, Pressable, ScrollView, Image, StyleSheet, Text, TextInput, View } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { ScreenContainer } from "@/components/screen-container";
import { getApiBaseUrl } from "@/constants/oauth";

type Account = { id: string; name: string; balance: number; color: string; softColor: string };
type Transaction = { id: string; type: "income" | "expense" | "transfer"; amount: number; title: string; details?: string; date: string; timestamp?: string; location?: string; accountId: string; toAccountId?: string; category: string; attachments?: unknown[]; currency?: string };
const STORAGE_KEY = "masrofi-dashboard-v1";
const CATEGORY_GROUPS: Record<string, string[]> = {
  "الوقود": ["وقود سيارة", "وقود دراجة نارية", "وقود تدفئة"],
  "التنقلات": ["تاكسي", "Service", "مواصلات عامة", "مواصلات أخرى", "مواصلات"],
  "المشتريات": ["علكة", "بسكوت", "بطاطا", "مشتريات منزلية", "مشتريات شخصية"],
  "الطعام": ["مطعم", "قهوة", "مواد غذائية"],
  "الفواتير": ["كهرباء", "ماء", "إنترنت", "هاتف"],
  "المنزل": ["إيجار", "صيانة منزل", "أثاث"],
  "الصحة": ["علاج", "دواء", "طبيب"],
  "التعليم": ["مدرسة", "كتب", "دورة تدريبية"],
};
const CATEGORY_PARENT = Object.fromEntries(Object.entries(CATEGORY_GROUPS).flatMap(([parent, children]) => children.map((child) => [child, parent])));
function categoryKey(value: string) { return value.trim().replace(/\s+/g, " ").toLocaleLowerCase().replace(/^ال/, ""); }
function canonicalCategoryLabel(category?: string) {
  const value = (category || "").trim().replace(/\s+/g, " ");
  if (!value) return "عام";
  return Object.keys(CATEGORY_GROUPS).find((parent) => categoryKey(parent) === categoryKey(value)) || value;
}
function getParentCategory(category?: string) {
  const value = canonicalCategoryLabel(category);
  if (!value) return "عام";
  if (CATEGORY_PARENT[value]) return CATEGORY_PARENT[value];
  const normalized = value.toLocaleLowerCase();
  if (normalized.includes("وقود") || normalized.includes("بنزين") || normalized.includes("مازوت") || normalized.includes("ديزل")) return "الوقود";
  if (normalized.includes("تاكسي") || normalized.includes("taxi") || normalized.includes("service") || normalized.includes("تنقل") || normalized.includes("مواصل")) return "التنقلات";
  if (normalized.includes("علك") || normalized.includes("بسك") || normalized.includes("بطاط") || normalized.includes("شراء") || normalized.includes("مشتري")) return "المشتريات";
  if (normalized.includes("مطعم") || normalized.includes("طعام") || normalized.includes("أكل") || normalized.includes("قهوة")) return "الطعام";
  return value;
}
function formatNativeAmount(value: number, itemCurrency = "USD") {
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

function formatAmount(value: number, currency: string, exchangeRate: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(currency === "USD" ? value : value / exchangeRate); }
const monthName = new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric" }).format(new Date());


function normalizeArabicPhrase(text: string): string {
  return (text || "")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .split(" ")
    .map((w) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w))
    .join(" ")
    .toLowerCase();
}

function getReportAccountCurr(acc: any, tx?: any): string {
  const raw = String(tx?.currency || acc?.currency || "").trim().toUpperCase();
  if (raw && raw !== "USD") return raw;
  const label = `${acc?.name || ""} ${String(acc?.id || "")} ${String(tx?.accountId || "")}`.toLowerCase();
  if (label.includes("lbp") || label.includes("لبنان") || label.includes("ليرة") || label.includes("ل.ل")) return "LBP";
  if (label.includes("eur") || label.includes("يورو")) return "EUR";
  return raw || "USD";
}

function toUsdAmount(amount: number, curr: string, rates: Record<string, number>): number {
  const c = String(curr || "USD").toUpperCase();
  if (c === "USD") return Number(amount || 0);
  const r = Number(rates?.[c]);
  const factor = r > 1 ? 1 / r : (r > 0 ? r : (c === "LBP" ? 1 / 89500 : 1));
  return Number(amount || 0) * factor;
}

export default function ReportsScreen() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [exchangeRate, setExchangeRate] = useState(1);
  const [exchangeRates, setExchangeRates] = useState<Record<string, number>>({ USD: 1, LBP: 1 / 89500, SAR: 1 / 3.75, EGP: 1 / 50, AED: 1 / 3.67, EUR: 1.08 });
  const [typeFilter, setTypeFilter] = useState<"all" | Transaction["type"]>("all");
  const [accountFilter, setAccountFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [withLocation, setWithLocation] = useState(false);
  const [withAttachment, setWithAttachment] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<"from" | "to" | null>(null);
const [selectedReportTx, setSelectedReportTx] = useState<Transaction | null>(null);
const [transferDirFilter, setTransferDirFilter] = useState<"all" | "incoming" | "outgoing">("all");
  useFocusEffect(useCallback(() => {
    getAccountStorageItem(STORAGE_KEY).then((saved) => {
      if (!saved) return;
      try {
        const data = JSON.parse(saved);
        setAccounts(data.accounts ?? []);
        setTransactions(data.transactions ?? []);
      } catch { /* keep empty state */ }
    });
  }, []));
  useFocusEffect(useCallback(() => { getAccountStorageItem("masrofi-settings-v1").then((saved) => { if (!saved) return; try { const settings = JSON.parse(saved); const legacyRates = { USD: 1, LBP: 1 / 89500, SAR: 1 / 3.75, EGP: 1 / 50, AED: 1 / 3.67, EUR: 1.08, ...(settings.rates ?? {}) }; const nextRates = settings.rateBasis === "usd-per-unit" ? legacyRates : Object.fromEntries(Object.keys(legacyRates).map((item) => [item, item === "USD" ? 1 : 1 / (Number(legacyRates[item]) || 1)])); const nextCurrency = settings.currency ?? "USD"; setCurrency(nextCurrency); setExchangeRates(nextRates); setExchangeRate(Number(nextRates[nextCurrency]) || Number(settings.exchangeRate) || 1); } catch { /* defaults */ } }); }, []));
  const resolveTxCurrency = (item: Transaction) => {
    const acc = accounts.find((a) => a.id === item.accountId);
    const accCurr = String((acc as any)?.currency || "").toUpperCase();
    const accLabel = String(acc?.name || "").toLowerCase();
    if (accCurr === "LBP" || accLabel.includes("لبنان") || accLabel.includes("ليرة") || accLabel.includes("lbp")) return "LBP";
    if (item.currency && String(item.currency).toUpperCase() !== "USD") return String(item.currency).toUpperCase();
    if (accCurr) return accCurr;
    return item.currency || "USD";
  };
  const accountName = (id?: string) => accounts.find((account) => account.id === id)?.name ?? "غير محدد";
  const categoriesAvailable = useMemo(() => Array.from(new Set([...Object.keys(CATEGORY_GROUPS), ...transactions.map((item) => canonicalCategoryLabel(item.category))])).sort(), [transactions]);
  const currenciesAvailable = useMemo(() => Array.from(new Set(["USD", ...transactions.map((item) => item.currency || "USD")])).sort(), [transactions]);
  const filteredTransactions = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return transactions.filter((item) => {
      const accountText = `${accountName(item.accountId)} ${accountName(item.toAccountId)}`;
      const rawSearchable = `${item.title} ${item.details ?? ""} ${item.category ?? ""} ${item.location ?? ""} ${item.date ?? ""} ${item.amount ?? ""} ${item.currency ?? ""} ${accountText}`.toLocaleLowerCase();
      const searchable = rawSearchable + " " + rawSearchable.replace(/\s+/g, "");
      return (typeFilter === "all" || item.type === typeFilter)
        && (accountFilter === "all" || item.accountId === accountFilter || item.toAccountId === accountFilter)
        && (categoryFilter === "all" || canonicalCategoryLabel(item.category) === categoryFilter || getParentCategory(item.category) === categoryFilter)
        && (currencyFilter === "all" || (item.currency || "USD") === currencyFilter)
        && (!query || searchable.includes(query))
        && (!fromDate || item.date >= fromDate)
        && (!toDate || item.date <= toDate)
        && (!withLocation || Boolean(item.location))
        && (!withAttachment || Boolean(item.attachments?.length));
    });
  }, [transactions, accounts, typeFilter, accountFilter, categoryFilter, currencyFilter, currency, search, fromDate, toDate, withLocation, withAttachment]);
  const getTxUsd = useCallback((item: any) => {
    const acc = accounts.find((a) => String(a.id) === String(item.accountId));
    return toUsdAmount(Number(item.amount || 0), getReportAccountCurr(acc, item), exchangeRates);
  }, [accounts, exchangeRates]);

  const incomes = useMemo(() => filteredTransactions.filter((item) => item.type === "income").reduce((sum, item) => sum + getTxUsd(item), 0), [filteredTransactions, getTxUsd]);
  const expenses = useMemo(() => filteredTransactions.filter((item) => item.type === "expense").reduce((sum, item) => sum + getTxUsd(item), 0), [filteredTransactions, getTxUsd]);
  const isIncomingTransferItem=(i:Transaction)=>{const c=String(i.category||""),t=String(i.title||""),d=String(i.details||""),id=String(i.id||"");return c==="حوالات واردة"||c==="حوالات مستلمة"||t.startsWith("حوالة من ")||d.includes("حوالة واردة")||id.startsWith("in-");};
const isOutgoingTransferItem=(i:Transaction)=>{const c=String(i.category||""),t=String(i.title||"");return i.type==="transfer"||c==="تحويل لمستخدم"||c==="حوالات صادرة"||t.startsWith("حوالة إلى ");};
const incomingTransfersTotal=useMemo(()=>filteredTransactions.filter(isIncomingTransferItem).reduce((sum,i)=>sum+getTxUsd(i),0),[filteredTransactions,getTxUsd]);
const outgoingTransfersTotal=useMemo(()=>filteredTransactions.filter(isOutgoingTransferItem).reduce((sum,i)=>sum+getTxUsd(i),0),[filteredTransactions,getTxUsd]);
const allTransfersList=useMemo(()=>filteredTransactions.filter(i=>{const inc=isIncomingTransferItem(i),out=isOutgoingTransferItem(i);if(!inc&&!out)return false;if(transferDirFilter==="incoming")return inc;if(transferDirFilter==="outgoing")return out;return true;}),[filteredTransactions,transferDirFilter]);
const transfers = useMemo(() => filteredTransactions.filter((item) => item.type === "transfer").reduce((sum, item) => sum + getTxUsd(item), 0), [filteredTransactions, getTxUsd]);
  const categories = useMemo(() => {
    const grouped = new Map<string, number>();
    filteredTransactions.forEach((item) => {
      const parent = getParentCategory(item.category);
      grouped.set(parent, (grouped.get(parent) ?? 0) + getTxUsd(item));
    });
    return Array.from(grouped.entries()).sort((a, b) => b[1] - a[1]);
  }, [filteredTransactions, getTxUsd]);
  const totalBalance = useMemo(() => {
    if (currencyFilter !== "all") {
      return accounts
        .filter((account) => getReportAccountCurr(account) === currencyFilter)
        .reduce((sum, account) => sum + Number(account.balance || 0), 0);
    }
    return accounts.reduce((sum, account) => sum + toUsdAmount(Number(account.balance || 0), getReportAccountCurr(account), exchangeRates), 0);
  }, [accounts, currencyFilter, exchangeRates]);
  const clearFilters = () => { setTypeFilter("all"); setAccountFilter("all"); setCategoryFilter("all"); setCurrencyFilter("all"); setSearch(""); setFromDate(""); setToDate(""); setWithLocation(false); setWithAttachment(false); };
  async function printReport() {
    const reportRate = exchangeRates[currency] ?? exchangeRate;
    const reportTransactions = filteredTransactions.map((item) => ({ ...item, categoryParent: getParentCategory(item.category), amount: currency === "USD" ? item.amount : item.amount / reportRate }));
    const reportAccounts = accounts.map((account) => ({ ...account, balance: currency === "USD" ? account.balance : account.balance / reportRate }));
    const rows = filteredTransactions.map((item) => `<tr><td>${item.date}</td><td>${item.type === "income" ? "مقبوضات" : item.type === "expense" ? "مدفوعات" : "تحويل"}</td><td>${item.title}</td><td>${getParentCategory(item.category)} · ${item.category || "عام"}</td><td>${item.currency || "USD"}</td><td>${formatNativeAmount(item.amount, (item.currency && item.currency !== "USD") ? item.currency : ((accounts.find((a: any) => String(a.id) === String(item.accountId))?.currency) || (String(accounts.find((a: any) => String(a.id) === String(item.accountId))?.name || item.accountId || "").match(/lbp|لبنان|ليرة/i) ? "LBP" : (item.currency || "USD"))))}</td></tr>`).join("");
    const html = `<html dir="rtl"><head><meta charset="utf-8"><title>كشف حساباتي</title><style>body{font-family:Arial;padding:24px;color:#14221f}table{border-collapse:collapse;width:100%;margin-top:18px}th,td{border:1px solid #b8c5bc;padding:8px;text-align:right}th{background:#e4f4ea}</style></head><body><h1>حساباتي | powersol</h1><h2>كشف الحساب</h2><p>عدد الحركات: ${filteredTransactions.length} · العملة المعروضة: ${currency}</p><table><tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>التصنيف</th><th>عملة العملية</th><th>المبلغ (${currency})</th></tr>${rows}</table><p>إجمالي المقبوضات: ${formatAmount(incomes, currency, exchangeRates[currency] ?? exchangeRate)}</p><p>إجمالي المدفوعات: ${formatAmount(expenses, currency, exchangeRates[currency] ?? exchangeRate)}</p></body></html>`;
    try {
      const apiBase = getApiBaseUrl();
      const response = await fetch(`${apiBase}/api/reports/pdf`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currency, accounts: reportAccounts, transactions: reportTransactions }) });
      if (!response.ok) throw new Error("pdf_http");
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const blob = await response.blob();
        const link = document.createElement("a");
        link.href = URL.createObjectURL(blob);
        link.download = "كشف-حساباتي.pdf";
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
      } else {
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = "";
        for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
        const base64 = globalThis.btoa(binary);
        const fileUri = `${FileSystem.cacheDirectory}masrofi-report.pdf`;
        await FileSystem.writeAsStringAsync(fileUri, base64, { encoding: FileSystem.EncodingType.Base64 });
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(fileUri, { dialogTitle: "حفظ أو مشاركة كشف حساباتي PDF", mimeType: "application/pdf" });
        } else {
          Alert.alert("تم إنشاء ملف PDF", "افتح قائمة المشاركة من الهاتف لحفظ الملف.");
        }
      }
    } catch { Alert.alert("تعذر إنشاء PDF", "حاول مرة أخرى أو استخدم خيار Excel CSV."); }
  }
  async function exportExcelCsv() {
    const esc = (v: any) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const nowStr = new Date().toISOString().slice(0, 16).replace("T", " ");
    const rowsHtml = filteredTransactions
      .map((item, idx) => {
        const realCurr = resolveTxCurrency(item);
        const isInc = item.type === "income" || isIncomingTransferItem(item);
        const isOut = item.type === "expense" || isOutgoingTransferItem(item);
        const typeLabel = isIncomingTransferItem(item)
          ? "تحويلة واردة"
          : isOutgoingTransferItem(item)
          ? "تحويلة صادرة"
          : item.type === "income"
          ? "مقبوضات"
          : "مدفوعات";
        const typeBg = isInc ? "#E6F4EA" : isOut ? "#FCE8E6" : "#F3E8FD";
        const typeColor = isInc ? "#137333" : isOut ? "#C5221F" : "#6A1B9A";
        const rowBg = idx % 2 === 0 ? "#FFFFFF" : "#F8FBFA";
        const imgCount = Array.isArray(item.attachments)
          ? item.attachments.filter((a: any) => a && a.type === "image" && a.uri).length
          : 0;
        const usdVal = getTxUsd(item);

        return `<tr style="background-color:${rowBg};">
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;font-weight:bold;">${idx + 1}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;mso-number-format:'\@';white-space:nowrap;">${esc(item.date)}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;background-color:${typeBg};color:${typeColor};font-weight:bold;">${esc(typeLabel)}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:right;font-weight:bold;color:#1F2E28;">${esc(accountName(item.accountId))}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:right;">${esc(item.title)}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;font-weight:bold;color:${typeColor};mso-number-format:'\@';">${esc(formatNativeAmount(item.amount, realCurr))}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;color:#37474F;">${usdVal.toFixed(2)}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:right;color:#263238;font-size:12px;">${esc(item.details || "—")}</td>
          <td style="border:1px solid #CFD8DC;padding:8px;text-align:center;">${imgCount > 0 ? "📷 " + imgCount + " صورة" : "—"}</td>
        </tr>`;
      })
      .join("");

    const htmlExcel = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org">
<head><meta charset="utf-8" /></head>
<body dir="rtl" style="font-family:Tahoma,Arial,sans-serif;">
  <table style="border-collapse:collapse;width:100%;">
    <tr>
      <td colspan="9" style="background-color:#0D7A5F;color:#FFFFFF;font-size:18px;font-weight:bold;padding:14px;text-align:center;border:1px solid #0B6B53;">
        كشف الحسابات والحركات المالية التفصيلي — تطبيق مصروفي (تصميم وتطوير: أبو محمد دهيني)
      </td>
    </tr>
    <tr>
      <td colspan="9" style="background-color:#E8F5F0;color:#0D7A5F;font-size:12px;font-weight:bold;padding:8px;text-align:center;border:1px solid #B7DFD2;">
        تاريخ التصدير: ${esc(nowStr)} | عدد الحركات: ${filteredTransactions.length} | العملة المرجعية: ${esc(currency)}
      </td>
    </tr>
    <tr><td colspan="9" style="height:8px;"></td></tr>
    <tr>
      <td colspan="2" style="background-color:#E6F4EA;color:#137333;font-weight:bold;padding:10px;text-align:center;border:1px solid #A8DAB5;">
        إجمالي المقبوضات: ${income.toFixed(2)}
      </td>
      <td colspan="2" style="background-color:#FCE8E6;color:#C5221F;font-weight:bold;padding:10px;text-align:center;border:1px solid #F6AEA9;">
        إجمالي المدفوعات: ${expense.toFixed(2)}
      </td>
      <td colspan="2" style="background-color:#E0F2F1;color:#00695C;font-weight:bold;padding:10px;text-align:center;border:1px solid #80CBC4;">
        تحويلات واردة: ${incomingTransfersTotal.toFixed(2)}
      </td>
      <td colspan="2" style="background-color:#F3E8FD;color:#6A1B9A;font-weight:bold;padding:10px;text-align:center;border:1px solid #CE93D8;">
        تحويلات صادرة: ${outgoingTransfersTotal.toFixed(2)}
      </td>
      <td style="background-color:#FFF8E1;color:#E65100;font-weight:bold;padding:10px;text-align:center;border:1px solid #FFE082;">
        الصافي: ${(income - expense).toFixed(2)}
      </td>
    </tr>
    <tr><td colspan="9" style="height:10px;"></td></tr>
    <tr style="background-color:#143D32;color:#FFFFFF;font-weight:bold;text-align:center;">
      <th style="border:1px solid #0F2E26;padding:10px;width:45px;">#</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:120px;">التاريخ</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:110px;">النوع</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:140px;">الصندوق / الحساب</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:200px;">البيان والجهة</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:140px;">المبلغ الأصلي</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:110px;">المعادل (USD)</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:260px;">التفاصيل والأرقام التسلسلية</th>
      <th style="border:1px solid #0F2E26;padding:10px;width:100px;">المرفقات</th>
    </tr>
    ${rowsHtml}
  </table>
</body>
</html>`;

    try {
      if (Platform.OS === "web" && typeof document !== "undefined") {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([htmlExcel], { type: "application/vnd.ms-excel;charset=utf-8" }));
        link.download = "كشف-حساب-مصروفي.xls";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
        return;
      }
      const fileUri = `${FileSystem.cacheDirectory}masrofi-report-${Date.now()}.xls`;
      await FileSystem.writeAsStringAsync(fileUri, htmlExcel, { encoding: FileSystem.EncodingType.UTF8 });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(fileUri, {
          dialogTitle: "فتح أو مشاركة كشف الحساب الملون (Excel)",
          mimeType: "application/vnd.ms-excel",
        });
      } else {
        Alert.alert("تم إنشاء الكشف", "تم حفظ الكشف المنسق داخل مجلد التطبيق.");
      }
    } catch {
      Alert.alert("خطأ", "تعذر إنشاء ملف Excel المنسق. حاول مرة أخرى.");
    }
  }
  return <ScreenContainer containerClassName="bg-[#F5F7F4]" safeAreaClassName="bg-[#F5F7F4]"><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
    <Text style={styles.kicker}>حساباتي · powersol</Text>
    <Text style={styles.title}>الكشوفات والتقارير</Text>
    <View style={styles.subtitleRow}><Text style={styles.subtitle}>{monthName} · ملخص مالي واضح</Text><View style={styles.exportActions}><Pressable onPress={printReport} style={styles.printButton}><MaterialIcons name="picture-as-pdf" size={16} color="#287B5B" /><Text style={styles.printText}>PDF</Text></Pressable><Pressable onPress={exportExcelCsv} style={styles.excelButton}><MaterialIcons name="table-view" size={16} color="#4D6FAE" /><Text style={styles.excelText}>Excel</Text></Pressable></View></View>
    <View style={styles.filterCard}>
      <View style={styles.filterHeader}><Text style={styles.filterTitle}>فلترة الكشف</Text><Pressable onPress={clearFilters}><Text style={styles.clearText}>مسح الكل</Text></Pressable></View>
      <TextInput value={search} onChangeText={setSearch} style={styles.searchInput} textAlign="right" placeholder="بحث شامل: رقم تسلسلي، دافع، قابض، محوّل إليه، تاريخ، مبلغ..." placeholderTextColor="#9AA59E" />
      <Text style={styles.filterLabel}>نوع العملية</Text><View style={styles.chipRow}><FilterChip label="الكل" active={typeFilter === "all"} onPress={() => setTypeFilter("all")} /><FilterChip label="مقبوضات" active={typeFilter === "income"} onPress={() => setTypeFilter("income")} /><FilterChip label="مدفوعات" active={typeFilter === "expense"} onPress={() => setTypeFilter("expense")} /><FilterChip label="تحويلات" active={typeFilter === "transfer"} onPress={() => setTypeFilter("transfer")} /></View>
      <Text style={styles.filterLabel}>الحساب أو الصندوق</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalChips}><FilterChip label="الكل" active={accountFilter === "all"} onPress={() => setAccountFilter("all")} />{accounts.map((account) => <FilterChip key={account.id} label={account.name} active={accountFilter === account.id} onPress={() => setAccountFilter(account.id)} />)}</ScrollView>
      <Text style={styles.filterLabel}>التصنيف</Text><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalChips}><FilterChip label="الكل" active={categoryFilter === "all"} onPress={() => setCategoryFilter("all")} />{categoriesAvailable.map((item) => <FilterChip key={item} label={item} active={categoryFilter === item} onPress={() => setCategoryFilter(item)} />)}</ScrollView>
      {currenciesAvailable.length > 0 && <><Text style={styles.filterLabel}>العملة المسجلة</Text><View style={styles.chipRow}><FilterChip label="الكل" active={currencyFilter === "all"} onPress={() => setCurrencyFilter("all")} />{currenciesAvailable.map((item) => <FilterChip key={item} label={item} active={currencyFilter === item} onPress={() => setCurrencyFilter(item)} />)}</View></>}
      <Text style={styles.filterLabel}>الفترة الزمنية</Text><View style={styles.dateRow}><Pressable onPress={() => setCalendarTarget("from")} style={styles.dateInput}><Text style={fromDate ? styles.dateValue : styles.datePlaceholder}>{fromDate || "من تاريخ"}</Text><MaterialIcons name="calendar-today" size={16} color="#287B5B" /></Pressable><Pressable onPress={() => setCalendarTarget("to")} style={styles.dateInput}><Text style={toDate ? styles.dateValue : styles.datePlaceholder}>{toDate || "إلى تاريخ"}</Text><MaterialIcons name="calendar-today" size={16} color="#287B5B" /></Pressable></View>
      <View style={styles.chipRow}><FilterChip label="بها موقع" active={withLocation} onPress={() => setWithLocation((value) => !value)} /><FilterChip label="بها مرفق" active={withAttachment} onPress={() => setWithAttachment((value) => !value)} /></View>
      <Text style={styles.resultCount}>عرض {filteredTransactions.length} من أصل {transactions.length} حركة</Text>
    </View>
    <View style={styles.balanceCard}><Text style={styles.cardLabel}>إجمالي الأرصدة الحالية</Text><Text style={styles.balance}>{(currencyFilter !== "all" ? formatNativeAmount(totalBalance, currencyFilter) : formatAmount(totalBalance, currency, exchangeRates[currency] ?? exchangeRate))}</Text><Text style={styles.balanceHint}>{currencyFilter !== "all" ? `مجموع صناديق وحسابات ${currencyFilter} فقط` : `مجموع كل الصناديق والحسابات · ${currency}`}</Text></View>
    <View style={styles.grid}><Summary label="المقبوضات" value={incomes} currency={currency} exchangeRate={exchangeRates[currency] ?? exchangeRate} color="#287B5B" icon="arrow-downward" /><Summary label="المدفوعات" value={expenses} currency={currency} exchangeRate={exchangeRates[currency] ?? exchangeRate} color="#C95F52" icon="arrow-upward" /><Summary label="تحويلات واردة" value={incomingTransfersTotal} currency={currency} exchangeRate={exchangeRates[currency] ?? exchangeRate} color="#0D7A5F" icon="call-received" /><Summary label="تحويلات صادرة" value={outgoingTransfersTotal} currency={currency} exchangeRate={exchangeRates[currency] ?? exchangeRate} color="#7D65A8" icon="call-made" /><Summary label="الصافي" value={incomes - expenses} currency={currency} exchangeRate={exchangeRates[currency] ?? exchangeRate} color="#4D6FAE" icon="account-balance" /></View>
    <Text style={styles.sectionTitle}>توزيع جميع الحركات حسب التصنيف</Text>
    <View style={styles.card}>{categories.length === 0 ? <Text style={styles.empty}>لا توجد حركات مصنفة بعد</Text> : categories.map(([category, value]) => <View key={category} style={styles.categoryRow}><View style={styles.categoryTop}><Text style={styles.categoryName}>{category}</Text><Text style={styles.categoryValue}>{formatAmount(value, currency, exchangeRates[currency] ?? exchangeRate)}</Text></View><View style={styles.track}><View style={[styles.fill, { width: `${Math.max(8, Math.round((value / Math.max(incomes + expenses + transfers, 1)) * 100))}%` }]} /></View></View>)}</View>
    <Text style={styles.sectionTitle}>سجل التحويلات الصادرة والواردة ({allTransfersList.length})</Text><View style={styles.card}><View style={[styles.chipRow,{marginBottom:10}]}><FilterChip label="الكل" active={transferDirFilter==="all"} onPress={()=>setTransferDirFilter("all")} /><FilterChip label="📥 واردة فقط" active={transferDirFilter==="incoming"} onPress={()=>setTransferDirFilter("incoming")} /><FilterChip label="📤 صادرة فقط" active={transferDirFilter==="outgoing"} onPress={()=>setTransferDirFilter("outgoing")} /></View>{allTransfersList.length===0?<Text style={styles.empty}>لا توجد تحويلات ضمن الفلاتر الحالية.</Text>:allTransfersList.map(item=>{const isInc=isIncomingTransferItem(item),hasImg=Array.isArray(item.attachments)&&item.attachments.some((a:any)=>a&&typeof a==="object"&&a.type==="image"&&a.uri);return(<Pressable key={"tr-"+item.id} onPress={()=>setSelectedReportTx(item)} style={styles.ledgerRow}><View style={[styles.ledgerIcon,{backgroundColor:isInc?"#E4F4EA":"#F0EBFA"}]}><MaterialIcons name={isInc?"call-received":"call-made"} size={16} color={isInc?"#287B5B":"#7D65A8"} /></View><View style={styles.ledgerCopy}><Text style={styles.ledgerTitle}>{item.title}</Text><Text style={styles.ledgerMeta}>{isInc?"تحويلة واردة":"تحويلة صادرة"} · {item.date} · {accountName(item.accountId)} {hasImg?"· 📷 صورة":""}</Text></View><Text style={[styles.ledgerAmount,{color:isInc?"#287B5B":"#7D65A8"}]}>{formatNativeAmount(item.amount, resolveTxCurrency(item))}</Text></Pressable>);})}</View><Text style={styles.sectionTitle}>جرد المقبوضات والمدفوعات والتحويلات</Text>
    <View style={styles.card}>{filteredTransactions.length === 0 ? <Text style={styles.empty}>لا توجد حركات مطابقة للفلاتر الحالية</Text> : filteredTransactions.map((item) => <Pressable key={item.id} onPress={()=>setSelectedReportTx(item)} style={styles.ledgerRow}><View style={[styles.ledgerIcon, { backgroundColor: item.type === "income" ? "#E4F4EA" : item.type === "expense" ? "#FCE9E5" : "#F0EBFA" }]}><MaterialIcons name={item.type === "income" ? "arrow-downward" : item.type === "expense" ? "arrow-upward" : "swap-horiz"} size={16} color={item.type === "income" ? "#287B5B" : item.type === "expense" ? "#C95F52" : "#7D65A8"} /></View><View style={styles.ledgerCopy}><Text style={styles.ledgerTitle}>{item.title}</Text><Text style={styles.ledgerMeta}>{item.type === "income" ? "مقبوضات" : item.type === "expense" ? "مدفوعات" : "تحويل"} · {item.category || "عام"} · {item.date} · عملة العملية: {item.currency || "USD"} · {accountName(item.accountId)}{item.toAccountId ? ` ← ${accountName(item.toAccountId)}` : ""}</Text>{item.location && <Text style={styles.ledgerLocation}>الموقع: {item.location}</Text>}</View><Text style={[styles.ledgerAmount, { color: item.type === "income" ? "#287B5B" : item.type === "expense" ? "#C95F52" : "#7D65A8" }]}>{formatNativeAmount(item.amount, (item.currency && item.currency !== "USD") ? item.currency : ((accounts.find((a: any) => String(a.id) === String(item.accountId))?.currency) || (String(accounts.find((a: any) => String(a.id) === String(item.accountId))?.name || item.accountId || "").match(/lbp|لبنان|ليرة/i) ? "LBP" : (item.currency || "USD"))))}</Text></Pressable>)}</View>
    <Text style={styles.sectionTitle}>أرصدة الحسابات</Text>
    <View style={styles.card}>{accounts.map((account) => <View key={account.id} style={styles.accountRow}><View style={[styles.dot, { backgroundColor: account.color }]} /><Text style={styles.accountName}>{account.name}</Text><Text style={styles.accountValue}>{formatNativeAmount(Number(account.balance || 0), getReportAccountCurr(account))}</Text></View>)}</View>
    <Text style={styles.note}>يمكنك الضغط على أي حركة من الرئيسية لتعديلها أو حذفها وإنشاء إيصال جديد.</Text>
  </ScrollView><Modal visible={selectedReportTx!==null} transparent animationType="slide" onRequestClose={()=>setSelectedReportTx(null)}><View style={styles.calendarBackdrop}><View style={[styles.calendarSheet,{maxHeight:"85%"}]}><View style={styles.calendarHeader}><Text style={styles.calendarTitle}>تفاصيل التحويلة والحركة</Text><Pressable onPress={()=>setSelectedReportTx(null)} style={{padding:6}}><MaterialIcons name="close" size={22} color="#14221F" /></Pressable></View>{selectedReportTx&&(()=>{const isInc=isIncomingTransferItem(selectedReportTx),isOut=isOutgoingTransferItem(selectedReportTx),imgs=Array.isArray(selectedReportTx.attachments)?selectedReportTx.attachments.filter((a:any)=>a&&typeof a==="object"&&a.type==="image"&&a.uri):[];return(<ScrollView showsVerticalScrollIndicator={false}><View style={{backgroundColor:"#F4F9F7",borderRadius:14,padding:14,marginBottom:12,borderWidth:1,borderColor:"#D5E8E0"}}><Text style={{fontSize:16,fontWeight:"800",color:"#14221F",textAlign:"right"}}>{selectedReportTx.title}</Text><Text style={{fontSize:20,fontWeight:"800",color:isInc?"#287B5B":"#7D65A8",textAlign:"right",marginTop:6}}>{formatNativeAmount(selectedReportTx.amount, resolveTxCurrency(selectedReportTx))}</Text><Text style={{fontSize:12,color:"#4A5A53",textAlign:"right",marginTop:6}}>النوع: {isInc?"📥 تحويلة واردة":isOut?"📤 تحويلة صادرة":selectedReportTx.type==="income"?"مقبوضات":"مدفوعات"}</Text><Text style={{fontSize:12,color:"#4A5A53",textAlign:"right",marginTop:4}}>الصندوق: {accountName(selectedReportTx.accountId)} · {selectedReportTx.date}</Text>{selectedReportTx.details?<Text style={{fontSize:13,color:"#1F2E28",textAlign:"right",marginTop:8,paddingTop:8,borderTopWidth:1,borderTopColor:"#DCEAE3"}}>{selectedReportTx.details}</Text>:null}</View>{imgs.length>0?imgs.map((a:any,idx:number)=>(<View key={"att-"+idx} style={{marginBottom:10,borderRadius:12,overflow:"hidden",borderWidth:1,borderColor:"#DCEAE3"}}><Image source={{uri:String(a.uri)}} style={{width:"100%",height:220}} resizeMode="contain" />{a.name?<Text style={{padding:8,fontSize:12,color:"#4A5A53",textAlign:"right"}}>{a.name}</Text>:null}</View>)):<Text style={{textAlign:"center",color:"#7B8981",fontSize:12,marginVertical:10}}>لا توجد صور مرفقة.</Text>}</ScrollView>);})()}<Pressable onPress={()=>setSelectedReportTx(null)} style={styles.calendarCancel}><Text style={styles.calendarCancelText}>إغلاق</Text></Pressable></View></View></Modal><CalendarModal visible={calendarTarget !== null} value={calendarTarget === "from" ? fromDate : toDate} onClose={() => setCalendarTarget(null)} onSelect={(value) => { if (calendarTarget === "from") setFromDate(value); if (calendarTarget === "to") setToDate(value); setCalendarTarget(null); }} /></ScreenContainer>;
}

function CalendarModal({ visible, value, onClose, onSelect }: { visible: boolean; value: string; onClose: () => void; onSelect: (value: string) => void }) {
  const initial = value ? new Date(`${value}T12:00:00`) : new Date();
  const [month, setMonth] = useState(new Date(initial.getFullYear(), initial.getMonth(), 1));
  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: days }, (_, index) => index + 1)];
  return <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}><View style={styles.calendarBackdrop}><View style={styles.calendarSheet}><View style={styles.calendarHeader}><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><MaterialIcons name="chevron-right" size={24} color="#287B5B" /></Pressable><Text style={styles.calendarTitle}>{new Intl.DateTimeFormat("ar-EG", { month: "long", year: "numeric" }).format(month)}</Text><Pressable onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><MaterialIcons name="chevron-left" size={24} color="#287B5B" /></Pressable></View><View style={styles.calendarGrid}>{["أح", "اث", "ثل", "أر", "خم", "جم", "سب"].map((day) => <Text key={day} style={styles.calendarWeekday}>{day}</Text>)}{cells.map((day, index) => day ? <Pressable key={`${month.toISOString()}-${day}`} onPress={() => onSelect(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`)} style={styles.calendarDay}><Text style={styles.calendarDayText}>{day}</Text></Pressable> : <View key={`empty-${index}`} style={styles.calendarDay} />)}</View><Pressable onPress={onClose} style={styles.calendarCancel}><Text style={styles.calendarCancelText}>إلغاء</Text></Pressable></View></View></Modal>;
}

function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) { return <Pressable onPress={onPress} style={[styles.filterChip, active && styles.filterChipActive]}><Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{label}</Text></Pressable>; }

function Summary({ label, value, currency, exchangeRate, color, icon }: { label: string; value: number; currency: string; exchangeRate: number; color: string; icon: keyof typeof MaterialIcons.glyphMap }) { return <View style={styles.summary}><View style={[styles.summaryIcon, { backgroundColor: `${color}18` }]}><MaterialIcons name={icon} size={17} color={color} /></View><Text style={styles.summaryLabel}>{label}</Text><Text style={[styles.summaryValue, { color }]}>{formatAmount(value, currency, exchangeRate)}</Text></View>; }

const styles = StyleSheet.create({ content: { padding: 18, paddingBottom: 120 }, kicker: { color: "#287B5B", fontSize: 12, fontWeight: "800", textAlign: "right", marginBottom: 5 }, title: { color: "#14221F", fontSize: 26, fontWeight: "800", textAlign: "right" }, subtitle: { color: "#7B8981", fontSize: 12, textAlign: "right", marginTop: 5, marginBottom: 18 }, subtitleRow: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, exportActions: { flexDirection: "row-reverse", alignItems: "center", gap: 6 }, printButton: { flexDirection: "row-reverse", alignItems: "center", gap: 5, backgroundColor: "#E4F4EA", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }, printText: { color: "#287B5B", fontSize: 11, fontWeight: "800" }, excelButton: { flexDirection: "row-reverse", alignItems: "center", gap: 5, backgroundColor: "#E9F0FC", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 }, excelText: { color: "#4D6FAE", fontSize: 11, fontWeight: "800" }, filterCard: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 15, marginBottom: 16 }, filterHeader: { flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }, filterTitle: { color: "#25352E", fontSize: 15, fontWeight: "800" }, clearText: { color: "#C95F52", fontSize: 11, fontWeight: "800" }, searchInput: { borderWidth: 1, borderColor: "#DFE8E1", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: "#25352E", fontSize: 12, marginBottom: 8 }, filterLabel: { color: "#68766E", fontSize: 11, fontWeight: "800", textAlign: "right", marginTop: 8, marginBottom: 6 }, chipRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 6 }, horizontalChips: { flexDirection: "row-reverse", gap: 6, paddingBottom: 2 }, filterChip: { borderWidth: 1, borderColor: "#DCE6DE", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 8, backgroundColor: "#FFFFFF" }, filterChipActive: { borderColor: "#287B5B", backgroundColor: "#E1F2E8" }, filterChipText: { color: "#68766E", fontSize: 10, fontWeight: "700" }, filterChipTextActive: { color: "#287B5B", fontWeight: "800" }, dateRow: { flexDirection: "row-reverse", gap: 7 }, dateInput: { flex: 1, borderWidth: 1, borderColor: "#DFE8E1", borderRadius: 10, paddingHorizontal: 9, paddingVertical: 9, flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }, dateValue: { color: "#25352E", fontSize: 11 }, datePlaceholder: { color: "#9AA59E", fontSize: 11 }, resultCount: { color: "#87938C", fontSize: 10, textAlign: "right", marginTop: 10 }, calendarBackdrop: { flex: 1, backgroundColor: "rgba(15,30,24,0.38)", justifyContent: "center", padding: 20 }, calendarSheet: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18 }, calendarHeader: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }, calendarTitle: { color: "#25352E", fontSize: 16, fontWeight: "800" }, calendarGrid: { flexDirection: "row", flexWrap: "wrap" }, calendarWeekday: { width: "14.28%", textAlign: "center", color: "#87938C", fontSize: 10, paddingVertical: 7 }, calendarDay: { width: "14.28%", height: 40, alignItems: "center", justifyContent: "center" }, calendarDayText: { color: "#25352E", fontSize: 13 }, calendarCancel: { alignItems: "center", backgroundColor: "#F0F5F1", borderRadius: 10, paddingVertical: 10, marginTop: 10 }, calendarCancelText: { color: "#68766E", fontWeight: "800", fontSize: 12 }, balanceCard: { backgroundColor: "#173D32", borderRadius: 22, padding: 20, marginBottom: 12 }, cardLabel: { color: "#BBD6C7", fontSize: 12, textAlign: "right" }, balance: { color: "#FFFFFF", fontSize: 30, fontWeight: "800", textAlign: "right", marginTop: 8 }, balanceHint: { color: "#A7C4B6", fontSize: 11, textAlign: "right", marginTop: 6 }, grid: { flexDirection: "row-reverse", gap: 8, marginBottom: 24 }, summary: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 16, padding: 12, minHeight: 105 }, summaryIcon: { width: 30, height: 30, borderRadius: 10, alignItems: "center", justifyContent: "center", alignSelf: "flex-end" }, summaryLabel: { color: "#6C7B72", fontSize: 11, textAlign: "right", marginTop: 9 }, summaryValue: { fontSize: 15, fontWeight: "800", textAlign: "right", marginTop: 5 }, sectionTitle: { color: "#14221F", fontSize: 18, fontWeight: "800", textAlign: "right", marginBottom: 10 }, card: { backgroundColor: "#FFFFFF", borderRadius: 18, padding: 15, marginBottom: 23 }, categoryRow: { backgroundColor: "#FAFCFA", borderRadius: 12, padding: 11, marginBottom: 9, borderWidth: 1, borderColor: "#EEF3EF" }, categoryTop: { flexDirection: "row-reverse", justifyContent: "space-between", marginBottom: 7 }, categoryName: { color: "#34453E", fontSize: 12, fontWeight: "700" }, categoryValue: { color: "#6A7770", fontSize: 12 }, track: { height: 7, borderRadius: 8, backgroundColor: "#EDF2EE", overflow: "hidden" }, fill: { height: "100%", backgroundColor: "#C95F52", borderRadius: 8, alignSelf: "flex-end" }, ledgerRow: { flexDirection: "row-reverse", alignItems: "center", gap: 9, minHeight: 68, marginBottom: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#FAFCFA", borderWidth: 1, borderColor: "#EEF3EF" }, ledgerIcon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" }, ledgerCopy: { flex: 1 }, ledgerTitle: { color: "#34453E", fontSize: 12, fontWeight: "800", textAlign: "right" }, ledgerMeta: { color: "#819087", fontSize: 10, textAlign: "right", marginTop: 3 }, ledgerLocation: { color: "#9AA59E", fontSize: 9, textAlign: "right", marginTop: 2 }, ledgerAmount: { fontSize: 12, fontWeight: "800", minWidth: 70, textAlign: "left" }, accountRow: { flexDirection: "row-reverse", alignItems: "center", minHeight: 46, marginBottom: 8, paddingHorizontal: 10, borderRadius: 12, backgroundColor: "#FAFCFA", borderWidth: 1, borderColor: "#EEF3EF" }, dot: { width: 9, height: 9, borderRadius: 5, marginLeft: 9 }, accountName: { flex: 1, color: "#34453E", textAlign: "right", fontSize: 13 }, accountValue: { color: "#14221F", fontSize: 13, fontWeight: "800" }, empty: { color: "#819087", textAlign: "right", fontSize: 13, paddingVertical: 10 }, note: { color: "#8B978F", textAlign: "center", fontSize: 11, lineHeight: 18 } });
