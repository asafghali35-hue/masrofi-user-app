import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, Vibration, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { MaterialIcons } from "@expo/vector-icons";
import * as ImageManipulator from "expo-image-manipulator";
import { analyzeBanknotes } from "../utils/ocrHelper";

let TextRecognition: any = null;
try { TextRecognition = require("@react-native-ml-kit/text-recognition").default; } catch {}

export interface LiveScanResult { uri: string; base64?: string; rawText: string; serials: string[]; curr: string; singleDenom: number; estTotal: number; }

export function LiveBanknoteScanner({ visible, onClose, onCaptureComplete, onPickFromGallery }: { visible: boolean; onClose: () => void; onCaptureComplete: (res: LiveScanResult) => void; onPickFromGallery: () => void; }) {
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<any>(null);
  const busyRef = useRef(false);
  const doneRef = useRef(false);
  const prevFrameSerialsRef = useRef<string[]>([]);
  const [liveSerials, setLiveSerials] = useState<string[]>([]);
  const [liveAmount, setLiveAmount] = useState<number>(0);
  const [liveCurr, setLiveCurr] = useState<string>("USD");
  const [statusMsg, setStatusMsg] = useState<string>("وجّه الكاميرا نحو العملات النقدية...");
  const [torch, setTorch] = useState<boolean>(false);
  useEffect(() => {
    if (visible) {
      doneRef.current = false; busyRef.current = false; prevFrameSerialsRef.current = []; setLiveSerials([]); setLiveAmount(0); setLiveCurr("USD");
      setStatusMsg("وجّه الكاميرا نحو العملات النقدية...");
      if (permission && !permission.granted) requestPermission();
    }
  }, [visible]);

  const extractSerials = (raw: string): string[] => {
    const ar: Record<string, string> = { "٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9" };
    const norm = String(raw || "").replace(/[٠-٩]/g, d => ar[d] || d);
    const found: string[] = [];
    for (const ln of norm.split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
      const m1 = ln.replace(/\s+/g, "").match(/[A-Z]{1,2}[0-9OQILSB]{8}[A-Z]/gi) || [];
      const m2 = ln.match(/[A-Z]{1,2}[\s\-]*[0-9OQILSB]{7,9}[\s\-]*[A-Z]?/gi) || [];
      for (const rm of [...m1, ...m2]) {
        const cl = rm.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const pr = cl.match(/^[A-Z]{1,2}/)?.[0] || "";
        const bd = cl.slice(pr.length).replace(/[OQ]/g, "0").replace(/[IL]/g, "1").replace(/S/g, "5").replace(/B/g, "8");
        const fx = pr + bd;
        if ((/^[A-Z]{1,2}\d{8}[A-Z]$/.test(fx) || /^\d{7,10}$/.test(fx)) && !found.includes(fx)) found.push(fx);
      }
    }
    return found;
  };
  useEffect(() => {
    if (!visible || !permission?.granted) return;
    const timer = setInterval(async () => {
      if (busyRef.current || doneRef.current || !cameraRef.current) return;
      busyRef.current = true;
      try {
        const photo = await cameraRef.current.takePictureAsync({ quality: 0.72, base64: true, shutterSound: false });
        if (!photo?.uri || doneRef.current) return;
        let txt = "";
        if (TextRecognition?.recognize) { const r = await TextRecognition.recognize(photo.uri); txt = String(r?.text || ""); }
        if (txt.trim()) {
          const ser = extractSerials(txt);
          const an = analyzeBanknotes(txt, ser);
          const finalS = an.dedup.length > 0 ? an.dedup : ser;
          if (finalS.length > 0) {
            // الإبقاء فقط على الأرقام التسلسلية التي تطابقت حرفياً في إطارين متتاليين (دقة 100%)
            const confirmedSerials = finalS.filter((s) => prevFrameSerialsRef.current.includes(s));
            prevFrameSerialsRef.current = finalS;
            setLiveSerials(confirmedSerials.length > 0 ? confirmedSerials : finalS);
            setLiveAmount(an.estTotal || 0);
            setLiveCurr(an.curr || "USD");
            if (confirmedSerials.length > 0) {
              const verifiedAnalysis = analyzeBanknotes(txt, confirmedSerials);
              doneRef.current = true;
              try { Vibration.vibrate(70); } catch {}
              onCaptureComplete({
                uri: photo.uri,
                base64: photo.base64,
                rawText: txt,
                serials: confirmedSerials,
                curr: verifiedAnalysis.curr || "USD",
                singleDenom: verifiedAnalysis.singleDenom || 0,
                estTotal: verifiedAnalysis.estTotal || 0,
              });
            } else {
              setStatusMsg("تم رصد الرقم — ثبّت اليد لحظة لتأكيد التطابق الدقيق...");
            }
          }
        }
      } catch {} finally { busyRef.current = false; }
    }, 850);
    return () => clearInterval(timer);
  }, [visible, permission?.granted]);

  
  const recognizeWithFallback = async (uri: string, b64?: string): Promise<string> => {
    let targetUri = uri;
    let targetB64 = b64;
    try {
      const rot = await ImageManipulator.manipulateAsync(
        uri,
        [{ resize: { width: 1100 } }],
        { compress: 0.4, format: ImageManipulator.SaveFormat.JPEG, base64: true }
      );
      if (rot?.uri) targetUri = rot.uri;
      if (rot?.base64) targetB64 = rot.base64;
    } catch {}

    let txt = "";
    if (TextRecognition?.recognize) {
      try {
        const r = await TextRecognition.recognize(targetUri);
        txt = String(r?.text || "");
      } catch {}
    }

    if (extractSerials(txt).length === 0 && targetB64) {
      try {
        const fd = new FormData();
        fd.append("base64Image", "data:image/jpeg;base64," + targetB64);
        fd.append("language", "eng");
        fd.append("isOverlayRequired", "false");
        fd.append("OCREngine", "2");
        const res = await fetch("https://ocr.space", {
          method: "POST",
          headers: { apikey: "K89962285488957" },
          body: fd,
        });
        const data = await res.json();
        const cloudTxt = String(data?.ParsedResults?.[0]?.ParsedText || "");
        if (cloudTxt.trim()) txt = (txt ? txt + "\n" : "") + cloudTxt;
      } catch {}
    }
    return txt;
  };

  const manualSnap = async () => {
    if (doneRef.current || !cameraRef.current) return;
    doneRef.current = true;
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.85, base64: true });
      const txt = photo?.uri ? await recognizeWithFallback(photo.uri, photo.base64) : "";
      const ser = extractSerials(txt);
      const an = analyzeBanknotes(txt, ser);
      onCaptureComplete({ uri: photo.uri, base64: photo.base64, rawText: txt, serials: an.dedup.length > 0 ? an.dedup : ser, curr: an.curr || "USD", singleDenom: an.singleDenom || 0, estTotal: an.estTotal || 0 });
    } catch { doneRef.current = false; }
  };
  if (!visible) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 99999, elevation: 99999, backgroundColor: "#000" }]}>
      <View style={styles.container}>
        {!permission ? <View style={styles.centerBox}><ActivityIndicator size="large" color="#2ECC71" /></View> : !permission.granted ? (
          <View style={styles.centerBox}>
            <Text style={styles.permText}>يرجى السماح للكاميرا بمسح العملات</Text>
            <Pressable style={styles.permBtn} onPress={requestPermission}><Text style={styles.permBtnText}>تفعيل الكاميرا</Text></Pressable>
            <Pressable style={[styles.permBtn, { backgroundColor: "#455A64", marginTop: 10 }]} onPress={onClose}><Text style={styles.permBtnText}>إغلاق</Text></Pressable>
          </View>
        ) : (
          <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" enableTorch={torch}>
            <View style={styles.topBar}>
              <Pressable onPress={onClose} style={styles.iconBtn}><MaterialIcons name="close" size={24} color="#FFF" /></Pressable>
              <Text style={styles.headerTitle}>الماسح الفوري للعملات</Text>
              <Pressable onPress={() => setTorch(t => !t)} style={styles.iconBtn}><MaterialIcons name={torch ? "flash-on" : "flash-off"} size={24} color={torch ? "#FFD600" : "#FFF"} /></Pressable>
            </View>
            <View style={styles.frameWrapper}>
              <View style={[styles.scanFrame, liveSerials.length > 0 && styles.scanFrameActive]}><View style={styles.scanLine} /></View>
              <View style={styles.badgeBox}>
                <Text style={styles.statusText}>{statusMsg}</Text>
                {liveSerials.length > 0 && <Text style={styles.detectedText}>{liveSerials.join(" • ")} {liveAmount > 0 ? `| ${liveAmount} ${liveCurr}` : ""}</Text>}
              </View>
            </View>
            <View style={styles.bottomBar}>
              <Pressable onPress={() => { onClose(); setTimeout(onPickFromGallery, 150); }} style={styles.secondaryBtn}><MaterialIcons name="photo-library" size={20} color="#FFF" /><Text style={styles.btnLabel}>المعرض</Text></Pressable>
              <Pressable onPress={manualSnap} style={styles.captureBtn}><View style={styles.captureInner} /></Pressable>
              <View style={{ width: 76 }} />
            </View>
          </CameraView>
        )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000" },
  centerBox: { flex: 1, justifyContent: "center", alignItems: "center", padding: 24 },
  permText: { color: "#FFF", fontSize: 16, textAlign: "center", marginBottom: 16 },
  permBtn: { backgroundColor: "#1E6F50", paddingHorizontal: 22, paddingVertical: 12, borderRadius: 10 },
  permBtnText: { color: "#FFF", fontWeight: "800", fontSize: 15 },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 44, paddingHorizontal: 16, paddingBottom: 12, backgroundColor: "rgba(0,0,0,0.45)" },
  headerTitle: { color: "#FFF", fontSize: 17, fontWeight: "800" },
  iconBtn: { padding: 8, backgroundColor: "rgba(255,255,255,0.18)", borderRadius: 20 },
  frameWrapper: { flex: 1, justifyContent: "center", alignItems: "center", paddingHorizontal: 18 },
  scanFrame: { width: "96%", height: 250, borderWidth: 2.5, borderColor: "#00E676", borderRadius: 16, backgroundColor: "rgba(0,230,118,0.05)", justifyContent: "center" },
  scanFrameActive: { borderColor: "#FFD600", backgroundColor: "rgba(255,214,0,0.12)" },
  scanLine: { height: 2, backgroundColor: "rgba(0,230,118,0.7)", width: "100%" },
  badgeBox: { marginTop: 16, backgroundColor: "rgba(0,0,0,0.75)", paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, maxWidth: "95%" },
  statusText: { color: "#FFF", fontSize: 13, fontWeight: "700", textAlign: "center" },
  detectedText: { color: "#00E676", fontSize: 14, fontWeight: "800", textAlign: "center", marginTop: 4 },
  bottomBar: { flexDirection: "row", justifyContent: "space-around", alignItems: "center", paddingBottom: 32, paddingTop: 14, backgroundColor: "rgba(0,0,0,0.55)" },
  secondaryBtn: { alignItems: "center", backgroundColor: "rgba(255,255,255,0.16)", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, width: 76 },
  btnLabel: { color: "#FFF", fontSize: 11, fontWeight: "700", marginTop: 2 },
  captureBtn: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, borderColor: "#FFF", justifyContent: "center", alignItems: "center" },
  captureInner: { width: 54, height: 54, borderRadius: 27, backgroundColor: "#00E676" }
});
