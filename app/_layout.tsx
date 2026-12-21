import * as Speech from "expo-speech";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "@/global.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useMemo, useState } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import "react-native-reanimated";
import { Platform, StyleSheet, Text, View } from "react-native";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import "@/lib/_core/nativewind-pressable";
import { ThemeProvider } from "@/lib/theme-provider";
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  initialWindowMetrics,
} from "react-native-safe-area-context";
import type { EdgeInsets, Metrics, Rect } from "react-native-safe-area-context";

import { trpc, createTRPCClient } from "@/lib/trpc";
import { getUserInfo } from "@/lib/_core/auth";
import { initManusRuntime, subscribeSafeAreaInsets } from "@/lib/_core/manus-runtime";

const DEFAULT_WEB_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const DEFAULT_WEB_FRAME: Rect = { x: 0, y: 0, width: 0, height: 0 };

export const unstable_settings = {
  anchor: "(tabs)",
};

export default function RootLayout() {
  const welcomeSpokenRef = React.useRef(false);
  React.useEffect(() => {
    if (welcomeSpokenRef.current) return;
    welcomeSpokenRef.current = true;
    const timer = setTimeout(async () => {
      try {
        const customGreeting = await AsyncStorage.getItem("masrofi_welcome_text").catch(() => null);
        let message = (customGreeting || "").trim();
        if (!message) {
          const lastUser = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
          const scopedProfileKey = lastUser && lastUser !== "default" ? `masrofi:${lastUser}:masrofi-profile-v1` : "masrofi-profile-v1";
          const rawProfile =
            (await AsyncStorage.getItem(scopedProfileKey).catch(() => null)) ||
            (await AsyncStorage.getItem("masrofi-profile-v1").catch(() => null));
          let actualName = "";
          if (rawProfile) {
            try {
              const parsed = JSON.parse(rawProfile);
              actualName = String(parsed?.fullName || parsed?.name || parsed?.ownerName || "").trim();
            } catch {}
          }
          if (!actualName && lastUser && lastUser !== "default") {
            actualName = lastUser;
          }
          message = actualName ? `أهلاً وسهلاً بك يا ${actualName}` : "أهلاً وسهلاً بك أيها المستخدم";
        }
        if (Speech && typeof Speech.speak === "function") {
          Speech.speak(message, { language: "ar", pitch: 1.0, rate: 0.95 });
        }
      } catch {}
    }, 1100);
    return () => clearTimeout(timer);
  }, []);
    const initialInsets = initialWindowMetrics?.insets ?? DEFAULT_WEB_INSETS;
  const initialFrame = initialWindowMetrics?.frame ?? DEFAULT_WEB_FRAME;

  const [insets, setInsets] = useState<EdgeInsets>(initialInsets);
  const [frame, setFrame] = useState<Rect>(initialFrame);
  const [showWelcome, setShowWelcome] = useState(true);

  // Initialize Manus runtime for cookie injection from parent container
  useEffect(() => {
    initManusRuntime();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setShowWelcome(false), 2200);
    return () => clearTimeout(timer);
  }, []);

  const handleSafeAreaUpdate = useCallback((metrics: Metrics) => {
    setInsets(metrics.insets);
    setFrame(metrics.frame);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const unsubscribe = subscribeSafeAreaInsets(handleSafeAreaUpdate);
    return () => unsubscribe();
  }, [handleSafeAreaUpdate]);

  // Create clients once and reuse them
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Disable automatic refetching on window focus for mobile
            refetchOnWindowFocus: false,
            // Retry failed requests once
            retry: 1,
          },
        },
      }),
  );
  const [trpcClient] = useState(() => createTRPCClient());

  // Ensure minimum 8px padding for top and bottom on mobile
  const providerInitialMetrics = useMemo(() => {
    const metrics = initialWindowMetrics ?? { insets: initialInsets, frame: initialFrame };
    return {
      ...metrics,
      insets: {
        ...metrics.insets,
        top: Math.max(metrics.insets.top, 16),
        bottom: Math.max(metrics.insets.bottom, 12),
      },
    };
  }, [initialInsets, initialFrame]);

  const content = showWelcome ? <WelcomeScreen /> : (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          {/* Default to hiding native headers so raw route segments don't appear (e.g. "(tabs)", "products/[id]"). */}
          {/* If a screen needs the native header, explicitly enable it and set a human title via Stack.Screen options. */}
          {/* in order for ios apps tab switching to work properly, use presentation: "fullScreenModal" for login page, whenever you decide to use presentation: "modal*/}
          <AuthAwareStack />
          <StatusBar style="auto" />
        </QueryClientProvider>
      </trpc.Provider>
    </GestureHandlerRootView>
  );

  const shouldOverrideSafeArea = Platform.OS === "web";

  if (shouldOverrideSafeArea) {
    return (
      <ThemeProvider>
        <SafeAreaProvider initialMetrics={providerInitialMetrics}>
          <SafeAreaFrameContext.Provider value={frame}>
            <SafeAreaInsetsContext.Provider value={insets}>
              {content}
            </SafeAreaInsetsContext.Provider>
          </SafeAreaFrameContext.Provider>
        </SafeAreaProvider>
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider>
      <SafeAreaProvider initialMetrics={providerInitialMetrics}>{content}</SafeAreaProvider>
    </ThemeProvider>
  );
}

