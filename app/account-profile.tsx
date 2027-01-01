import React, { useEffect, useState } from "react";
import { View, Text, Pressable, ScrollView, TextInput, Modal, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getUserInfo } from "@/lib/_core/auth";

export default function AccountProfileScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [editOpen, setEditOpen] = useState(false);
  const [info, setInfo] = useState({ fullName: "غير محدد", username: "غير محدد", birthDate: "غير محدد", country: "غير محدد", email: "غير مدرج", phone: "غير مسجل", expiresText: "جاري التحقق..." });
  const [form, setForm] = useState({ fullName: "", username: "", birthDate: "", country: "", email: "", phone: "" });

  async function loadProfile() {
    setLoading(true);
    try {
      const parseSafe = (raw: string | null) => { try { return raw ? JSON.parse(raw) : null; } catch { return null; } };
      let merged: any = {};
      const secUser: any = await getUserInfo().catch(() => null);
      if (secUser && typeof secUser === "object") merged = { ...merged, ...(secUser.user || secUser) };
      for (const k of ["masrofi-user-info", "masrofi_offline_creds", "masrofi_active_account_user"]) {
        const obj = parseSafe(await AsyncStorage.getItem(k).catch(() => null));
        if (obj && typeof obj === "object") merged = { ...merged, ...(obj.user || obj) };
      }
      const lastU = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
      let rawU = String(lastU || merged.username || "").trim().replace(/^@+/, "");
      if (!rawU || rawU.toLowerCase() === "default") {
        for (const cand of ["alifat4", "alifat1", "alifat"]) {
          if (await AsyncStorage.getItem("masrofi_reg_info_" + cand).catch(() => null)) { rawU = cand; break; }
        }
      }
      const u = rawU && rawU.toLowerCase() !== "default" ? rawU : "";
      if (u) {
        const regObj = parseSafe(await AsyncStorage.getItem("masrofi_reg_info_" + u.toLowerCase()).catch(() => null));
        if (regObj && typeof regObj === "object") merged = { ...regObj, ...merged };
        const apiStatus = "https://" + "masrofi-admin-new" + ".onrender.com" + "/api/user-status/";
        const resp = await fetch(apiStatus + encodeURIComponent(u.toLowerCase())).then((x) => x.json()).catch(() => null);
        const srv = resp?.user || resp?.data || resp;
        if (srv && typeof srv === "object") merged = { ...merged, ...srv };
      }
      const cachedExp = u ? await AsyncStorage.getItem("masrofi_sub_exp_" + u.toLowerCase()).catch(() => null) : null;
      const expRaw = merged.expiresAt || merged.expires_at || merged.expiryDate || merged.expiry_date || cachedExp || null;
      if (expRaw && u) await AsyncStorage.setItem("masrofi_sub_exp_" + u.toLowerCase(), String(expRaw)).catch(() => {});
      let expTxt = (merged.status === "active" || merged.accountStatus === "active") ? "نشط ومفعّل" : "غير محدد";
      if (merged.lifetime || merged.isLifetime) expTxt = "مدى الحياة (مفتوحة)";
      else if (expRaw && !isNaN(new Date(expRaw).getTime())) {
        const d = new Date(expRaw);
        const daysLeft = Math.max(0, Math.ceil((d.getTime() - Date.now()) / 86400000));
        expTxt = d.toISOString().slice(0, 10) + " (متبقي " + daysLeft + " يوم)";
      } else if (typeof merged.remainingDays === "number") expTxt = "متبقي " + merged.remainingDays + " يوم";

      const fullDisplay = String(merged.fullName || merged.full_name || (merged.name && merged.familyName ? merged.name + " " + merged.familyName : merged.name) || "").trim();
      const nextInfo = {
        fullName: fullDisplay || "غير محدد",
        username: String(merged.username || u || "غير محدد").trim().replace(/^@+/, ""),
        birthDate: String(merged.birthDate || merged.dateOfBirth || merged.dob || "غير محدد").trim(),
        country: String(merged.country || merged.countryName || "غير محدد").trim(),
        email: String(merged.email || "غير مدرج").trim(),
        phone: String(merged.phone || merged.phoneNumber || merged.mobile || "غير مسجل").trim(),
        expiresText: expTxt,
      };
      setInfo(nextInfo);
      setForm({ fullName: nextInfo.fullName === "غير محدد" ? "" : nextInfo.fullName, username: nextInfo.username === "غير محدد" ? "" : nextInfo.username, birthDate: nextInfo.birthDate === "غير محدد" ? "" : nextInfo.birthDate, country: nextInfo.country === "غير محدد" ? "" : nextInfo.country, email: nextInfo.email === "غير مدرج" ? "" : nextInfo.email, phone: nextInfo.phone === "غير مسجل" ? "" : nextInfo.phone });
    } catch {}
    setLoading(false);
  }
  useEffect(() => { loadProfile(); }, []);
  const rows = [
    { icon: "👤", label: "الاسم الكامل", value: info.fullName },
    { icon: "🆔", label: "اسم المستخدم (اليوزر نيم)", value: info.username !== "غير محدد" ? "@" + info.username : "غير محدد" },
    { icon: "🎂", label: "تاريخ الولادة", value: info.birthDate },
    { icon: "🌍", label: "البلد", value: info.country },
    { icon: "✉️", label: "البريد الإلكتروني", value: info.email },
    { icon: "📱", label: "رقم الهاتف", value: info.phone },
    { icon: "⏳", label: "صلاحية البرنامج", value: info.expiresText },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: "#F6FAF8", paddingTop: 46 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#E2ECE8" }}>
        <Pressable onPress={() => router.back()} style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#E8F5F0", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 }}>
          <MaterialIcons name="arrow-forward" size={20} color="#0D7A5F" />
          <Text style={{ color: "#0D7A5F", fontWeight: "800", marginRight: 4 }}>رجوع</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: "900", color: "#0F172A" }}>معلومات صاحب الحساب</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 18 }}>
        <View style={{ backgroundColor: "#0D7A5F", borderRadius: 18, padding: 18, alignItems: "center", marginBottom: 16 }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", marginBottom: 8 }}>
            <Text style={{ fontSize: 28, color: "#FFFFFF", fontWeight: "900" }}>{info.fullName && info.fullName !== "غير محدد" ? info.fullName[0] : "👤"}</Text>
          </View>
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#FFFFFF" }}>{info.fullName}</Text>
          <Text style={{ fontSize: 13, color: "#D1FAE5", marginTop: 2 }}>{info.username !== "غير محدد" ? "@" + info.username : ""}</Text>
        </View>

        {loading ? <ActivityIndicator size="large" color="#0D7A5F" style={{ marginVertical: 24 }} /> : (
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#DCE8E3" }}>
            {rows.map((item, idx) => (
              <View key={idx} style={{ paddingVertical: 11, borderBottomWidth: idx === rows.length - 1 ? 0 : 1, borderBottomColor: "#F1F5F9", flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: "#0D7A5F" }}>{item.icon} {item.label}</Text>
                <Text style={{ fontSize: 14, fontWeight: "700", color: "#1E293B", maxWidth: "58%", textAlign: "left" }}>{item.value}</Text>
              </View>
            ))}
          </View>
        )}

        <Pressable onPress={() => setEditOpen(true)} style={{ marginTop: 16, backgroundColor: "#0D7A5F", borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 8 }}>
          <MaterialIcons name="edit" size={20} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900" }}>تعديل / تحديث بيانات صاحب الحساب</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 18 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 10 }}>تحديث بيانات صاحب الحساب</Text>
            <TextInput value={form.fullName} onChangeText={(v) => setForm((p) => ({ ...p, fullName: v }))} placeholder="الاسم الكامل" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.username} onChangeText={(v) => setForm((p) => ({ ...p, username: v }))} placeholder="اسم المستخدم (اليوزر نيم)" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.birthDate} onChangeText={(v) => setForm((p) => ({ ...p, birthDate: v }))} placeholder="تاريخ الولادة (YYYY-MM-DD)" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.country} onChangeText={(v) => setForm((p) => ({ ...p, country: v }))} placeholder="البلد" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.email} onChangeText={(v) => setForm((p) => ({ ...p, email: v }))} placeholder="البريد الإلكتروني" keyboardType="email-address" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.phone} onChangeText={(v) => setForm((p) => ({ ...p, phone: v }))} placeholder="رقم الهاتف" keyboardType="phone-pad" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 12 }} />
            <View style={{ flexDirection: "row-reverse", gap: 8 }}>
              <Pressable onPress={async () => {
                const cleanU = String(form.username || "alifat4").trim().replace(/^@+/, "").toLowerCase();
                const savedObj = { ...form, username: cleanU, name: form.fullName };
                await AsyncStorage.setItem("masrofi_last_active_user", cleanU).catch(() => {});
                await AsyncStorage.setItem("masrofi_active_account_user", JSON.stringify(savedObj)).catch(() => {});
                await AsyncStorage.setItem("masrofi_reg_info_" + cleanU, JSON.stringify(savedObj)).catch(() => {});
                setEditOpen(false);
                loadProfile();
              }} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 11, borderRadius: 10, alignItems: "center" }}>
                <Text style={{ color: "#FFF", fontWeight: "900" }}>حفظ البيانات ✓</Text>
              </Pressable>
              <Pressable onPress={() => setEditOpen(false)} style={{ paddingHorizontal: 16, backgroundColor: "#F1F5F9", paddingVertical: 11, borderRadius: 10, alignItems: "center" }}>
                <Text style={{ color: "#334155", fontWeight: "800" }}>إلغاء</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
  const rows = [
    { icon: "👤", label: "الاسم", value: info.firstName || info.fullName },
    { icon: "👨‍👩‍👦", label: "العائلة", value: info.familyName || "غير محدد" },
    { icon: "🆔", label: "اسم المستخدم (اليوزر نيم)", value: info.username !== "غير محدد" ? "@" + info.username : "غير محدد" },
    { icon: "🎂", label: "تاريخ الولادة", value: info.birthDate },
    { icon: "🌍", label: "البلد", value: info.country },
    { icon: "✉️", label: "البريد الإلكتروني", value: info.email },
    { icon: "📱", label: "رقم الهاتف", value: info.phone },
    { icon: "⏳", label: "صلاحية البرنامج", value: info.expiresText },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: "#F6FAF8", paddingTop: 46 }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: "#E2ECE8" }}>
        <Pressable onPress={() => router.back()} style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#E8F5F0", paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 }}>
          <MaterialIcons name="arrow-forward" size={20} color="#0D7A5F" />
          <Text style={{ color: "#0D7A5F", fontWeight: "800", marginRight: 4 }}>رجوع</Text>
        </Pressable>
        <Text style={{ fontSize: 18, fontWeight: "900", color: "#0F172A" }}>معلومات صاحب الحساب</Text>
        <View style={{ width: 64 }} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 18 }}>
        <View style={{ backgroundColor: "#0D7A5F", borderRadius: 18, padding: 18, alignItems: "center", marginBottom: 16 }}>
          <Pressable onPress={pickOwnerPhoto} style={{ position: "relative", marginBottom: 8 }}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={{ width: 82, height: 82, borderRadius: 41, borderWidth: 3, borderColor: "#FFFFFF" }} />
            ) : (
              <View style={{ width: 82, height: 82, borderRadius: 41, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "rgba(255,255,255,0.5)" }}>
                <Text style={{ fontSize: 32, color: "#FFFFFF", fontWeight: "900" }}>{info.fullName && info.fullName !== "غير محدد" ? info.fullName[0] : "👤"}</Text>
              </View>
            )}
            <View style={{ position: "absolute", bottom: 0, right: 0, backgroundColor: "#FFFFFF", width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", elevation: 3 }}>
              <MaterialIcons name="photo-camera" size={16} color="#0D7A5F" />
            </View>
          </Pressable>
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#FFFFFF" }}>{info.fullName}</Text>
          <Text style={{ fontSize: 13, color: "#D1FAE5", marginTop: 2 }}>{info.username !== "غير محدد" ? "@" + info.username : ""}</Text>
        </View>

        {loading ? <ActivityIndicator size="large" color="#0D7A5F" style={{ marginVertical: 24 }} /> : (
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#DCE8E3" }}>
            {rows.map((item, idx) => (
              <View key={idx} style={{ paddingVertical: 11, borderBottomWidth: idx === rows.length - 1 ? 0 : 1, borderBottomColor: "#F1F5F9", flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 13, fontWeight: "800", color: "#0D7A5F" }}>{item.icon} {item.label}</Text>
                <Text style={{ fontSize: 14, fontWeight: "700", color: "#1E293B", maxWidth: "58%", textAlign: "left" }}>{item.value}</Text>
              </View>
            ))}
          </View>
        )}

        <Pressable onPress={() => setEditOpen(true)} style={{ marginTop: 16, backgroundColor: "#0D7A5F", borderRadius: 14, paddingVertical: 14, alignItems: "center", flexDirection: "row-reverse", justifyContent: "center", gap: 8 }}>
          <MaterialIcons name="edit" size={20} color="#FFFFFF" />
          <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900" }}>تعديل / تحديث بيانات صاحب الحساب</Text>
        </Pressable>
      </ScrollView>
      <Modal visible={editOpen} transparent animationType="fade" onRequestClose={() => setEditOpen(false)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: 18 }}>
          <View style={{ backgroundColor: "#FFFFFF", borderRadius: 18, padding: 16 }}>
            <Text style={{ fontSize: 16, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 10 }}>تحديث بيانات صاحب الحساب</Text>
            <TextInput value={form.firstName} onChangeText={(v) => setForm((p) => ({ ...p, firstName: v }))} placeholder="الاسم" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.familyName} onChangeText={(v) => setForm((p) => ({ ...p, familyName: v }))} placeholder="العائلة" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.username} onChangeText={(v) => setForm((p) => ({ ...p, username: v }))} placeholder="اسم المستخدم (اليوزر نيم)" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.birthDate} onChangeText={(v) => setForm((p) => ({ ...p, birthDate: v }))} placeholder="تاريخ الولادة (YYYY-MM-DD)" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.country} onChangeText={(v) => setForm((p) => ({ ...p, country: v }))} placeholder="البلد" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.email} onChangeText={(v) => setForm((p) => ({ ...p, email: v }))} placeholder="البريد الإلكتروني" keyboardType="email-address" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 8 }} />
            <TextInput value={form.phone} onChangeText={(v) => setForm((p) => ({ ...p, phone: v }))} placeholder="رقم الهاتف" keyboardType="phone-pad" style={{ borderWidth: 1, borderColor: "#CBD5E1", borderRadius: 10, padding: 10, textAlign: "right", marginBottom: 12 }} />
            <View style={{ flexDirection: "row-reverse", gap: 8 }}>
              <Pressable onPress={async () => {
                const cleanU = String(form.username || "alifat5").trim().replace(/^@+/, "").toLowerCase();
                const full = [form.firstName.trim(), form.familyName.trim()].filter(Boolean).join(" ");
                const savedObj = { ...form, username: cleanU, name: form.firstName.trim(), fullName: full };
                await AsyncStorage.setItem("masrofi_last_active_user", cleanU).catch(() => {});
                await AsyncStorage.setItem("masrofi_active_account_user", JSON.stringify(savedObj)).catch(() => {});
                await AsyncStorage.setItem("masrofi_reg_info_" + cleanU, JSON.stringify(savedObj)).catch(() => {});
                setEditOpen(false);
                loadProfile();
              }} style={{ flex: 1, backgroundColor: "#0D7A5F", paddingVertical: 11, borderRadius: 10, alignItems: "center" }}>
                <Text style={{ color: "#FFF", fontWeight: "900" }}>حفظ البيانات ✓</Text>
              </Pressable>
              <Pressable onPress={() => setEditOpen(false)} style={{ paddingHorizontal: 16, backgroundColor: "#F1F5F9", paddingVertical: 11, borderRadius: 10, alignItems: "center" }}>
                <Text style={{ color: "#334155", fontWeight: "800" }}>إلغاء</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
