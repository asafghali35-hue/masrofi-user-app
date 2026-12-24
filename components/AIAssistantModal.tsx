import React, { useState, useRef } from "react";
import {
  Modal, View, Text, TextInput, Pressable, ScrollView,
  ActivityIndicator, StyleSheet, KeyboardAvoidingView, Platform, Alert,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useAudioRecorder, AudioModule, RecordingPresets } from "expo-audio";
import * as FileSystem from "expo-file-system";

export type ExtractedAITransaction = {
  type: "income" | "expense" | "transfer";
  amount: number;
  currency?: string;
  title: string;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  text: string;
  alerts?: string[];
  transaction?: ExtractedAITransaction | null;
  saved?: boolean;
};

type AccountLite = { id: string; name: string; balance: number; currency?: string };

type Props = {
  visible: boolean;
  onClose: () => void;
  serverBase: string;
  username?: string;
  summary: Record<string, any>;
  recentTransactions: any[];
  accounts: AccountLite[];
  onConfirmTransaction: (tx: ExtractedAITransaction, accountId: string) => void;
};

export function AIAssistantModal({
  visible, onClose, serverBase, username, summary, recentTransactions, accounts, onConfirmTransaction,
}: Props) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [selectedAccId, setSelectedAccId] = useState<string>((accounts || [])[0]?.id || "");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "أهلاً بك في المستشار المالي الذكي! اكتب سؤالك أو اضغط زر الميكروفون 🎤 وتكلم مباشرة (مثلاً: \"صرفت 20 دولار على البنزين\").",
    },
  ]);

  const activeAccountId =
    (accounts || []).some((a) => a.id === selectedAccId) ? selectedAccId : (accounts || [])[0]?.id || "";

  const sendPayload = async (opts: { text?: string; audioBase64?: string; mode?: "chat" | "analyze" }) => {
    const q = (opts.text ?? "").trim();
    if ((!q && !opts.audioBase64) || loading) return;

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: "user", text: opts.audioBase64 ? "🎤 رسالة صوتية..." : q },
    ]);
    if (!opts.audioBase64 && !opts.mode) setPrompt("");
    setLoading(true);

    try {
      const res = await fetch(`${serverBase}/api/ai/assistant`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username || "user",
          prompt: q || "استمع للرسالة الصوتية ونفذ طلب المستخدم المالي بدقة",
          audioBase64: opts.audioBase64,
          audioMimeType: "audio/mp4",
          mode: opts.mode || "chat",
          summary,
          recentTransactions: (recentTransactions || []).slice(0, 35),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setMessages((prev) => [...prev, { id: `err_${Date.now()}`, role: "assistant", text: data?.error || "تعذر الحصول على رد حالياً." }]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `ai_${Date.now()}`,
          role: "assistant",
          text: String(data.reply || ""),
          alerts: Array.isArray(data.alerts) ? data.alerts : [],
          transaction: data.transaction || null,
          saved: false,
        },
      ]);
    } catch (e: any) {
      setMessages((prev) => [...prev, { id: `net_${Date.now()}`, role: "assistant", text: "تعذر الاتصال بالسيرفر. تحقق من الإنترنت." }]);
    } finally {
      setLoading(false);
    }
  };
  const toggleRecording = async () => {
    try {
      if (recording) {
        setRecording(false);
        await recorder.stop();
        const uri = recorder.uri;
        if (uri) {
          const resp = await fetch(uri); const blob = await resp.blob(); const base64: string = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result || "").split(",")[1] || ""); fr.onerror = rej; fr.readAsDataURL(blob); });
          await sendPayload({ audioBase64: base64 });
        }
        return;
      }
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) { Alert.alert("تنبيه", "يرجى السماح بصلاحية الميكروفون."); return; }
      await AudioModule.setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch { setRecording(false); Alert.alert("خطأ", "تعذر بدء التسجيل: " + (e?.message || String(e))); }
  };

  const handleSaveExtracted = (msgId: string, tx: ExtractedAITransaction) => {
    if (!activeAccountId) return;
    onConfirmTransaction(tx, activeAccountId);
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, saved: true } : m)));
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.closeBtn}><MaterialIcons name="close" size={22} color="#FFFFFF" /></Pressable>
          <View style={styles.headerTitleBox}>
            <MaterialIcons name="auto-awesome" size={20} color="#FBBF24" />
            <Text style={styles.headerTitle}>المستشار المالي الذكي</Text>
          </View>
        </View>

        <View style={styles.chipsRow}>
          <Pressable style={styles.chip} onPress={() => sendPayload({ text: "حلل مصاريفي وحركاتي الأخيرة وأعطني أهم التنبيهات المالية", mode: "analyze" })}>
            <Text style={styles.chipText}>📊 تحليل المصاريف والتنبيهات</Text>
          </Pressable>
          <Pressable style={styles.chip} onPress={() => sendPayload({ text: "أعطني نصائح عملية لتقليل النفقات وتحسين الادخار بناءً على حسابي", mode: "analyze" })}>
            <Text style={styles.chipText}>💡 نصائح التوفير</Text>
          </Pressable>
        </View>

        <ScrollView style={styles.chatArea} contentContainerStyle={{ padding: 14, gap: 12 }}>
          {messages.map((m) => (
            <View key={m.id} style={[styles.bubble, m.role === "user" ? styles.userBubble : styles.aiBubble]}>
              <Text style={m.role === "user" ? styles.userText : styles.aiText}>{m.text}</Text>
              {m.alerts && m.alerts.length > 0 && (
                <View style={styles.alertsBox}>
                  <Text style={styles.alertsHeader}>⚠️ تنبيهات ذكية:</Text>
                  {m.alerts.map((al, i) => <Text key={i} style={styles.alertItem}>• {al}</Text>)}
                </View>
              )}
              {m.transaction && (
                <View style={styles.txCard}>
                  <Text style={styles.txTitle}>{m.transaction.type === "income" ? "🟢 سند قبض جاهز" : "🔴 سند صرف جاهز"}</Text>
                  <Text style={styles.txLine}>المبلغ: {m.transaction.amount} {m.transaction.currency || "USD"}</Text>
                  <Text style={styles.txLine}>البيان: {m.transaction.title}</Text>
                  {(accounts || []).length > 1 && !m.saved && (
                    <View style={styles.accPickerRow}>
                      {(accounts || []).map((acc) => (
                        <Pressable key={acc.id} onPress={() => setSelectedAccId(acc.id)} style={[styles.accPill, activeAccountId === acc.id && styles.accPillActive]}>
                          <Text style={[styles.accPillText, activeAccountId === acc.id && { color: "#FFF" }]}>{acc.name}</Text>
                        </Pressable>
                      ))}
                    </View>
                  )}
                  {m.saved ? (
                    <Text style={styles.savedLabel}>✅ تم تسجيل السند وتحديث الرصيد</Text>
                  ) : (
                    <Pressable style={styles.confirmBtn} onPress={() => handleSaveExtracted(m.id, m.transaction!)}>
                      <Text style={styles.confirmBtnText}>اعتماد وحفظ السند</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          ))}
          {loading && <View style={styles.loadingRow}><ActivityIndicator size="small" color="#1D4ED8" /><Text style={styles.loadingText}>جاري المعالجة...</Text></View>}
        </ScrollView>

        <View style={styles.inputBar}>
          <Pressable style={[styles.micBtn, recording && styles.micBtnRecording]} onPress={toggleRecording} disabled={loading}>
            <MaterialIcons name={recording ? "stop" : "mic"} size={22} color="#FFFFFF" />
          </Pressable>
          <TextInput
            style={styles.input}
            placeholder={recording ? "جاري الاستماع... اضغط للإيقاف والإرسال" : "اكتب أو اضغط الميكروفون للتحدث..."}
            placeholderTextColor={recording ? "#DC2626" : "#94A3B8"}
            value={prompt}
            onChangeText={setPrompt}
            editable={!recording}
            onSubmitEditing={() => sendPayload({ text: prompt })}
          />
          <Pressable style={[styles.sendBtn, (!prompt.trim() || loading || recording) && { opacity: 0.5 }]} onPress={() => sendPayload({ text: prompt })} disabled={!prompt.trim() || loading || recording}>
            <MaterialIcons name="send" size={20} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#F1F5F9" },
  header: { backgroundColor: "#0F172A", paddingTop: Platform.OS === "ios" ? 52 : 38, paddingBottom: 14, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  closeBtn: { padding: 6, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.12)" },
  headerTitleBox: { flexDirection: "row", alignItems: "center", gap: 8 },
  headerTitle: { color: "#FFFFFF", fontSize: 17, fontWeight: "800" },
  chipsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, padding: 10, backgroundColor: "#E2E8F0", justifyContent: "flex-end" },
  chip: { backgroundColor: "#FFFFFF", paddingHorizontal: 12, paddingVertical: 7, borderRadius: 18, borderWidth: 1, borderColor: "#CBD5E1" },
  chipText: { fontSize: 12, fontWeight: "700", color: "#1E293B" },
  chatArea: { flex: 1 },
  bubble: { padding: 12, borderRadius: 14, maxWidth: "88%" },
  userBubble: { backgroundColor: "#1D4ED8", alignSelf: "flex-end" },
  aiBubble: { backgroundColor: "#FFFFFF", alignSelf: "flex-start", borderWidth: 1, borderColor: "#E2E8F0" },
  userText: { color: "#FFFFFF", fontSize: 14, textAlign: "right", lineHeight: 21 },
  aiText: { color: "#0F172A", fontSize: 14, textAlign: "right", lineHeight: 22 },
  alertsBox: { marginTop: 10, backgroundColor: "#FEF3C7", borderRadius: 10, padding: 9, borderWidth: 1, borderColor: "#F59E0B" },
  alertsHeader: { fontWeight: "800", color: "#92400E", fontSize: 13, textAlign: "right", marginBottom: 4 },
  alertItem: { color: "#78350F", fontSize: 12, textAlign: "right", lineHeight: 18 },
  txCard: { marginTop: 10, backgroundColor: "#F8FAFC", borderRadius: 10, padding: 10, borderWidth: 1, borderColor: "#CBD5E1" },
  txTitle: { fontWeight: "800", fontSize: 14, textAlign: "right", marginBottom: 4, color: "#0F172A" },
  txLine: { fontSize: 13, color: "#334155", textAlign: "right", marginBottom: 2 },
  accPickerRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8, justifyContent: "flex-end" },
  accPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: "#E2E8F0" },
  accPillActive: { backgroundColor: "#1D4ED8" },
  accPillText: { fontSize: 11, fontWeight: "700", color: "#1E293B" },
  confirmBtn: { marginTop: 10, backgroundColor: "#16A34A", paddingVertical: 9, borderRadius: 8, alignItems: "center" },
  confirmBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13 },
  savedLabel: { marginTop: 8, color: "#16A34A", fontWeight: "800", textAlign: "center", fontSize: 13 },
  loadingRow: { flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start" },
  loadingText: { color: "#475569", fontSize: 13 },
  inputBar: { flexDirection: "row", alignItems: "center", padding: 12, paddingBottom: 68, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: "#E2E8F0", gap: 8 },
  micBtn: { backgroundColor: "#0F172A", width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
  micBtnRecording: { backgroundColor: "#DC2626" },
  input: { flex: 1, backgroundColor: "#F1F5F9", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, textAlign: "right", fontSize: 14, color: "#0F172A" },
  sendBtn: { backgroundColor: "#1D4ED8", width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center" },
});
