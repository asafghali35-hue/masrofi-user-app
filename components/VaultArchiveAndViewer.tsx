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
  visible,
  uri,
  onClose,
}: {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
}) {
  const [zoomScale, setZoomScale] = React.useState(1);

  React.useEffect(() => {
    if (visible) setZoomScale(1);
  }, [visible, uri]);

  if (!visible || !uri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "space-between" }}>
        {/* الشريط العلوي */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 42, paddingBottom: 12 }}>
          <Pressable
            onPress={onClose}
            style={{ backgroundColor: "#D32F2F", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}
          >
            <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 14 }}>✕ إغلاق</Text>
          </Pressable>
          <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 16 }}>معاينة صورة الورقة النقدية</Text>
        </View>

        {/* منطقة الصورة مع دعم التكبير بإصبعين + التمرير الحر في جميع الاتجاهات */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            minWidth: "100%",
            minHeight: "100%",
          }}
          horizontal={zoomScale > 1}
          maximumZoomScale={5}
          minimumZoomScale={1}
          pinchGestureEnabled={true}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          centerContent={true}
        >
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              alignItems: "center",
            }}
            maximumZoomScale={5}
            minimumZoomScale={1}
            pinchGestureEnabled={true}
            showsVerticalScrollIndicator={false}
          >
            <Pressable onPress={() => setZoomScale((s) => (s === 1 ? 2.5 : 1))}>
              <Image
                source={{ uri }}
                resizeMode="contain"
                style={{
                  width: 360 * zoomScale,
                  height: 520 * zoomScale,
                }}
              />
            </Pressable>
          </ScrollView>
        </ScrollView>

        {/* أزرار التكبير والتصغير السريعة */}
        <View style={{ paddingHorizontal: 16, paddingBottom: 28, paddingTop: 10, alignItems: "center", gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 12, justifyContent: "center" }}>
            <Pressable
              onPress={() => setZoomScale((s) => Math.max(1, Number((s - 0.75).toFixed(2))))}
              style={{ backgroundColor: "#263238", borderWidth: 1, borderColor: "#546E7A", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 15 }}>− تصغير</Text>
            </Pressable>
            <Pressable
              onPress={() => setZoomScale(1)}
              style={{ backgroundColor: "#1B5E20", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 14 }}>{Math.round(zoomScale * 100)}%</Text>
            </Pressable>
            <Pressable
              onPress={() => setZoomScale((s) => Math.min(4, Number((s + 0.75).toFixed(2))))}
              style={{ backgroundColor: "#1E6F50", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 15 }}>+ تكبير</Text>
            </Pressable>
          </View>
          <Text style={{ color: "#CFD8DC", fontSize: 12, textAlign: "center" }}>
            اضغط على الصورة مرتين أو استخدم أزرار (+ تكبير / − تصغير) لرؤية الرقم التسلسلي بوضوح
          </Text>
        </View>
      </View>
    </Modal>
  );
}

