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
  const { bg } = useLiveTheme();
  return (
    <View
      className={cn("flex-1", containerClassName)}
      style={{ flex: 1, backgroundColor: bg }}
      {...props}
    >
      <SafeAreaView
        edges={edges}
        className={cn("flex-1", safeAreaClassName)}
        style={[{ flex: 1, backgroundColor: bg }, style]}
      >
        <View className={cn("flex-1", className)} style={{ flex: 1, backgroundColor: bg }}>
          {children}
        </View>
      </SafeAreaView>
    </View>
  );
}
