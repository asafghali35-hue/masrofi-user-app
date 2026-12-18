import { getAccountStorageItem } from "@/lib/account-storage";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";

import { ScreenContainer } from "@/components/screen-container";

const STORAGE_KEY = "masrofi-dashboard-v1";
const SETTINGS_KEY = "masrofi-settings-v1";
type Account = { id: string; name: string; balance: number; color?: string; softColor?: string };
type Transaction = { id: string; type: "income" | "expense" | "transfer"; amount: number; title: string; details?: string; date: string; timestamp?: string; accountId: string; toAccountId?: string; category?: string; currency?: string };
type Period = "day" | "week" | "month" | "year" | "all";

const CATEGORY_PARENT: Record<string, string> = {
  "وقود سيارة": "الوقود", "وقود دراجة نارية": "الوقود", "وقود تدفئة": "الوقود", "وقود": "الوقود",
  "تاكسي": "التنقلات", "Taxi": "التنقلات", Service: "التنقلات", "مواصلات": "التنقلات", "تنقلات": "التنقلات",
  "علكة": "المشتريات", "بسكوت": "المشتريات", "بطاطا": "المشتريات", "مشتريات منزلية": "المشتريات", "مشتريات": "المشتريات",
};
function parentCategory(category?: string) {
  const value = (category || "عام").trim();
  if (CATEGORY_PARENT[value]) return CATEGORY_PARENT[value];
  const key = value.toLocaleLowerCase().replace(/^ال/, "");
  if (key.includes("وقود") || key.includes("بنزين") || key.includes("ديزل")) return "الوقود";
  if (key.includes("مواصل") || key.includes("تنقل") || key.includes("taxi") || key.includes("service")) return "التنقلات";
  if (key.includes("مشتري") || key.includes("شراء") || key.includes("علك") || key.includes("بسك") || key.includes("بطاط")) return "المشتريات";
  return value;
}
function formatMoney(value: number, currency: string, rate: number) {
  const converted = currency === "USD" ? value : value / (rate || 1);
  return new Intl.NumberFormat("en-US", { style: "currency", currency, maximumFractionDigits: 2 }).format(converted);
}
function startDate(period: Period) {
  const date = new Date();
  if (period === "day") return date.toISOString().slice(0, 10);
  if (period === "week") { date.setDate(date.getDate() - 6); return date.toISOString().slice(0, 10); }
  if (period === "month") return new Date(date.getFullYear(), date.getMonth(), 1).toISOString().slice(0, 10);
  if (period === "year") return new Date(date.getFullYear(), 0, 1).toISOString().slice(0, 10);
  return "0000-00-00";
}

