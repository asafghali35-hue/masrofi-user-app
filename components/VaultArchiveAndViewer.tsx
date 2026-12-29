import React from "react";
import { Image, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

export interface ArchiveNoteItem {
  key: string;
  currency: string;
  denom: number;
  serial: string;
  uri: string;
  statusLabel: string;
  statusColor: string;
  date: string;
  party: string;
}

export function BanknoteArchiveModal({
  visible,
  notes,
  onClose,
  onSelectPhoto,
}: {
  visible: boolean;
  notes: ArchiveNoteItem[];
  onClose: () => void;
  onSelectPhoto: (uri: string, meta: { title: string; serial: string; status: string; date: string }) => void;
}) {
  if (!visible) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.68)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#FFFFFF", borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, maxHeight: "88%" }}>
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Text style={{ fontSize: 16, fontWeight: "900", color: "#0F172A" }}>
              أرشيف صور الأوراق النقدية ({notes.length})
            </Text>
            <Pressable onPress={onClose} style={{ paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "#F1F5F9", borderRadius: 10 }}>
              <Text style={{ fontSize: 13, fontWeight: "800", color: "#334155" }}>✕ إغلاق</Text>
            </Pressable>
          </View>
          <Text style={{ fontSize: 12, color: "#64748B", textAlign: "right", marginBottom: 12 }}>
            سجل كامل بجميع صور العملات (المقبوضة، المدفوعة، والمرتجعة للزبائن). اضغط على أي صورة لتكبيرها وقراءة الرقم التسلسلي.
          </Text>
          <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
            {notes.length === 0 ? (
              <Text style={{ textAlign: "center", color: "#94A3B8", paddingVertical: 24 }}>لا توجد صور مؤرشفة في هذا الصندوق بعد.</Text>
            ) : (
              notes.map((item, idx) => (
                <Pressable
                  key={"arch-" + idx}
                  onPress={() =>
                    onSelectPhoto(item.uri, {
                      title: item.denom > 0 ? `${item.denom.toLocaleString()} ${item.currency}` : item.currency,
                      serial: item.serial,
                      status: item.statusLabel,
                      date: item.date,
                    })
                  }
                  style={{ flexDirection: "row-reverse", alignItems: "center", backgroundColor: "#F8FAFC", borderRadius: 12, padding: 10, borderWidth: 1, borderColor: "#E2E8F0", gap: 10 }}
                >
                  <Image source={{ uri: item.uri }} style={{ width: 92, height: 56, borderRadius: 8, backgroundColor: "#E2E8F0" }} resizeMode="contain" />
                  <View style={{ flex: 1, alignItems: "flex-end" }}>
                    <Text style={{ fontSize: 14, fontWeight: "900", color: "#0F172A" }}>
                      {item.denom > 0 ? `${item.denom.toLocaleString()} ${item.currency}` : item.currency}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: "700", color: "#334155", marginTop: 2 }}>
                      التسلسلي: {item.serial}
                    </Text>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: item.statusColor, marginTop: 2 }}>
                      • {item.statusLabel}
                    </Text>
                    <Text style={{ fontSize: 11, color: "#64748B", marginTop: 1 }} numberOfLines={1}>
                      {item.party} {item.date ? `(${item.date})` : ""}
                    </Text>
                  </View>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

export function FullScreenNoteViewer({
  uri,
  meta,
  onClose,
}: {
  uri: string | null;
  meta: { title?: string; serial?: string; status?: string; date?: string } | null;
  onClose: () => void;
}) {
  if (!uri) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "space-between", paddingTop: 44, paddingBottom: 28, paddingHorizontal: 16 }}>
        <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={{ color: "#FFFFFF", fontSize: 16, fontWeight: "900" }}>
            {meta?.title || "معاينة صورة الورقة النقدية"}
          </Text>
          <Pressable onPress={onClose} style={{ backgroundColor: "#EF4444", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 }}>
            <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "900" }}>✕ إغلاق</Text>
          </Pressable>
        </View>
        <ScrollView
          style={{ flex: 1, marginVertical: 14 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", alignItems: "center" }}
          maximumZoomScale={5}
          minimumZoomScale={1}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          <Image source={{ uri }} style={{ width: 340, height: 460 }} resizeMode="contain" />
        </ScrollView>
        <View style={{ backgroundColor: "rgba(255,255,255,0.14)", borderRadius: 14, padding: 12, alignItems: "flex-end" }}>
          {meta?.serial ? (
            <Text style={{ color: "#FDE047", fontSize: 15, fontWeight: "900", marginBottom: 4 }}>
              الرقم التسلسلي: {meta.serial}
            </Text>
          ) : null}
          <Text style={{ color: "#E2E8F0", fontSize: 12, fontWeight: "700" }}>
            {meta?.status ? `${meta.status} ${meta?.date ? "• " + meta.date : ""}` : "اسحب بإصبعين لتكبير الصورة وقراءة الرقم التسلسلي بوضوح"}
          </Text>
        </View>
      </View>
    </Modal>
  );
}
