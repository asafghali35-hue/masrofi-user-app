import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Linking from "expo-linking";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useRouter } from "expo-router";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { trpc } from "@/lib/trpc";
import { getDeviceId } from "@/lib/sync";
import {
  clearRememberedLogin,
  getRememberedLogin,
  setRememberedLogin,
  setUserInfo,
} from "@/lib/_core/auth";

type Mode = "login" | "register" | "plans" | "code" | "device" | "reset";


const ARAB = ["لبنان","سوريا","الأردن","فلسطين","العراق","مصر","السعودية","الإمارات","الكويت","قطر","البحرين","عُمان","اليمن","ليبيا","تونس","الجزائر","المغرب","موريتانيا","السودان","الصومال","جيبوتي","جزر القمر"];
const ALL_COUNTRIES = [
  "لبنان", "سوريا", "الأردن", "فلسطين", "العراق", "مصر", "السعودية", "الإمارات", "الكويت", "قطر", "البحرين", "عُمان", "اليمن", "ليبيا", "تونس", "الجزائر", "المغرب", "موريتانيا", "السودان", "الصومال", "جيبوتي", "جزر القمر",
  "أفغانستان", "ألبانيا", "ألمانيا", "أندورا", "أنغولا", "الأرجنتين", "أرمينيا", "أستراليا", "النمسا", "أذربيجان", "البحرين", "بنغلاديش", "بيلاروسيا", "بلجيكا", "بليز", "بنين", "بوتان", "بوليفيا", "البوسنة والهرسك", "بوتسوانا", "البرازيل", "بروناي", "بلغاريا", "بوركينا فاسو", "بوروندي", "كمبوديا", "الكاميرون", "كندا", "تشاد", "تشيلي", "الصين", "كولومبيا", "الكونغو", "كوستاريكا", "ساحل العاج", "كرواتيا", "كوبا", "قبرص", "التشيك", "الدنمارك", "جمهورية الدومينيكان", "الإكوادور", "السلفادور", "إريتريا", "إستونيا", "إثيوبيا", "فنلندا", "فرنسا", "الغابون", "غامبيا", "جورجيا", "غانا", "اليونان", "غواتيمالا", "غينيا", "هايتي", "هندوراس", "المجر", "آيسلندا", "الهند", "إندونيسيا", "إيران", "أيرلندا", "إيطاليا", "جامايكا", "اليابان", "كازاخستان", "كينيا", "كوريا الجنوبية", "قيرغيزستان", "لاوس", "لاتفيا", "ليبيريا", "ليختنشتاين", "ليتوانيا", "لوكسمبورغ", "مدغشقر", "مالاوي", "ماليزيا", "المالديف", "مالي", "مالطا", "موريشيوس", "المكسيك", "مولدوفا", "موناكو", "منغوليا", "الجبل الأسود", "موزمبيق", "ميانمار", "ناميبيا", "نيبال", "هولندا", "نيوزيلندا", "نيكاراغوا", "النيجر", "نيجيريا", "مقدونيا الشمالية", "النرويج", "باكستان", "بنما", "باراغواي", "بيرو", "الفلبين", "بولندا", "البرتغال", "رومانيا", "روسيا", "رواندا", "السنغال", "صربيا", "سيراليون", "سنغافورة", "سلوفاكيا", "سلوفينيا", "جنوب أفريقيا", "جنوب السودان", "إسبانيا", "سريلانكا", "السويد", "سويسرا", "طاجيكستان", "تنزانيا", "تايلاند", "توغو", "تركيا", "تركمانستان", "أوغندا", "أوكرانيا", "المملكة المتحدة", "الولايات المتحدة", "أوروغواي", "أوزبكستان", "فنزويلا", "فيتنام", "زامبيا", "زيمبابوي"
];