export function UsdDenomPickerModal({
  visible,
  serialText,
  detectedGuess,
  onSelectAmount,
  onClose,
}: {
  visible: boolean;
  serialText: string;
  detectedGuess: number;
  onSelectAmount: (val: number) => void;
  onClose: () => void;
}) {
  const [customVal, setCustomVal] = React.useState("");
  if (!visible) return null;
  const denoms = new Array(1, 5, 10, 20, 50, 100);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 18 }}>
        <View style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18 }}>
          <Text style={{ fontSize: 17, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 4 }}>
            تحديد قيمة العملة
          </Text>
          {serialText ? (
            <Text style={{ fontSize: 12, fontWeight: "700", color: "#475569", textAlign: "right", marginBottom: 10 }}>
              التسلسلي: {serialText}
            </Text>
          ) : null}

          {detectedGuess > 0 ? (
            <Pressable
              onPress={() => { setCustomVal(""); onSelectAmount(detectedGuess); }}
              style={{ backgroundColor: "#0D7A5F", paddingVertical: 12, borderRadius: 12, alignItems: "center", marginBottom: 12 }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900" }}>
                ✅ تأكيد القيمة المقروءة تلقائياً: {detectedGuess.toLocaleString()}
              </Text>
            </Pressable>
          ) : null}

          <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155", textAlign: "right", marginBottom: 8 }}>
            أو اختر الفئة بلمسة واحدة:
          </Text>
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {denoms.map((d) => (
              <Pressable
                key={"d-" + d}
                onPress={() => { setCustomVal(""); onSelectAmount(d); }}
                style={{ width: "30%", backgroundColor: "#EFF6FF", borderWidth: 1.2, borderColor: "#93C5FD", paddingVertical: 10, borderRadius: 12, alignItems: "center" }}
              >
                <Text style={{ fontSize: 15, fontWeight: "900", color: "#1D4ED8" }}>{d}$</Text>
              </Pressable>
            ))}
          </View>

          <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155", textAlign: "right", marginBottom: 6 }}>
            أو اكتب المبلغ يدوياً (مثلاً 21 أو 100000):
          </Text>
          <View style={{ flexDirection: "row-reverse", gap: 8, marginBottom: 14 }}>
            <TextInput
              value={customVal}
              onChangeText={setCustomVal}
              keyboardType="numeric"
              placeholder="اكتب المبلغ..."
              style={{ flex: 1, borderWidth: 1.2, borderColor: "#CBD5E1", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontWeight: "800", textAlign: "right", color: "#0F172A" }}
            />
            <Pressable
              onPress={() => {
                const n = Number(String(customVal || "").replace(/[^0-9.]/g, "")) || 0;
                if (n > 0) { setCustomVal(""); onSelectAmount(n); }
              }}
              style={{ backgroundColor: "#1E293B", paddingHorizontal: 16, borderRadius: 12, justifyContent: "center" }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "900" }}>إضافة</Text>
            </Pressable>
          </View>

          <Pressable onPress={() => { setCustomVal(""); onClose(); }} style={{ backgroundColor: "#F1F5F9", paddingVertical: 10, borderRadius: 12, alignItems: "center" }}>
            <Text style={{ color: "#475569", fontSize: 13, fontWeight: "800" }}>إلغاء بدون إضافة مبلغ</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}export function BanknoteImageViewerModal({ visible, uri, onClose }: { visible: boolean; uri: string | null; onClose: () => void }) {
  const [zoomDisplay, setZoomDisplay] = React.useState(1);
  const scaleAnim = React.useRef(new Animated.Value(1)).current;
  const panAnim = React.useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const baseScaleRef = React.useRef(1);
  const pinchStartDistRef = React.useRef<number | null>(null);
  const panOffsetRef = React.useRef({ x: 0, y: 0 });
  const lastTapRef = React.useRef(0);

  const applyScale = (next: number) => {
    const clamped = Math.max(1, Math.min(5, Number(next.toFixed(2))));
    baseScaleRef.current = clamped;
    setZoomDisplay(clamped);
    scaleAnim.setValue(clamped);
    if (clamped === 1) { panOffsetRef.current = { x: 0, y: 0 }; panAnim.setValue({ x: 0, y: 0 }); }
  };

  React.useEffect(() => { if (visible) { applyScale(1); pinchStartDistRef.current = null; } }, [visible, uri]);

  const panResponder = React.useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: (evt) => {
      const t = evt.nativeEvent.touches;
      if (t.length === 1) {
        const now = Date.now();
        if (now - lastTapRef.current < 280) applyScale(baseScaleRef.current > 1 ? 1 : 2.5);
        lastTapRef.current = now;
      } else if (t.length >= 2) {
        pinchStartDistRef.current = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
      }
    },
    onPanResponderMove: (evt, g) => {
      const t = evt.nativeEvent.touches;
      if (t.length >= 2) {
        const dist = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
        if (!pinchStartDistRef.current) pinchStartDistRef.current = dist;
        else {
          const live = Math.max(1, Math.min(5, baseScaleRef.current * (dist / pinchStartDistRef.current)));
          scaleAnim.setValue(live);
          setZoomDisplay(Number(live.toFixed(2)));
        }
      } else if (t.length === 1 && baseScaleRef.current > 1) {
        panAnim.setValue({ x: panOffsetRef.current.x + g.dx, y: panOffsetRef.current.y + g.dy });
      }
    },
    onPanResponderRelease: (_, g) => {
      if (pinchStartDistRef.current !== null) { baseScaleRef.current = zoomDisplay; pinchStartDistRef.current = null; }
      else if (baseScaleRef.current > 1) { panOffsetRef.current = { x: panOffsetRef.current.x + g.dx, y: panOffsetRef.current.y + g.dy }; }
    },
  })).current;

  if (!visible || !uri) return null;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.96)", justifyContent: "space-between" }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 42, paddingBottom: 10 }}>
          <Pressable onPress={onClose} style={{ backgroundColor: "#D32F2F", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}><Text style={{ color: "#FFF", fontWeight: "800", fontSize: 14 }}>✕ إغلاق</Text></Pressable>
          <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 16 }}>معاينة وتكبير الصورة</Text>
        </View>
        <View {...panResponder.panHandlers} style={{ flex: 1, justifyContent: "center", alignItems: "center", overflow: "hidden" }}>
          <Animated.Image source={{ uri }} resizeMode="contain" style={{ width: "94%", height: "85%", transform: [{ translateX: panAnim.x }, { translateY: panAnim.y }, { scale: scaleAnim }] }} />
        </View>
        <View style={{ paddingHorizontal: 16, paddingBottom: 28, paddingTop: 10, alignItems: "center", gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <Pressable onPress={() => applyScale(baseScaleRef.current - 0.75)} style={{ backgroundColor: "#263238", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}><Text style={{ color: "#FFF", fontWeight: "800" }}>− تصغير</Text></Pressable>
            <Pressable onPress={() => applyScale(1)} style={{ backgroundColor: "#1B5E20", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 }}><Text style={{ color: "#FFF", fontWeight: "800" }}>{Math.round(zoomDisplay * 100)}%</Text></Pressable>
            <Pressable onPress={() => applyScale(baseScaleRef.current + 0.75)} style={{ backgroundColor: "#1E6F50", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}><Text style={{ color: "#FFF", fontWeight: "800" }}>+ تكبير</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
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
  visible,
  uri,
  onClose,
}: {
  visible: boolean;
  uri: string | null;
  onClose: () => void;
}) {
  const [zoomScale, setZoomScale] = React.useState(1);

  React.useEffect(() => {
    if (visible) setZoomScale(1);
  }, [visible, uri]);

  if (!visible || !uri) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "space-between" }}>
        {/* الشريط العلوي */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 16, paddingTop: 42, paddingBottom: 12 }}>
          <Pressable
            onPress={onClose}
            style={{ backgroundColor: "#D32F2F", paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 }}
          >
            <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 14 }}>✕ إغلاق</Text>
          </Pressable>
          <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 16 }}>معاينة صورة الورقة النقدية</Text>
        </View>

        {/* منطقة الصورة مع دعم التكبير بإصبعين + التمرير الحر في جميع الاتجاهات */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            alignItems: "center",
            minWidth: "100%",
            minHeight: "100%",
          }}
          horizontal={zoomScale > 1}
          maximumZoomScale={5}
          minimumZoomScale={1}
          pinchGestureEnabled={true}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          centerContent={true}
        >
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: "center",
              alignItems: "center",
            }}
            maximumZoomScale={5}
            minimumZoomScale={1}
            pinchGestureEnabled={true}
            showsVerticalScrollIndicator={false}
          >
            <Pressable onPress={() => setZoomScale((s) => (s === 1 ? 2.5 : 1))}>
              <Image
                source={{ uri }}
                resizeMode="contain"
                style={{
                  width: 360 * zoomScale,
                  height: 520 * zoomScale,
                }}
              />
            </Pressable>
          </ScrollView>
        </ScrollView>

        {/* أزرار التكبير والتصغير السريعة */}
        <View style={{ paddingHorizontal: 16, paddingBottom: 28, paddingTop: 10, alignItems: "center", gap: 10 }}>
          <View style={{ flexDirection: "row", gap: 12, justifyContent: "center" }}>
            <Pressable
              onPress={() => setZoomScale((s) => Math.max(1, Number((s - 0.75).toFixed(2))))}
              style={{ backgroundColor: "#263238", borderWidth: 1, borderColor: "#546E7A", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 15 }}>− تصغير</Text>
            </Pressable>
            <Pressable
              onPress={() => setZoomScale(1)}
              style={{ backgroundColor: "#1B5E20", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 14 }}>{Math.round(zoomScale * 100)}%</Text>
            </Pressable>
            <Pressable
              onPress={() => setZoomScale((s) => Math.min(4, Number((s + 0.75).toFixed(2))))}
              style={{ backgroundColor: "#1E6F50", paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
            >
              <Text style={{ color: "#FFF", fontWeight: "800", fontSize: 15 }}>+ تكبير</Text>
            </Pressable>
          </View>
          <Text style={{ color: "#CFD8DC", fontSize: 12, textAlign: "center" }}>
            اضغط على الصورة مرتين أو استخدم أزرار (+ تكبير / − تصغير) لرؤية الرقم التسلسلي بوضوح
          </Text>
        </View>
      </View>
    </Modal>
  );
}