export default function AccountStatementScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [currency, setCurrency] = useState("USD");
  const [rate, setRate] = useState(1);
  const [period, setPeriod] = useState<Period>("month");
  useFocusEffect(useCallback(() => {
    getAccountStorageItem(STORAGE_KEY).then((saved) => { try { const data = JSON.parse(saved || "{}"); setAccounts(data.accounts || []); setTransactions(data.transactions || []); } catch { /* keep empty */ } });
    getAccountStorageItem(SETTINGS_KEY).then((saved) => { try { const settings = JSON.parse(saved || "{}"); const nextCurrency = settings.currency || "USD"; setCurrency(nextCurrency); setRate(Number(settings.rates?.[nextCurrency] || settings.exchangeRate) || 1); } catch { /* defaults */ } });
  }, []));
  const account = accounts.find((item) => item.id === id);
  const accountTransactions = useMemo(() => transactions.filter((item) => item.accountId === id || item.toAccountId === id), [transactions, id]);
  const filtered = useMemo(() => { const from = startDate(period); return accountTransactions.filter((item) => item.date >= from); }, [accountTransactions, period]);
  const totals = useMemo(() => filtered.reduce((result, item) => { const incoming = item.type === "income" || (item.type === "transfer" && item.toAccountId === id); const outgoing = item.type === "expense" || (item.type === "transfer" && item.accountId === id); if (incoming) result.income += item.amount; if (outgoing) result.expense += item.amount; return result; }, { income: 0, expense: 0 }), [filtered, id]);
  const categories = useMemo(() => { const map = new Map<string, number>(); filtered.forEach((item) => { const key = parentCategory(item.category); map.set(key, (map.get(key) || 0) + item.amount); }); return [...map.entries()].sort((a, b) => b[1] - a[1]); }, [filtered]);
  const periodLabels: { id: Period; label: string }[] = [{ id: "day", label: "يوم" }, { id: "week", label: "أسبوع" }, { id: "month", label: "شهر" }, { id: "year", label: "سنة" }, { id: "all", label: "كل الفترة" }];
  if (!account) return <ScreenContainer containerClassName="bg-[#F5F7F4]" safeAreaClassName="bg-[#F5F7F4]"><View style={styles.emptyPage}><Text style={styles.emptyTitle}>الحساب غير موجود</Text><Pressable onPress={() => router.back()} style={styles.backButton}><Text style={styles.backText}>العودة</Text></Pressable></View></ScreenContainer>;
  return <ScreenContainer containerClassName="bg-[#F5F7F4]" safeAreaClassName="bg-[#F5F7F4]"><ScrollView contentContainerStyle={styles.content}><View style={styles.header}><Pressable onPress={() => router.back()} style={styles.backIcon}><MaterialIcons name="arrow-forward" size={22} color="#287B5B" /></Pressable><View style={styles.headerCopy}><Text style={styles.kicker}>كشف حساب خاص</Text><Text style={styles.title}>{account.name}</Text></View><View style={[styles.accountIcon, { backgroundColor: account.softColor || "#E4F4EA" }]}><MaterialIcons name="account-balance-wallet" size={22} color={account.color || "#287B5B"} /></View></View><View style={styles.balanceCard}><Text style={styles.balanceLabel}>الرصيد الحالي</Text><Text style={styles.balance}>{formatMoney(account.balance, ((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any, 1)}</Text><Text style={styles.balanceHint}>كشف العمليات داخل هذا الحساب أو الصندوق</Text></View><Text style={styles.sectionTitle}>الفترة الزمنية</Text><View style={styles.periodRow}>{periodLabels.map((item) => <Pressable key={item.id} onPress={() => setPeriod(item.id)} style={[styles.periodChip, period === item.id && styles.periodChipActive]}><Text style={[styles.periodText, period === item.id && styles.periodTextActive]}>{item.label}</Text></Pressable>)}</View><View style={styles.summaryRow}><Summary label="المقبوض" value={totals.income} color="#287B5B" currency={((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any} rate={1} /><Summary label="المدفوع" value={totals.expense} color="#C95F52" currency={((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any} rate={1} /></View><Text style={styles.sectionTitle}>التجميع حسب التصنيف</Text><View style={styles.card}>{categories.length === 0 ? <Text style={styles.empty}>لا توجد حركات في الفترة المحددة</Text> : categories.map(([name, value]) => <View key={name} style={styles.categoryRow}><Text style={styles.categoryName}>{name}</Text><Text style={styles.categoryValue}>{formatMoney(value, ((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any, 1)}</Text></View>)}</View><Text style={styles.sectionTitle}>تفاصيل الحركات</Text><View style={styles.card}>{filtered.length === 0 ? <Text style={styles.empty}>لا توجد حركات في الفترة المحددة</Text> : filtered.map((item) => <View key={item.id} style={styles.transactionRow}><View style={[styles.transactionDot, { backgroundColor: item.type === "income" ? "#287B5B" : item.type === "expense" ? "#C95F52" : "#7D65A8" }]} /><View style={styles.transactionCopy}><Text style={styles.transactionTitle}>{item.title}</Text><Text style={styles.transactionMeta}>{item.type === "income" ? "مقبوضات" : item.type === "expense" ? "مدفوعات" : "تحويلات"} · {parentCategory(item.category)} · {item.category || "عام"} · {item.date}</Text>{item.details && <Text style={styles.details}>{item.details}</Text>}</View><Text style={[styles.transactionAmount, { color: item.type === "income" ? "#287B5B" : item.type === "expense" ? "#C95F52" : "#7D65A8" }]}>{formatMoney(item.amount, ((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any, 1)}</Text></View>)}</View></ScrollView></ScreenContainer>;
}
function Summary({ label, value, color, currency, rate }: { label: string; value: number; color: string; currency: string; rate: number }) { return <View style={styles.summary}><Text style={styles.summaryLabel}>{label}</Text><Text style={[styles.summaryValue, { color }]}>{formatMoney(value, ((account as any)?.currency || (account?.id?.toLowerCase().includes("lbp") ? "LBP" : "USD")) as any, 1)}</Text></View>; }
const styles = StyleSheet.create({ content: { padding: 18, paddingBottom: 100 }, header: { flexDirection: "row-reverse", alignItems: "center", gap: 10, marginBottom: 16 }, headerCopy: { flex: 1 }, kicker: { color: "#287B5B", fontSize: 11, fontWeight: "800", textAlign: "right" }, title: { color: "#14221F", fontSize: 25, fontWeight: "800", textAlign: "right", marginTop: 3 }, backIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: "#E4F4EA", alignItems: "center", justifyContent: "center" }, accountIcon: { width: 48, height: 48, borderRadius: 15, alignItems: "center", justifyContent: "center" }, balanceCard: { backgroundColor: "#173D32", borderRadius: 22, padding: 20, marginBottom: 20 }, balanceLabel: { color: "#BBD6C7", fontSize: 12, textAlign: "right" }, balance: { color: "#FFFFFF", fontSize: 29, fontWeight: "800", textAlign: "right", marginTop: 8 }, balanceHint: { color: "#A7C4B6", fontSize: 10, textAlign: "right", marginTop: 5 }, sectionTitle: { color: "#14221F", fontSize: 17, fontWeight: "800", textAlign: "right", marginBottom: 9, marginTop: 5 }, periodRow: { flexDirection: "row-reverse", flexWrap: "wrap", gap: 7, marginBottom: 14 }, periodChip: { borderWidth: 1, borderColor: "#DCE6DE", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: "#FFFFFF" }, periodChipActive: { borderColor: "#287B5B", backgroundColor: "#E4F4EA" }, periodText: { color: "#68766E", fontSize: 11, fontWeight: "700" }, periodTextActive: { color: "#287B5B", fontWeight: "800" }, summaryRow: { flexDirection: "row-reverse", gap: 8, marginBottom: 18 }, summary: { flex: 1, backgroundColor: "#FFFFFF", borderRadius: 15, padding: 13 }, summaryLabel: { color: "#68766E", fontSize: 11, textAlign: "right" }, summaryValue: { fontSize: 15, fontWeight: "800", textAlign: "right", marginTop: 7 }, card: { backgroundColor: "#FFFFFF", borderRadius: 17, padding: 14, marginBottom: 18 }, categoryRow: { flexDirection: "row-reverse", justifyContent: "space-between", paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#EEF3EF" }, categoryName: { color: "#34453E", fontSize: 12, fontWeight: "800" }, categoryValue: { color: "#68766E", fontSize: 12, fontWeight: "700" }, transactionRow: { flexDirection: "row-reverse", alignItems: "center", gap: 9, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: "#EEF3EF" }, transactionDot: { width: 9, height: 9, borderRadius: 5 }, transactionCopy: { flex: 1 }, transactionTitle: { color: "#34453E", fontSize: 12, fontWeight: "800", textAlign: "right" }, transactionMeta: { color: "#819087", fontSize: 10, textAlign: "right", marginTop: 3 }, details: { color: "#9AA59E", fontSize: 10, textAlign: "right", marginTop: 3 }, transactionAmount: { fontSize: 12, fontWeight: "800" }, empty: { color: "#819087", fontSize: 12, textAlign: "right", paddingVertical: 10 }, emptyPage: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30 }, emptyTitle: { color: "#34453E", fontSize: 18, fontWeight: "800", marginBottom: 15 }, backButton: { backgroundColor: "#E4F4EA", borderRadius: 10, paddingHorizontal: 18, paddingVertical: 10 }, backText: { color: "#287B5B", fontWeight: "800" } });
