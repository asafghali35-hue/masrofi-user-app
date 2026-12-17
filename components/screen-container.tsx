import React from "react";
import { View, type ViewProps } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { cn } from "@/lib/utils";
import { useLiveTheme } from "@/lib/live-theme";

export interface ScreenContainerProps extends ViewProps {
  children: React.ReactNode;
  edges?: Edge[];
  className?: string;
  containerClassName?: string;
  safeAreaClassName?: string;
}

export function ScreenContainer({
  children,
  edges = ["top", "left", "right"],
  className,
  containerClassName,
  safeAreaClassName,
  style,
  ...props
}: ScreenContainerProps) {
  const { pattern } = useLiveTheme();
  return (
    <View
      className={cn("flex-1", containerClassName)}
      style={{ flex: 1, backgroundColor: pattern.bg, overflow: "hidden" }}
      {...props}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: -90,
          right: -70,
          width: 280,
          height: 280,
          borderRadius: 140,
          backgroundColor: pattern.shape1,
          opacity: 0.75,
        }}
      />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          bottom: 40,
          left: -90,
          width: 320,
          height: 320,
          borderRadius: 160,
          backgroundColor: pattern.shape2,
          opacity: 0.65,
        }}
      />
      <SafeAreaView
        edges={edges}
        className={cn("flex-1", safeAreaClassName)}
        style={[{ flex: 1, backgroundColor: "transparent" }, style]}
      >
        <View className={cn("flex-1", className)} style={{ flex: 1, backgroundColor: "transparent" }}>
          {children}
        </View>
      </SafeAreaView>
    </View>
  );
}