function AuthAwareStack() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    (async () => {
      let user: any = null;
      const lastUser = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
      if (lastUser && lastUser !== "default") {
        user = { id: 1, username: lastUser, name: lastUser, accountStatus: "active" };
      } else {
        const rawCreds = await AsyncStorage.getItem("masrofi_offline_creds").catch(() => null);
        if (rawCreds) {
          try {
            const parsed = JSON.parse(rawCreds);
            const firstUser = parsed?.username || Object.keys(parsed || {})[0];
            if (firstUser) user = { id: 1, username: firstUser, name: firstUser, accountStatus: "active" };
          } catch {}
        }
      }
      if (!user) {
        const remoteUser = await Promise.race([
          getUserInfo().catch(() => null),
          new Promise<null>((res) => setTimeout(() => res(null), 2500)),
        ]);
        if (remoteUser && (remoteUser.username || remoteUser.id)) {
          user = remoteUser;
        }
      } else {
        void getUserInfo().catch(() => null);
      }
      const active = Boolean(user?.username || user?.id || user?.accountStatus === "active");
      setReady(true);
      router.replace(active ? "/(tabs)" : "/login");
    })();
  }, [router]);
  if (!ready) return <View style={{ flex: 1, backgroundColor: "#173D32" }} />;
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="login" /><Stack.Screen name="(tabs)" /><Stack.Screen name="oauth/callback" /></Stack>;
}

function WelcomeScreen() {
  return (
    <View style={welcomeStyles.screen}>
      <View style={welcomeStyles.mark}><MaterialIcons name="account-balance-wallet" size={40} color="#287B5B" /></View>
      <Text style={welcomeStyles.title}>حساباتي</Text>
      <Text style={welcomeStyles.subtitle}>نظامك المحاسبي الشخصي</Text>
      <View style={welcomeStyles.divider} />
      <Text style={welcomeStyles.creator}>تصميم وتطوير</Text>
      <Text style={welcomeStyles.creatorName}>powersol</Text>
      <Text style={welcomeStyles.email}>alifat@ymail.com</Text>
    </View>
  );
}

const welcomeStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#173D32", alignItems: "center", justifyContent: "center", padding: 24 },
  mark: { width: 86, height: 86, borderRadius: 28, backgroundColor: "#DFF2E6", alignItems: "center", justifyContent: "center", marginBottom: 22 },
  markText: { color: "#287B5B", fontSize: 42, fontWeight: "800" },
  title: { color: "#FFFFFF", fontSize: 34, fontWeight: "800", textAlign: "center" },
  subtitle: { color: "#BBD6C7", fontSize: 15, textAlign: "center", marginTop: 8 },
  divider: { width: 54, height: 2, backgroundColor: "#79B993", marginVertical: 28 },
  creator: { color: "#A7C4B6", fontSize: 12, textAlign: "center" },
  creatorName: { color: "#FFFFFF", fontSize: 20, fontWeight: "800", textAlign: "center", marginTop: 5 },
  email: { color: "#A7C4B6", fontSize: 11, textAlign: "center", marginTop: 8 },
});