const COUNTRY_DIAL_CODES: Record<string, string> = {"لبنان":"+961","Lebanon":"+961","السعودية":"+966","Saudi Arabia":"+966","الإمارات":"+971","UAE":"+971","سوريا":"+963","Syria":"+963","الأردن":"+962","Jordan":"+962","مصر":"+20","Egypt":"+20","العراق":"+964","Iraq":"+964","الكويت":"+965","Kuwait":"+965","قطر":"+974","Qatar":"+974","البحرين":"+973","Bahrain":"+973","عمان":"+968","Oman":"+968","فلسطين":"+970","Palestine":"+970","اليمن":"+967","Yemen":"+967","المغرب":"+212","الجزائر":"+213","تونس":"+216","ليبيا":"+218","السودان":"+249","تركيا":"+90","Turkey":"+90","USA":"+1","أمريكا":"+1","France":"+33","فرنسا":"+33","Germany":"+49","ألمانيا":"+49","UK":"+44","بريطانيا":"+44"};
function getDialCodeForCountry(c: string): string { for (const [k, v] of Object.entries(COUNTRY_DIAL_CODES)) { if (c.includes(k) || k.includes(c)) return v; } return ""; }
function isAccountSubscriptionExpired(u: any): boolean {
  if (!u || typeof u !== "object") return false;
  if (u.accountStatus === "expired" || u.isExpired === true) return true;
  const rawExp = u.expiresAt || u.subscriptionExpiresAt || u.validUntil || u.endDate;
  if (!rawExp) return false;
  const ts = new Date(rawExp).getTime();
  return !Number.isNaN(ts) && Date.now() > ts;
}

function buildSafeUserPayload(formObj: any, uname: string) {
  const safe: Record<string, any> = {};
  if (formObj && typeof formObj === "object") {
    for (const [k, v] of Object.entries(formObj)) {
      const lower = k.toLowerCase();
      if (lower.includes("password") || lower.includes("pass") || lower.includes("secret") || lower.includes("token")) continue;
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        safe[k] = typeof v === "string" ? v.trim() : v;
      }
    }
  }
  const cleanUser = String(uname || safe.username || "").trim();
  if (cleanUser) safe.username = cleanUser;
  return safe;
}

