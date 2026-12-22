import React from "react";
import { Alert, Modal, Pressable, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export function InAppCodeUpdater({ serverBase }: { serverBase: string }) {
  const [modalOpen, setModalOpen] = React.useState(false);
  const [codeInput, setCodeInput] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [availableVer, setAvailableVer] = React.useState("");
  const [availableNotes, setAvailableNotes] = React.useState("");
  const [installedVer, setInstalledVer] = React.useState("1.0.0");

  React.useEffect(() => {
    AsyncStorage.getItem("masrofi_installed_ota_version")
      .then((v) => { if (v) setInstalledVer(v); })
      .catch(() => {});

    fetch(`${serverBase}/api/app-update/info`)
      .then((r) => r.json())
      .then((d) => {
        if (d && d.ok && d.active && d.version) {
          setAvailableVer(String(d.version));
          setAvailableNotes(String(d.notes || ""));
        }
      })
      .catch(() => {});
  }, [serverBase]);

  const hasNewUpdate = Boolean(availableVer && availableVer !== installedVer);

  const applyCodeUpdate = async () => {
    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanCode) {
      Alert.alert("تنبيه", "أدخل كود التحديث الصادر من الإدارة أولاً");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`${serverBase}/api/verify-update-code`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleanCode }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        Alert.alert("خطأ", data?.error || "كود التحديث غير صحيح");
        setBusy(false);
        return;
      }

      const newVer = String(data.version || availableVer || "1.1.0");
      await AsyncStorage.setItem("masrofi_installed_ota_version", newVer).catch(() => {});
      setInstalledVer(newVer);
      setModalOpen(false);
      setCodeInput("");

      try {
        // @ts-ignore
        const Updates = await import("expo-updates");
        if (Updates && Updates.checkForUpdateAsync) {
          const check = await Updates.checkForUpdateAsync();
          if (check.isAvailable) {
            await Updates.fetchUpdateAsync();
            Alert.alert("تم التحديث بنجاح", `تم تنزيل الإصدار ${newVer} وسيتم إعادة تشغيل التطبيق الآن.`, [
              { text: "موافق", onPress: () => Updates.reloadAsync().catch(() => {}) },
            ]);
            setBusy(false);
            return;
          }
        }
      } catch {}

      Alert.alert("تم تفعيل التحديث", `تم تفعيل الإصدار ${newVer} بنجاح!\n${data.notes || ""}`);
    } catch {
      Alert.alert("خطأ", "تعذر الاتصال بالسيرفر للتحقق من الكود");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Pressable
        onPress={() => setModalOpen(true)}
        style={{
          marginTop: 8,
          marginBottom: 6,
          backgroundColor: hasNewUpdate ? "#FFF8E1" : "#F3F8F5",
          borderWidth: 1,
          borderColor: hasNewUpdate ? "#D4AF37" : "#C8DAD1",
          borderRadius: 12,
          paddingVertical: 10,
          paddingHorizontal: 14,
          flexDirection: "row-reverse",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: 13, fontWeight: "800", color: "#183A2C" }}>
          {hasNewUpdate ? `يتوفر تحديث جديد (${availableVer}) — اضغط لإدخال الكود` : `تحديث التطبيق (الإصدار الحالي: ${installedVer})`}
        </Text>
        <Text style={{ fontSize: 12, fontWeight: "700", color: "#1F7A54" }}>تحديث</Text>
      </Pressable>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)", justifyContent: "center", padding: 24 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 18, padding: 20, borderWidth: 1, borderColor: "#D6E4DD" }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: "#143528", textAlign: "center", marginBottom: 6 }}>
              تحديث التطبيق بكود الإدارة
            </Text>
            {availableNotes ? (
              <Text style={{ fontSize: 13, color: "#4A6358", textAlign: "center", marginBottom: 12 }}>
                المزايا الجديدة: {availableNotes}
              </Text>
            ) : null}
            <TextInput
              value={codeInput}
              onChangeText={setCodeInput}
              placeholder="أدخل كود التحديث (مثل UPD-4829)"
              placeholderTextColor="#8AA096"
              autoCapitalize="characters"
              style={{
                backgroundColor: "#F5F9F7",
                color: "#12261E",
                borderWidth: 1,
                borderColor: "#1F7A54",
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 12,
                textAlign: "center",
                fontWeight: "800",
                fontSize: 16,
                marginBottom: 14,
              }}
            />
            <Pressable
              onPress={applyCodeUpdate}
              disabled={busy}
              style={{ backgroundColor: "#1F7A54", borderRadius: 12, paddingVertical: 12, alignItems: "center", marginBottom: 8 }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "800" }}>
                {busy ? "جاري التحقق والتحديث..." : "تأكيد الكود وتحديث الآن"}
              </Text>
            </Pressable>
            <Pressable onPress={() => setModalOpen(false)} style={{ paddingVertical: 8, alignItems: "center" }}>
              <Text style={{ color: "#6E857D", fontSize: 13, fontWeight: "700" }}>إلغاء</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}
