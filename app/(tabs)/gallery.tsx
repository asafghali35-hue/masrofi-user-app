import React, { useCallback, useState } from "react";
import { View, Text, Pressable, ScrollView, Image, Alert, ActivityIndicator } from "react-native";
import { useFocusEffect } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sharing from "expo-sharing";
import * as Print from "expo-print";
import * as FileSystem from "expo-file-system/legacy";

type PhotoItem = { id: string; uri: string; title: string; date: string; status: string };

export default function AllPhotosGalleryScreen() {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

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
              const cleanName = String(att?.name || tx?.title || "ورقة نقدية").replace(/^VAULT\|[^|]+\|/, "").replace(/\|/g, " • ");
              found.push({
                id: String(tx?.id || k) + "_" + i,
                uri,
                title: cleanName || "صورة عملة / سند",
                date: String(tx?.date || ""),
                status: tx?.type === "expense" ? "مدفوعة / صادرة" : "واردة / في الصندوق",
              });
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

  async function exportSelectedPdf() {
    if (!chosenList.length) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل."); return; }
    setBusy(true);
    try {
      const blocks: string[] = [];
      for (const item of chosenList) {
        try {
          const b64 = await FileSystem.readAsStringAsync(item.uri, { encoding: FileSystem.EncodingType.Base64 });
          blocks.push(`<div style="page-break-inside:avoid;margin-bottom:18px;border:1px solid #cbd5e1;border-radius:10px;padding:12px;text-align:center;"><div style="font-weight:bold;color:#0D7A5F;margin-bottom:4px;">${item.title}</div><div style="font-size:12px;color:#64748b;margin-bottom:8px;">${item.date} — ${item.status}</div><img src="data:image/jpeg;base64,${b64}" style="max-width:95%;max-height:360px;border-radius:8px;" /></div>`);
        } catch {}
      }
      if (!blocks.length) { Alert.alert("تنبيه", "تعذر قراءة ملفات الصور المحددة."); setBusy(false); return; }
      const html = `<!DOCTYPE html><html dir="rtl"><body style="font-family:sans-serif;padding:20px;"><h2 style="text-align:center;color:#0D7A5F;">أرشيف صور الصندوق (${blocks.length} صورة)</h2>${blocks.join("")}</body></html>`;
      const pdf = await Print.printToFileAsync({ html });
      if (pdf?.uri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(pdf.uri, { mimeType: "application/pdf", dialogTitle: "تصدير الصور كملف PDF" });
      }
    } catch { Alert.alert("تنبيه", "حدث خطأ أثناء إنشاء ملف PDF."); }
    setBusy(false);
  }

  async function exportSelectedImages() {
    if (!chosenList.length) { Alert.alert("تنبيه", "يرجى تحديد صورة واحدة على الأقل."); return; }
    setBusy(true);
    try {
      for (const item of chosenList) {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(item.uri, { dialogTitle: "حفظ / تصدير: " + item.title });
        }
      }
    } catch {}
    setBusy(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#F6FAF8", paddingTop: 46 }}>
      <View style={{ paddingHorizontal: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#E2ECE8", flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontSize: 18, fontWeight: "900", color: "#0F172A" }}>🖼️ أرشيف وتصدير كل الصور ({photos.length})</Text>
        <Pressable onPress={() => {
          const allSelected = chosenList.length === photos.length;
          const next: Record<string, boolean> = {};
          if (!allSelected) photos.forEach((p) => { next[p.id] = true; });
          setSelected(next);
        }} style={{ backgroundColor: "#E1F2E8", paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 }}>
          <Text style={{ color: "#0D7A5F", fontWeight: "800", fontSize: 12 }}>{chosenList.length === photos.length ? "إلغاء الكل" : "تحديد الكل"}</Text>
        </Pressable>
      </View>

      <View style={{ flexDirection: "row-reverse", gap: 8, paddingHorizontal: 18, paddingVertical: 10 }}>
        <Pressable disabled={busy} onPress={exportSelectedPdf} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 11, borderRadius: 12, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 6 }}>
          <MaterialIcons name="picture-as-pdf" size={18} color="#FFF" />
          <Text style={{ color: "#FFF", fontWeight: "900", fontSize: 13 }}>تصدير المحدد PDF ({chosenList.length})</Text>
        </Pressable>
        <Pressable disabled={busy} onPress={exportSelectedImages} style={{ flex: 1, backgroundColor: "#0F172A", paddingVertical: 11, borderRadius: 12, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 6 }}>
          <MaterialIcons name="folder-shared" size={18} color="#FFF" />
          <Text style={{ color: "#FFF", fontWeight: "900", fontSize: 13 }}>تصدير كصور ({chosenList.length})</Text>
        </Pressable>
      </View>

      {loading || busy ? <ActivityIndicator size="large" color="#0D7A5F" style={{ marginTop: 30 }} /> : (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
          {photos.length === 0 ? <Text style={{ textAlign: "center", color: "#64748B", marginTop: 30 }}>لا توجد صور محفوظة في الصندوق بعد.</Text> : photos.map((item) => {
            const isSel = Boolean(selected[item.id]);
            return (
              <Pressable key={item.id} onPress={() => setSelected((p) => ({ ...p, [item.id]: !isSel }))} style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 14, padding: 10, borderWidth: 1.5, borderColor: isSel ? "#0D7A5F" : "#E2E8F0", gap: 10 }}>
                <Image source={{ uri: item.uri }} style={{ width: 68, height: 54, borderRadius: 8, backgroundColor: "#F1F5F9" }} resizeMode="cover" />
                <View style={{ flex: 1, alignItems: "flex-end" }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: "#0F172A", textAlign: "right" }} numberOfLines={1}>{item.title}</Text>
                  <Text style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{item.date} • {item.status}</Text>
                </View>
                <MaterialIcons name={isSel ? "check-box" : "check-box-outline-blank"} size={24} color={isSel ? "#0D7A5F" : "#94A3B8"} />
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