export default function LoginScreen() {
  const router = useRouter();
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const [mode, setMode] = useState<Mode>("login");
  const [busy, setBusy] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [email, setEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [showCalendar, setShowCalendar] = useState(false);
  const [dobDay, setDobDay] = useState("");
  const [dobMonth, setDobMonth] = useState("");
  const [dobYear, setDobYear] = useState("");
  const [rememberLogin, setRememberLogin] = useState(false);
  const [form, setForm] = useState({
    username: "",
    name: "",
    familyName: "",
    birthDate: "",
    country: "",
    phone: "",
    email: "",
    password: "",
  });
  const [approvalCode, setApprovalCode] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  const login = trpc.auth.login.useMutation();
  const register = trpc.auth.register.useMutation();
  const requestActivation = trpc.auth.requestActivation.useMutation();
  const activate = trpc.auth.activateWithCode.useMutation();
  const approveDevice = trpc.auth.approveDeviceWithCode.useMutation();
  const reset = trpc.auth.requestPasswordReset.useMutation();
  const completeReset = trpc.auth.completePasswordReset.useMutation();
  useEffect(() => {
    getRememberedLogin().then((saved) => {
      if (!saved) return;
      setUsername(saved.username);
      setPassword(saved.password);
      setRememberLogin(true);
    });
  }, []);
  const saveAndOpen = async (user: any) => {
    if (isAccountSubscriptionExpired(user)) {
      await AsyncStorage.removeItem("masrofi_last_active_user").catch(() => {});
      await AsyncStorage.removeItem("masrofi_offline_creds").catch(() => {});
      Alert.alert("انتهى الاشتراك", "انتهت مدة اشتراك الحساب، عليك التواصل مع الإدارة لتجديد الاشتراك.");
      setMode("plans");
      return;
    }
    const cleanUsername = String(user?.username || username || "").trim().toLowerCase();
    const cleanUser = { ...user, username: cleanUsername || user?.username, name: user?.name || cleanUsername, accountStatus: "active", lastSignedIn: new Date() };
    await AsyncStorage.multiRemove(["masrofi-dashboard-v1", "masrofi-settings-v1", "masrofi-profile-v1", "masrofi_active_account_user"]).catch(() => {});
    if (cleanUsername) {
      const checkU = String(username || "").trim().toLowerCase();
      if (checkU) {
        const stRes = await Promise.race([
          fetch(`https://masrofi-admin-new.onrender.com/api/user-status/${encodeURIComponent(checkU)}`).then((r) => r.json()).catch(() => null),
          new Promise<null>((res) => setTimeout(() => res(null), 10000)),
        ]);
        const savedExp = await AsyncStorage.getItem(`masrofi_sub_exp_${checkU}`).catch(() => null);
        const expVal = stRes?.expiresAt || savedExp;
        const isExpiredLocal = !stRes?.lifetime && expVal && Date.now() > new Date(expVal).getTime();
        if ((stRes && stRes.ok && (stRes.isExpired || stRes.status === "expired" || stRes.status === "pending")) || isExpiredLocal) {
          Alert.alert("انتهى الاشتراك", "انتهت مدة اشتراك الحساب، عليك التواصل مع الإدارة لتجديد الاشتراك.");
          return;
        }
        if (stRes?.expiresAt) await AsyncStorage.setItem(`masrofi_sub_exp_${checkU}`, String(stRes.expiresAt)).catch(() => {});
      }
      await AsyncStorage.setItem("masrofi_last_active_user", cleanUsername).catch(() => {});
      await AsyncStorage.setItem("masrofi_offline_creds", JSON.stringify({ username: cleanUsername, password, user: cleanUser })).catch(() => {});
    }
    await setUserInfo(cleanUser as any);
    router.replace("/(tabs)");
  };
  const doLogin = async () => {
    setBusy(true);
    try {
      let result: any = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          const authRes = await fetch("https://masrofi-admin-new.onrender.com/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: attempt % 2 === 0 ? String(username || "").trim().replace(/^@+/, "").toLowerCase() : String(username || "").trim().replace(/^@+/, ""), password: String(password || "").trim() }),
          });
          const authText = await authRes.text();
          result = JSON.parse(authText);
          if (!authRes.ok || !result?.ok) { if (attempt === 0) continue; throw new Error(result?.error || "فشل تسجيل الدخول"); }
          break;
        } catch (err: any) {
          if (err instanceof SyntaxError && attempt < 5) {
            await new Promise((r) => setTimeout(r, 8000));
            continue;
          }
          throw err;
        }
      }
      if (!result?.user) throw new Error(result?.error || "تعذر استلام بيانات الحساب");
      if (isAccountSubscriptionExpired(result.user)) {
        await AsyncStorage.removeItem("masrofi_last_active_user").catch(() => {});
        await AsyncStorage.removeItem("masrofi_offline_creds").catch(() => {});
        throw new Error("انتهت مدة اشتراك الحساب، عليك التواصل مع الإدارة.");
      }
      const loginUsername = String(result?.user?.username || username || "").trim().toLowerCase();
      const cleanLoginUser = { ...result.user, username: loginUsername, name: result?.user?.name || loginUsername, accountStatus: "active", lastSignedIn: new Date() };
      await AsyncStorage.multiRemove(["masrofi-dashboard-v1", "masrofi-settings-v1", "masrofi-profile-v1", "masrofi_active_account_user"]).catch(() => {});
      if (loginUsername) {
        await AsyncStorage.setItem("masrofi_last_active_user", loginUsername).catch(() => {});
        await AsyncStorage.setItem("masrofi_offline_creds", JSON.stringify({ username: loginUsername, password, user: cleanLoginUser })).catch(() => {});
      }
      await setUserInfo(cleanLoginUser as any);
      if (rememberLogin) await setRememberedLogin(username, password);
      else await clearRememberedLogin();
      try {
        await AsyncStorage.setItem(
          "masrofi_offline_creds",
          JSON.stringify({ username: (username || "").trim(), password, user: result.user })
        );
      } catch {}
      if (result.requiresActivation) setMode("plans");
      else router.replace("/(tabs)");
    } catch (e: any) {
      const msg = String(e?.message ?? "");
      if (msg.includes("يحتاج إلى موافقة")) {
        setMode("device");
        return;
      }
      // Offline fallback: check cached offline credentials OR remembered login credentials
      try {
        const uClean = String(username || "").trim().replace(/^@+/, "").toLowerCase();
        const pwdClean = String(password || "").trim();
        if (uClean && pwdClean) {
          const stResp = await fetch("https://masrofi-admin-new.onrender.com/api/user-status/" + encodeURIComponent(uClean)).then((x) => x.json()).catch(() => null);
          if (stResp?.ok && (stResp?.status === "active" || stResp?.accountStatus === "active") && !stResp?.isExpired) {
            const regRaw = await AsyncStorage.getItem("masrofi_reg_info_" + uClean).catch(() => null);
            let regObj = {} as any;
            try { if (regRaw) regObj = JSON.parse(regRaw); } catch {}
            const activeUserObj = { ...regObj, id: regObj?.id || Date.now(), username: uClean, name: regObj?.fullName || regObj?.name || uClean, fullName: regObj?.fullName || regObj?.name || uClean, status: "active", accountStatus: "active", expiresAt: stResp?.expiresAt || null, lifetime: Boolean(stResp?.lifetime), remainingDays: stResp?.remainingDays ?? null, lastSignedIn: new Date() };
            await fetch("https://masrofi-admin-new.onrender.com/api/auth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...activeUserObj, password: pwdClean }) }).catch(() => null);
            await AsyncStorage.setItem("masrofi_last_active_user", uClean).catch(() => {});
            await AsyncStorage.setItem("masrofi_active_account_user", JSON.stringify(activeUserObj)).catch(() => {});
            await AsyncStorage.setItem("masrofi_offline_creds", JSON.stringify({ username: uClean, password: pwdClean, user: activeUserObj })).catch(() => {});
            await setUserInfo(activeUserObj as any);
            router.replace("/(tabs)");
            return;
          }
        }
        const uInput = (username || "").trim().toLowerCase();
        const savedRaw = await AsyncStorage.getItem("masrofi_offline_creds");
        if (savedRaw) {
          const saved = JSON.parse(savedRaw);
          if (saved.username && saved.username.toLowerCase() === uInput && saved.password === password) {
            const offlineUser = saved.user || { id: 1, username: saved.username, name: saved.username };
                if (isAccountSubscriptionExpired(offlineUser)) {
                  Alert.alert("انتهى الاشتراك", "انتهت مدة اشتراك الحساب، عليك التواصل مع الإدارة.");
                  return;
                }
                await setUserInfo({ ...offlineUser, lastSignedIn: new Date() } as any);
            router.replace("/(tabs)");
            return;
          }
        }
        const rem = await getRememberedLogin().catch(() => null);
        if (rem && rem.username) { try { await AsyncStorage.setItem("masrofi_offline_creds", JSON.stringify({ username: rem.username.trim(), password: rem.password })); } catch {} }
        if (rem && rem.username && rem.username.toLowerCase() === uInput && rem.password === password) {
          let fallbackUser: any = { id: 1, username: rem.username, name: rem.username };
          try {
            const activeRaw = await AsyncStorage.getItem("masrofi_active_account_user");
            if (activeRaw) fallbackUser = JSON.parse(activeRaw);
          } catch {}
          await setUserInfo({ ...fallbackUser, lastSignedIn: new Date() } as any);
          router.replace("/(tabs)");
          return;
        }
      } catch {}
      Alert.alert("تعذر الدخول", msg.includes("fetch") || msg.includes("UnknownHost") ? "لا يوجد اتصال بالإنترنت. يرجى تسجيل الدخول مرة واحدة بوجود الإنترنت لتفعيل الدخول أوفلاين." : (msg || "تحقق من البيانات"));
    } finally {
      setBusy(false);
    }
  };
  const doRegister = async () => {
    const manualDob = (dobYear && dobMonth && dobDay) ? `${dobYear.padStart(4,"0")}-${dobMonth.padStart(2,"0")}-${dobDay.padStart(2,"0")}` : form.birthDate;
    if (!form.name.trim() || !form.familyName.trim() || !form.username.trim() || !form.password.trim() || !form.country.trim() || !form.phone.replace(/\+\d+\s*/, "").trim() || !manualDob.trim()) {
      Alert.alert("تنبيه", "جميع الحقول إلزامية (الاسم، العائلة، اسم المستخدم، كلمة المرور، البلد، رقم الجوال، وتاريخ الميلاد) ما عدا البريد الإلكتروني.");
      return;
    }
    if (manualDob !== form.birthDate) { form.birthDate = manualDob; update("birthDate", manualDob); }
    setBusy(true);
    try {
      const regRes = await fetch("https://masrofi-admin-new.onrender.com/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, birthDate: manualDob }),
      });
      const regText = await regRes.text();
      let result: any;
      try { result = JSON.parse(regText); } catch { throw new Error("السيرفر قيد التشغيل، حاول بعد ثوانٍ"); }
      if (!regRes.ok || !result?.ok) throw new Error(result?.error || "فشل إنشاء الحساب");
      const regUsername = String(result?.user?.username || result?.username || username || "").trim().toLowerCase();
      const safeRegInfo = buildSafeUserPayload(typeof form !== "undefined" ? form : {}, regUsername);
      const cleanRegUser = { ...safeRegInfo, ...result.user, username: regUsername, name: result?.user?.name || safeRegInfo.fullName || regUsername, accountStatus: "active", lastSignedIn: new Date() };
      await AsyncStorage.multiRemove(["masrofi-dashboard-v1", "masrofi-settings-v1", "masrofi-profile-v1", "masrofi_active_account_user", "masrofi_last_active_user", "masrofi_offline_creds"]).catch(() => {});
      if (regUsername) {
        await AsyncStorage.setItem("masrofi_last_active_user", regUsername).catch(() => {});
        await AsyncStorage.setItem(`masrofi_reg_info_${regUsername}`, JSON.stringify(safeRegInfo)).catch(() => {});
        await AsyncStorage.setItem("masrofi_offline_creds", JSON.stringify({ username: regUsername, password, user: cleanRegUser })).catch(() => {});
      }
      await setUserInfo(cleanRegUser as any);
      setUsername(regUsername);
      setMode("plans");
    } catch (e: any) {
      Alert.alert("تعذر إنشاء الحساب", e?.message ?? "تحقق من البيانات");
    } finally {
      setBusy(false);
    }
  };
  const chooseDuration = async () => {
    const days = Number(durationDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      Alert.alert("مدة غير صحيحة", "أدخل عددًا صحيحًا من 1 إلى 365 يومًا");
      return;
    }
    setBusy(true);
    try {
      const activeUname = String(username || (typeof form !== "undefined" ? (form as any).username : "") || "").trim().toLowerCase();
      let storedRegInfo: Record<string, any> = {};
      if (activeUname) {
        const rawStored = await AsyncStorage.getItem(`masrofi_reg_info_${activeUname}`).catch(() => null);
        if (rawStored) { try { storedRegInfo = JSON.parse(rawStored); } catch {} }
      }
      const fullUserDetails = { ...storedRegInfo, ...buildSafeUserPayload(typeof form !== "undefined" ? form : {}, activeUname) };
      await requestActivation.mutateAsync({ durationDays: days, username: activeUname, userInfo: fullUserDetails, ...fullUserDetails } as any);
      Alert.alert(
        "تم إرسال الطلب",
        "تم إرسال طلب التفعيل إلى الإدارة. بعد الموافقة أدخل الكود هنا.",
      );
      setMode("code");
    } catch (e: any) {
      Alert.alert("تعذر إرسال الطلب", e?.message ?? "حاول مجددًا");
    } finally {
      setBusy(false);
    }
  };
  const verifyCode = async () => {
    setBusy(true);
    try {
      const result = await activate.mutateAsync({ code });
      await saveAndOpen(result.user);
    } catch (e: any) {
      Alert.alert("الكود غير مقبول", e?.message ?? "لم تتم الموافقة بعد");
    } finally {
      setBusy(false);
    }
  };
  const verifyDevice = async () => {
    setBusy(true);
    try {
      const result = await approveDevice.mutateAsync({
        username,
        approvalCode,
        deviceId: await getDeviceId(),
      });
      await saveAndOpen(result.user);
    } catch (e: any) {
      Alert.alert("رمز الجهاز غير مقبول", e?.message ?? "تحقق من الرمز");
    } finally {
      setBusy(false);
    }
  };
  const update = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  if (mode === "plans")
    return (
      <Page
        title="طلب تفعيل الحساب"
        subtitle="أدخل مدة الاشتراك بالأيام، من يوم واحد إلى 365 يومًا"
      >
        <Field
          label="مدة الاشتراك بالأيام"
          value={durationDays}
          onChangeText={setDurationDays}
          placeholder="30"
          keyboardType="number-pad"
        />
        <Text style={styles.planMeta}>
          سيحدد المدير الصلاحيات والمدة النهائية عند اعتماد الطلب.
        </Text>
        <Primary
          text="إرسال طلب التفعيل"
          onPress={chooseDuration}
          busy={busy}
        />
        <Link text="لدي كود تفعيل" onPress={() => setMode("code")} />
      </Page>
    );
  if (mode === "code")
    return (
      <Page title="تفعيل الحساب" subtitle="أدخل الكود الذي منحك إياه المدير">
        <Field
          label="كود التفعيل"
          value={code}
          onChangeText={setCode}
          placeholder="HS-XXXXXXXXXX"
        />
        <Primary text="تفعيل الحساب" onPress={verifyCode} busy={busy} />
        <Link text="العودة لاختيار الاشتراك" onPress={() => setMode("plans")} />
      </Page>
    );
  if (mode === "device")
    return (
      <Page
        title="اعتماد هاتف جديد"
        subtitle="أدخل رمز اعتماد الجهاز الذي أعطاك إياه المدير"
      >
        <Field
          label="اسم المستخدم"
          value={username}
          onChangeText={setUsername}
          placeholder="اسم المستخدم"
        />
        <Field
          label="رمز اعتماد الجهاز"
          value={approvalCode}
          onChangeText={setApprovalCode}
          placeholder="DV-XXXXXXXXXX"
        />
        <Primary text="اعتماد هذا الهاتف" onPress={verifyDevice} busy={busy} />
        <Link text="العودة لتسجيل الدخول" onPress={() => setMode("login")} />
      </Page>
    );
  if (mode === "reset")
    return (
      <Page
        title="استرجاع الحساب"
        subtitle="سيظهر الرمز في لوحة الإدارة بعد طلبه"
      >
        <Field
          label="اسم المستخدم أو البريد الإلكتروني"
          value={email}
          onChangeText={setEmail}
          placeholder="اسم المستخدم أو البريد الإلكتروني"
          autoCapitalize="none"
        />
        <Primary
          text="طلب رمز الاستعادة"
          onPress={async () => {
            try {
              const result = await reset.mutateAsync({ identifier: email });
              Alert.alert("تم تسجيل الطلب", result.message);
            } catch (e: any) {
              Alert.alert("تعذر الطلب", e?.message ?? "حاول مجددًا");
            }
          }}
        />
        <Field
          label="رمز الاستعادة من المدير"
          value={resetCode}
          onChangeText={setResetCode}
          placeholder="رمز الاستعادة"
          autoCapitalize="characters"
        />
        <Field
          label="كلمة المرور الجديدة"
          value={resetPassword}
          onChangeText={setResetPassword}
          placeholder="8 أحرف على الأقل"
          secureTextEntry
        />
        <Primary
          text="تغيير كلمة المرور"
          onPress={async () => {
            try {
              const result = await completeReset.mutateAsync({
                identifier: email,
                code: resetCode,
                newPassword: resetPassword,
              });
              Alert.alert("تم بنجاح", result.message);
              setMode("login");
            } catch (e: any) {
              Alert.alert(
                "تعذر تغيير كلمة المرور",
                e?.message ?? "تحقق من الرمز",
              );
            }
          }}
        />
        <Text style={styles.planMeta}>
          الرمز عشوائي وصالح لمدة 15 دقيقة ويُستخدم مرة واحدة فقط.
        </Text>
        <Link text="العودة للدخول" onPress={() => setMode("login")} />
      </Page>
    );
  return (
    <Page
      title={mode === "register" ? "إنشاء حساب جديد" : "تسجيل الدخول"}
      subtitle={
        mode === "register"
          ? "أنشئ حسابك واطلب التفعيل"
          : "حسابك المحاسبي الآمن"
      }
    >
      {mode === "register" ? (
        <>
          <Field
            label="اسم المستخدم"
            value={form.username}
            onChangeText={(v: string) => update("username", v)}
            placeholder="اسم المستخدم"
            autoCapitalize="none"
          />
          <Field
            label="الاسم"
            value={form.name}
            onChangeText={(v: string) => update("name", v)}
            placeholder="الاسم"
          />
          <Field
            label="العائلة"
            value={form.familyName}
            onChangeText={(v: string) => update("familyName", v)}
            placeholder="اسم العائلة"
          />
          <View style={styles.field}>
            <Text style={styles.label}>تاريخ الولادة</Text>
            <Pressable
              onPress={() => setShowCalendar(true)}
              style={styles.input}
            >
              <Text
                style={{
                  color: form.birthDate ? "#1D3027" : "#9BA9A1",
                  textAlign: "right",
                }}
              >
                {form.birthDate || "اختر التاريخ من التقويم"}
              </Text>
            </Pressable>
            <View style={{ flexDirection: "row-reverse", gap: 8, marginTop: 8, marginBottom: 8 }}>
              <TextInput value={dobDay} onChangeText={(v) => { const d = v.replace(/[^0-9]/g, "").slice(0, 2); setDobDay(d); if (dobYear && dobMonth && d) update("birthDate", `${dobYear.padStart(4,"0")}-${dobMonth.padStart(2,"0")}-${d.padStart(2,"0")}`); }} placeholder="اليوم (DD)" keyboardType="number-pad" maxLength={2} style={{ flex: 1, backgroundColor: "#F3F7F5", borderRadius: 12, padding: 10, textAlign: "center" }} />
              <TextInput value={dobMonth} onChangeText={(v) => { const m = v.replace(/[^0-9]/g, "").slice(0, 2); setDobMonth(m); if (dobYear && m && dobDay) update("birthDate", `${dobYear.padStart(4,"0")}-${m.padStart(2,"0")}-${dobDay.padStart(2,"0")}`); }} placeholder="الشهر (MM)" keyboardType="number-pad" maxLength={2} style={{ flex: 1, backgroundColor: "#F3F7F5", borderRadius: 12, padding: 10, textAlign: "center" }} />
              <TextInput value={dobYear} onChangeText={(v) => { const y = v.replace(/[^0-9]/g, "").slice(0, 4); setDobYear(y); if (y.length === 4 && dobMonth && dobDay) update("birthDate", `${y}-${dobMonth.padStart(2,"0")}-${dobDay.padStart(2,"0")}`); }} placeholder="السنة (YYYY)" keyboardType="number-pad" maxLength={4} style={{ flex: 1.4, backgroundColor: "#F3F7F5", borderRadius: 12, padding: 10, textAlign: "center" }} />
            </View>
            {showCalendar && (
              <DateTimePicker
                value={
                  form.birthDate
                    ? new Date(form.birthDate)
                    : new Date(2000, 0, 1)
                }
                mode="date"
                display="default"
                maximumDate={new Date()}
                onChange={(_, date) => {
                  setShowCalendar(false);
                  if (date)
                    update("birthDate", date.toISOString().slice(0, 10));
                }}
              />
            )}
          </View>
          <View style={{ marginBottom: 10 }}>
      <Text style={{ color: "#1A2E25", fontWeight: "700", textAlign: "right", marginBottom: 6 }}>البلد</Text>
      <Pressable onPress={() => setShowCountryPicker(true)} style={{ backgroundColor: "#F6FAF8", borderWidth: 1, borderColor: "#D6E5DD", borderRadius: 12, padding: 13, flexDirection: "row-reverse", justifyContent: "space-between" }}>
        <Text style={{ color: form.country ? "#132A20" : "#8FA399", fontWeight: "700" }}>{form.country || "اختر البلد"}</Text>
        <Text style={{ color: "#1F7A54" }}>▼</Text>
      </Pressable>
    </View>
    <Modal visible={showCountryPicker} transparent animationType="slide">
      <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <View style={{ backgroundColor: "#FFF", borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: "80%", padding: 16 }}>
          <Text style={{ fontSize: 17, fontWeight: "800", textAlign: "right", marginBottom: 10 }}>اختر البلد</Text>
          <TextInput value={countrySearch} onChangeText={setCountrySearch} placeholder="ابحث عن الدولة..." textAlign="right" style={{ backgroundColor: "#F3F7F5", borderRadius: 12, padding: 11, marginBottom: 10 }} />
          <ScrollView keyboardShouldPersistTaps="handled">
            {ALL_COUNTRIES.filter((c) => c.includes(countrySearch.trim())).map((c) => (
              <Pressable key={c} onPress={() => { update("country", c); const dial = getDialCodeForCountry(c); if (dial) update("phone", dial + " "); setShowCountryPicker(false); setCountrySearch(""); }} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#EEF4F1" }}>
                <Text style={{ textAlign: "right", fontSize: 15, fontWeight: "700" }}>{c}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable onPress={() => setShowCountryPicker(false)} style={{ marginTop: 10, backgroundColor: "#E8F0EC", padding: 12, borderRadius: 12, alignItems: "center" }}>
            <Text style={{ fontWeight: "800" }}>إغلاق</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
          <Field
            label="رقم الهاتف"
            value={form.phone}
            onChangeText={(v: string) => update("phone", v)}
            placeholder="رقم الهاتف"
            keyboardType="phone-pad"
          />
          <Field
            label="البريد الإلكتروني (اختياري)"
            value={form.email}
            onChangeText={(v: string) => update("email", v)}
            placeholder="name@example.com"
            keyboardType="email-address"
          />
          <Field
            label="كلمة المرور"
            value={form.password}
            onChangeText={(v: string) => update("password", v)}
            placeholder="8 أحرف على الأقل"
            secureTextEntry
          />
          <Primary
            text="إنشاء الحساب وإرسال الطلب"
            onPress={doRegister}
            busy={busy}
          />
          <Link text="لدي حساب بالفعل" onPress={() => setMode("login")} />
        </>
      ) : (
        <>
          <Field
            label="اسم المستخدم"
            value={username}
            onChangeText={setUsername}
            placeholder="اسم المستخدم"
          />
          <Field
            label="كلمة المرور"
            value={password}
            onChangeText={setPassword}
            placeholder="كلمة المرور"
            secureTextEntry
          />
          <Pressable
            onPress={() => setRememberLogin((current) => !current)}
            style={styles.rememberRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: rememberLogin }}
          >
            <View
              style={[styles.checkbox, rememberLogin && styles.checkboxActive]}
            >
              {rememberLogin && (
                <MaterialIcons name="check" size={15} color="#FFFFFF" />
              )}
            </View>
            <Text style={styles.rememberText}>
              حفظ اسم المستخدم وكلمة السر على هذا الجهاز
            </Text>
          </Pressable>
          <Primary text="دخول" onPress={doLogin} busy={busy} />
          <Link text="إنشاء حساب جديد" onPress={() => setMode("register")} />
          <Link
            text="لدي رمز اعتماد هاتف جديد"
            onPress={() => setMode("device")}
          />
          <Link
            text="استرجاع الحساب أو كلمة المرور"
            onPress={() => setMode("reset")}
          />
        </>
      )}
    </Page>
  );
}
function Page({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <ScrollView contentContainerStyle={styles.page}>
      <View style={styles.logo}>
        <MaterialIcons
          name="account-balance-wallet"
          size={36}
          color="#287B5B"
        />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
      <View style={styles.card}>{children}</View>
      <Pressable
          onPress={() => Linking.openURL("whatsapp://send?phone=96170771176").catch(() => Linking.openURL("https://whatsapp.com96170771176"))}
          style={{
            marginTop: 18,
            paddingVertical: 12,
            paddingHorizontal: 20,
            borderRadius: 16,
            backgroundColor: "rgba(255,255,255,0.12)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.25)",
            alignItems: "center",
          }}
        >
          <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 15 }}>
            تصميم : ابو محمد دهيني
          </Text>
          <Text style={{ color: "#A7F3D0", fontWeight: "800", fontSize: 14, marginTop: 4 }}>
            رقم واتس اب : 0096170771176 💬
          </Text>
        </Pressable>
    </ScrollView>
  );
}
function Field({ label, ...props }: any) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        style={styles.input}
        textAlign="right"
        placeholderTextColor="#9BA9A1"
      />
    </View>
  );
}
function Primary({
  text,
  onPress,
  busy,
}: {
  text: string;
  onPress: () => void;
  busy?: boolean;
}) {
  return (
    <Pressable disabled={busy} onPress={onPress} style={styles.primary}>
      <Text style={styles.primaryText}>{busy ? "يرجى الانتظار..." : text}</Text>
    </Pressable>
  );
}
function Link({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.link}>
      <Text style={styles.linkText}>{text}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  page: {
    flexGrow: 1,
    backgroundColor: "#173D32",
    padding: 22,
    justifyContent: "center",
  },
  logo: {
    alignSelf: "center",
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: "#DFF2E6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: "800",
    textAlign: "center",
  },
  subtitle: {
    color: "#BBD6C7",
    textAlign: "center",
    marginTop: 7,
    marginBottom: 20,
  },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 18 },
  field: { marginBottom: 10 },
  label: {
    color: "#40564B",
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
    marginBottom: 5,
  },
  input: {
    borderWidth: 1,
    borderColor: "#D8E4DC",
    borderRadius: 11,
    padding: 12,
    color: "#1D3027",
    backgroundColor: "#FBFDFC",
  },
  primary: {
    backgroundColor: "#287B5B",
    borderRadius: 12,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 7,
  },
  primaryText: { color: "#FFFFFF", fontWeight: "800" },
  link: { alignItems: "center", padding: 10 },
  linkText: { color: "#287B5B", fontWeight: "800", fontSize: 12 },
  rememberRow: {
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  checkbox: {
    width: 21,
    height: 21,
    borderWidth: 1,
    borderColor: "#B8C9BD",
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxActive: { backgroundColor: "#287B5B", borderColor: "#287B5B" },
  rememberText: { flex: 1, color: "#52625A", fontSize: 11, textAlign: "right" },
  brand: { color: "#A7C4B6", textAlign: "center", marginTop: 20, fontSize: 12 },
  planList: { gap: 10 },
  plan: {
    borderWidth: 1,
    borderColor: "#D8E4DC",
    borderRadius: 14,
    padding: 14,
    flexDirection: "row-reverse",
    justifyContent: "space-between",
    alignItems: "center",
  },
  planTitle: {
    color: "#1D3027",
    fontWeight: "800",
    textAlign: "right",
    fontSize: 15,
  },
  planMeta: {
    color: "#76887D",
    fontSize: 11,
    textAlign: "right",
    marginTop: 4,
  },
  price: { color: "#287B5B", fontSize: 23, fontWeight: "900" },
});
