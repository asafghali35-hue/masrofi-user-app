import React, { useEffect, useState } from "react";
import { View, type ViewProps } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { cn } from "@/lib/utils";
import { getAccountStorageItem } from "@/lib/account-storage";

export interface ScreenContainerProps extends ViewProps {
  children: React.ReactNode;
  edges?: Edge[];
  className?: string;
  containerClassName?: string;
  safeAreaClassName?: string;
}

const BG_MAP: Record<string, string> = {
  light: "#F4F7F5",
  cream: "#F6F1E7",
  gray: "#EAECEF",
};

export function ScreenContainer({
  children,
  edges = ["top", "left", "right"],
  className,
  containerClassName,
  safeAreaClassName,
  style,
  ...props
}: ScreenContainerProps) {
  const [bgHex, setBgHex] = useState<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    const syncBg = () => {
      getAccountStorageItem("masrofi-settings-v1")
        .then((raw) => {
          if (!active || !raw) return;
          const parsed = JSON.parse(raw);
          const id = parsed?.background;
          if (id && BG_MAP[id]) setBgHex(BG_MAP[id]);
        })
        .catch(() => {});
    };
    syncBg();
    const timer = setInterval(syncBg, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <View
      className={cn("flex-1", "bg-background", containerClassName)}
      style={bgHex ? { backgroundColor: bgHex } : undefined}
      {...props}
    >
      <SafeAreaView
        edges={edges}
        className={cn("flex-1", safeAreaClassName)}
        style={style}
      >
        <View className={cn("flex-1", className)}>{children}</View>
      </SafeAreaView>
    </View>
  );
}
