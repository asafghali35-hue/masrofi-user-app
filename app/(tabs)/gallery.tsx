import React, { useCallback, useState } from "react";
import { View, Text, Pressable, ScrollView, Image, Alert, ActivityIndicator } from "react-native";
import { useFocusEffect } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as FileSystem from "expo-file-system/legacy";

type PhotoItem = { id: string; uri: string; title: string; date: string; status: string; txId: string; txTitle: string; txAmount: number; txType: string; accountId: string; attName: string };
const SERVER_BASE = "https://" + "masrofi-admin-new" + ".onrender.com";

export default function AllPhotosGalleryScreen() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const getActiveUsername = async (): Promise<string> => {
    try {
      const u1 = await AsyncStorage.getItem("masrofi_active_username");
      if (u1 && u1.trim()) return u1.trim().replace(/^@+/, "").toLowerCase();
      const raw = await AsyncStorage.getItem("masrofi_offline_creds");
      if (raw) { const p = JSON.parse(raw); if (p?.username) return String(p.username).trim().replace(/^@+/, "").toLowerCase(); }
    } catch {}
    return "";
  };

  const loadAllPhotos = useCallback(async () => {
    setLoading(true);
    try {
      const keys = await AsyncStorage.getAllKeys().catch(() => []);
      const accKeys = keys.filter((k) => k.includes("masrofi") || k.includes("account") || k.includes("workspace"));
      const found: PhotoItem[] = [];
      const seenUris = new Set<string>();
      for (const k of accKeys) {
        const raw = await AsyncStorage.getItem(k).catch(() => null);
        if (!raw) continue;
        let parsed: any = null;
        try { parsed = JSON.parse(raw); } catch {}
        const txs: any[] = Array.isArray(parsed?.transactions) ? parsed.transactions : (Array.isArray(parsed) ? parsed : []);
        for (const tx of txs) {
          const atts: any[] = Array.isArray(tx?.attachments) ? tx.attachments : [];
          for (let i = 0; i < atts.length; i++) {
            const att = atts[i];
            const uri = String(att?.uri || "");
            if (uri && (att?.type === "image" || /\.(jpg|jpeg|png|webp)$/i.test(uri)) && !seenUris.has(uri)) {
              seenUris.add(uri);
              const rawName = String(att?.name || tx?.title || "ورقة نقدية");
              const cleanName = rawName.replace(/^VAULT\|[^|]+\|/, "").replace(/\|/g, " • ");
              found.push({ id: String(tx?.id || k) + "_" + i, uri, title: cleanName || "صورة عملة", date: String(tx?.date || ""), status: tx?.type === "expense" ? "مدفوعة / صادرة" : "واردة / في الصندوق", txId: String(tx?.id || ""), txTitle: String(tx?.title || "سند"), txAmount: Number(tx?.amount || 0), txType: String(tx?.type || "income"), accountId: String(tx?.accountId || ""), attName: rawName });
            }
          }
        }
      }
      setPhotos(found);
      const allSel: Record<string, boolean> = {};
      found.forEach((p) => { allSel[p.id] = true; });
      setSelected(allSel);
    } catch {}
    setLoading(false);
  }, []);

  useFocusEffect(useCallback(() => { loadAllPhotos(); }, [loadAllPhotos]));
  const chosenList = photos.filter((p) => selected[p.id]);
  async function saveToPhoneStorage() {
    if (!chosenList.length) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل."); return; }
    setBusy(true);
    try {
      const saf = (FileSystem as any).StorageAccessFramework;
      if (!saf || !saf.requestDirectoryPermissionsAsync) {
        for (const item of chosenList) { if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(item.uri); }
        setBusy(false); return;
      }
      const perm = await saf.requestDirectoryPermissionsAsync();
      if (!perm?.granted || !perm?.directoryUri) { setBusy(false); return; }
      let savedCount = 0;
      for (let i = 0; i < chosenList.length; i++) {
        const item = chosenList[i];
        try {
          const b64 = await FileSystem.readAsStringAsync(item.uri, { encoding: FileSystem.EncodingType.Base64 });
          const safeFileName = ("Masrofi_" + item.title.replace(/[^a-zA-Z0-9_-]/g, "_") + "_" + (i + 1) + ".jpg").slice(0, 60);
          const destUri = await saf.createFileAsync(perm.directoryUri, safeFileName, "image/jpeg");
          await FileSystem.writeAsStringAsync(destUri, b64, { encoding: FileSystem.EncodingType.Base64 });
          savedCount++;
        } catch {}
      }
      Alert.alert("تم الحفظ على الهاتف", "تم حفظ " + savedCount + " صورة في مجلد الهاتف ولن تختفي حتى لو مسحت التطبيق.");
    } catch { Alert.alert("تنبيه", "تعذر الحفظ في المجلد المختار."); }
    setBusy(false);
  }

  async function backupToServer() {
    if (!chosenList.length && photos.length > 0) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل للرفع."); return; }
    const uname = await getActiveUsername();
    if (!uname) { Alert.alert("تنبيه", "يرجى تسجيل الدخول بحسابك أولاً."); return; }
    setBusy(true);
    try {
      const payloadItems: any[] = [];
      for (const item of chosenList) {
        try {
          const b64 = await FileSystem.readAsStringAsync(item.uri, { encoding: FileSystem.EncodingType.Base64 });
          payloadItems.push({ txId: item.txId, txTitle: item.txTitle, txDate: item.date, txAmount: item.txAmount, txType: item.txType, accountId: item.accountId, attName: item.attName, imageBase64: b64 });
        } catch {}
      }
      const resp = await fetch(SERVER_BASE + "/api/vault-photos/backup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: uname, replace: true, items: payloadItems }) }).then((r) => r.json());
      if (resp?.ok) Alert.alert("تم الرفع للسيرفر", "تم حفظ " + payloadItems.length + " صورة مع بيانات سنداتها في السيرفر بنجاح.");
      else Alert.alert("تنبيه", resp?.error || "تعذر رفع الصور للسيرفر.");
    } catch { Alert.alert("تنبيه", "تعذر الاتصال بالسيرفر حالياً."); }
    setBusy(false);
  }
  async function restoreFromServerAndLink() {
    const uname = await getActiveUsername();
    if (!uname) { Alert.alert("تنبيه", "يرجى تسجيل الدخول بحسابك أولاً."); return; }
    setBusy(true);
    try {
      const resp = await fetch(SERVER_BASE + "/api/vault-photos/restore/" + encodeURIComponent(uname)).then((r) => r.json());
      const items: any[] = Array.isArray(resp?.items) ? resp.items : [];
      if (!items.length) { Alert.alert("لا توجد صور", "لا توجد نسخة احتياطية مرفوعة على السيرفر لهذا الحساب."); setBusy(false); return; }
      const keys = await AsyncStorage.getAllKeys().catch(() => []);
      const storeKey = keys.find((k) => k === "masrofi_accounts_data" || k.startsWith("masrofi_accounts")) || "masrofi_accounts_data";
      const rawStore = await AsyncStorage.getItem(storeKey).catch(() => null);
      let parsed: any = {};
      try { parsed = rawStore ? JSON.parse(rawStore) : {}; } catch {}
      const txs: any[] = Array.isArray(parsed?.transactions) ? [...parsed.transactions] : [];
      const defaultAccId = (Array.isArray(parsed?.accounts) && parsed.accounts[0]?.id) || "acc-cash";
      let linkedCount = 0;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (!it?.imageBase64 || !FileSystem.documentDirectory) continue;
        const localUri = FileSystem.documentDirectory + "restored_vault_" + Date.now() + "_" + i + ".jpg";
        await FileSystem.writeAsStringAsync(localUri, String(it.imageBase64), { encoding: FileSystem.EncodingType.Base64 });
        const attObj = { type: "image", uri: localUri, name: String(it.attName || "VAULT|MAIN|USD|0|") };
        let matched = txs.find((t) => it.txId && String(t.id) === String(it.txId));
        if (!matched) matched = txs.find((t) => String(t.title || "") === String(it.txTitle || "") && String(t.date || "") === String(it.txDate || "") && Number(t.amount || 0) === Number(it.txAmount || 0));
        if (matched) {
          const prevAtts = Array.isArray(matched.attachments) ? matched.attachments : [];
          matched.attachments = prevAtts.some((a: any) => String(a?.name || "") === attObj.name) ? prevAtts.map((a: any) => (String(a?.name || "") === attObj.name ? attObj : a)) : [...prevAtts, attObj];
        } else {
          txs.unshift({ id: String(it.txId || ("restored_" + Date.now() + "_" + i)), title: String(it.txTitle || "سند مستعاد من السيرفر"), amount: Number(it.txAmount || 0), type: it.txType === "expense" ? "expense" : "income", category: "مستعاد من السيرفر", accountId: String(it.accountId || defaultAccId), date: String(it.txDate || new Date().toISOString().slice(0, 10)), attachments: [attObj] });
        }
        linkedCount++;
      }
      parsed.transactions = txs;
      await AsyncStorage.setItem(storeKey, JSON.stringify(parsed));
      await loadAllPhotos();
      Alert.alert("تمت الاستعادة بنجاح", "تم استرجاع " + linkedCount + " صورة من السيرفر وربط كل صورة بسندها الخاص!");
    } catch { Alert.alert("تنبيه", "حدث خطأ أثناء استعادة الصور من السيرفر."); }
    setBusy(false);
  }

  async function deletePhotos(targets: PhotoItem[]) {
    if (!targets.length) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل."); return; }
    Alert.alert("تأكيد حذف الصور", "هل تريد حذف " + targets.length + " صورة نهائياً؟ (اضغط بعدها رفع نسخة للسيرفر لحذفها من السيرفر أيضاً)", [
      { text: "إلغاء", style: "cancel" },
      { text: "حذف نهائي", style: "destructive", onPress: async () => {
        setBusy(true);
        try {
          const urisToRemove = new Set(targets.map((t) => String(t.uri)));
          const keys = await AsyncStorage.getAllKeys().catch(() => []);
          for (const k of keys.filter((x) => x.includes("masrofi") || x.includes("account") || x.includes("workspace"))) {
            const raw = await AsyncStorage.getItem(k).catch(() => null);
            if (!raw) continue;
            let parsed: any = null;
            try { parsed = JSON.parse(raw); } catch {}
            if (Array.isArray(parsed?.transactions)) {
              for (const tx of parsed.transactions) {
                if (Array.isArray(tx?.attachments)) tx.attachments = tx.attachments.filter((a: any) => !urisToRemove.has(String(a?.uri || "")));
              }
              await AsyncStorage.setItem(k, JSON.stringify(parsed));
            }
          }
          for (const t of targets) { try { if (t.uri) await FileSystem.deleteAsync(t.uri, { idempotent: true }); } catch {} }
          await loadAllPhotos();
        } catch {}
        setBusy(false);
      }}
    ]);
  }
  async function exportSelectedPdf() {
    if (!chosenList.length) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل."); return; }
    setBusy(true);
    try {
      const blocks: string[] = [];
      for (const item of chosenList) {
        try {
          const b64 = await FileSystem.readAsStringAsync(item.uri, { encoding: FileSystem.EncodingType.Base64 });
          blocks.push('<div style="page-break-inside:avoid;margin-bottom:16px;border:1px solid #cbd5e1;border-radius:10px;padding:10px;text-align:center;"><b>' + item.title + '</b><div>' + item.date + ' - ' + item.status + '</div><img src="data:image/jpeg;base64,' + b64 + '" style="max-width:95%;max-height:350px;margin-top:6px;" /></div>');
        } catch {}
      }
      if (!blocks.length) { Alert.alert("تنبيه", "تعذر قراءة ملفات الصور."); setBusy(false); return; }
      const htmlStr = '<!DOCTYPE html><html dir="rtl"><body style="font-family:sans-serif;padding:16px;"><h2 style="text-align:center;color:#0D7A5F;">خزنة صور مصروفي (' + blocks.length + ')</h2>' + blocks.join("") + '</body></html>';
      const pdf = await Print.printToFileAsync({ html: htmlStr });
      if (pdf?.uri && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf" });
    } catch { Alert.alert("تنبيه", "حدث خطأ أثناء إنشاء PDF."); }
    setBusy(false);
  }
  return (
    <View style={{ flex: 1, backgroundColor: "#F6FAF8", paddingTop: 46 }}>
      <View style={{ paddingHorizontal: 18, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: "#E2ECE8", flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 18, fontWeight: "900", color: "#0F172A" }}>خزنة الصور ({photos.length})</Text>
        <View style={{ flexDirection: "row-reverse", gap: 6 }}>
          <Pressable disabled={busy || !chosenList.length} onPress={() => deletePhotos(chosenList)} style={{ backgroundColor: "#FEE2E2", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, flexDirection: "row-reverse", alignItems: "center", gap: 3 }}>
            <MaterialIcons name="delete-outline" size={16} color="#DC2626" />
            <Text style={{ color: "#DC2626", fontWeight: "800", fontSize: 12 }}>حذف ({chosenList.length})</Text>
          </Pressable>
          <Pressable onPress={() => { const allSel = chosenList.length === photos.length; const next: Record<string, boolean> = {}; if (!allSel) photos.forEach((p) => { next[p.id] = true; }); setSelected(next); }} style={{ backgroundColor: "#E1F2E8", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}>
          <Text style={{ color: "#0D7A5F", fontWeight: "800", fontSize: 12 }}>{chosenList.length === photos.length ? "إلغاء الكل" : "تحديد الكل"}</Text>
        </Pressable>
        </View>
      </View>
      <View style={{ paddingHorizontal: 14, paddingTop: 8, gap: 6 }}>
        <View style={{ flexDirection: "row-reverse", gap: 6 }}>
          <Pressable disabled={busy} onPress={saveToPhoneStorage} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 10, borderRadius: 11, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 5 }}>
            <MaterialIcons name="save-alt" size={17} color="#FFF" /><Text style={{ color: "#FFF", fontWeight: "900", fontSize: 12 }}>حفظ على الهاتف ({chosenList.length})</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={exportSelectedPdf} style={{ flex: 1, backgroundColor: "#0F172A", paddingVertical: 10, borderRadius: 11, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 5 }}>
            <MaterialIcons name="picture-as-pdf" size={17} color="#FFF" /><Text style={{ color: "#FFF", fontWeight: "900", fontSize: 12 }}>تصدير PDF ({chosenList.length})</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: "row-reverse", gap: 6 }}>
          <Pressable disabled={busy} onPress={backupToServer} style={{ flex: 1, backgroundColor: "#1D4ED8", paddingVertical: 10, borderRadius: 11, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 5 }}>
            <MaterialIcons name="cloud-upload" size={17} color="#FFF" /><Text style={{ color: "#FFF", fontWeight: "900", fontSize: 12 }}>رفع نسخة للسيرفر</Text>
          </Pressable>
          <Pressable disabled={busy} onPress={restoreFromServerAndLink} style={{ flex: 1, backgroundColor: "#047857", paddingVertical: 10, borderRadius: 11, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 5 }}>
            <MaterialIcons name="cloud-download" size={17} color="#FFF" /><Text style={{ color: "#FFF", fontWeight: "900", fontSize: 12 }}>استعادة وربط بالسندات</Text>
          </Pressable>
        </View>
      </View>
      {loading || busy ? <ActivityIndicator size="large" color="#0D7A5F" style={{ marginTop: 28 }} /> : (
        <ScrollView contentContainerStyle={{ padding: 14, gap: 10 }}>
          {photos.length === 0 ? <Text style={{ textAlign: "center", color: "#64748B", marginTop: 30 }}>لا توجد صور محفوظة محلياً. يمكنك استعادتها من السيرفر أعلاه.</Text> : photos.map((item) => {
            const isSel = Boolean(selected[item.id]);
            return (
              <Pressable key={item.id} onPress={() => setSelected((p) => ({ ...p, [item.id]: !isSel }))} style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 14, padding: 10, borderWidth: 1.5, borderColor: isSel ? "#0D7A5F" : "#E2E8F0", gap: 10 }}>
                <Image source={{ uri: item.uri }} style={{ width: 68, height: 52, borderRadius: 8, backgroundColor: "#F1F5F9" }} resizeMode="cover" />
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: "#0F172A", textAlign: "right" }} numberOfLines={1}>{item.title}</Text>
                  <Text style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{item.date} - {item.status}</Text>
                </View>
                <Pressable onPress={() => deletePhotos([item])} style={{ padding: 6, backgroundColor: "#FEF2F2", borderRadius: 8 }}><MaterialIcons name="delete" size={20} color="#DC2626" /></Pressable>
                <MaterialIcons name={isSel ? "check-box" : "check-box-outline-blank"} size={24} color={isSel ? "#0D7A5F" : "#94A3B8"} />
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