export function UsdDenomPickerModal({
  visible,
  serialText,
  detectedGuess,
  onSelectAmount,
  onClose,
}: {
  visible: boolean;
  serialText: string;
  detectedGuess: number;
  onSelectAmount: (val: number) => void;
  onClose: () => void;
}) {
  const [customVal, setCustomVal] = React.useState("");
  if (!visible) return null;
  const denoms = new Array(1, 5, 10, 20, 50, 100);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.65)", justifyContent: "center", padding: 18 }}>
        <View style={{ backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18 }}>
          <Text style={{ fontSize: 17, fontWeight: "900", color: "#0F172A", textAlign: "right", marginBottom: 4 }}>
            تحديد قيمة العملة
          </Text>
          {serialText ? (
            <Text style={{ fontSize: 12, fontWeight: "700", color: "#475569", textAlign: "right", marginBottom: 10 }}>
              التسلسلي: {serialText}
            </Text>
          ) : null}

          {detectedGuess > 0 ? (
            <Pressable
              onPress={() => { setCustomVal(""); onSelectAmount(detectedGuess); }}
              style={{ backgroundColor: "#0D7A5F", paddingVertical: 12, borderRadius: 12, alignItems: "center", marginBottom: 12 }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 15, fontWeight: "900" }}>
                ✅ تأكيد القيمة المقروءة تلقائياً: {detectedGuess.toLocaleString()}
              </Text>
            </Pressable>
          ) : null}

          <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155", textAlign: "right", marginBottom: 8 }}>
            أو اختر الفئة بلمسة واحدة:
          </Text>
          <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
            {denoms.map((d) => (
              <Pressable
                key={"d-" + d}
                onPress={() => { setCustomVal(""); onSelectAmount(d); }}
                style={{ width: "30%", backgroundColor: "#EFF6FF", borderWidth: 1.2, borderColor: "#93C5FD", paddingVertical: 10, borderRadius: 12, alignItems: "center" }}
              >
                <Text style={{ fontSize: 15, fontWeight: "900", color: "#1D4ED8" }}>{d}$</Text>
              </Pressable>
            ))}
          </View>

          <Text style={{ fontSize: 12, fontWeight: "800", color: "#334155", textAlign: "right", marginBottom: 6 }}>
            أو اكتب المبلغ يدوياً (مثلاً 21 أو 100000):
          </Text>
          <View style={{ flexDirection: "row-reverse", gap: 8, marginBottom: 14 }}>
            <TextInput
              value={customVal}
              onChangeText={setCustomVal}
              keyboardType="numeric"
              placeholder="اكتب المبلغ..."
              style={{ flex: 1, borderWidth: 1.2, borderColor: "#CBD5E1", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, fontWeight: "800", textAlign: "right", color: "#0F172A" }}
            />
            <Pressable
              onPress={() => {
                const n = Number(String(customVal || "").replace(/[^0-9.]/g, "")) || 0;
                if (n > 0) { setCustomVal(""); onSelectAmount(n); }
              }}
              style={{ backgroundColor: "#1E293B", paddingHorizontal: 16, borderRadius: 12, justifyContent: "center" }}
            >
              <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "900" }}>إضافة</Text>
            </Pressable>
          </View>

          <Pressable onPress={() => { setCustomVal(""); onClose(); }} style={{ backgroundColor: "#F1F5F9", paddingVertical: 10, borderRadius: 12, alignItems: "center" }}>
            <Text style={{ color: "#475569", fontSize: 13, fontWeight: "800" }}>إلغاء بدون إضافة مبلغ</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
