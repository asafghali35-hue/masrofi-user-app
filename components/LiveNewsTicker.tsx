import React from "react";
import { Animated, Easing, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export function LiveNewsTicker({ serverBase }: { serverBase: string }) {
  const [text, setText] = React.useState("");
  const [visible, setVisible] = React.useState(true);
  const [contentWidth, setContentWidth] = React.useState(0);
  const translateX = React.useRef(new Animated.Value(0)).current;

  React.useEffect(() => {
    let alive = true;
    AsyncStorage.getItem("masrofi_cached_news_ticker")
      .then((cached) => {
        if (alive && cached) setText(cached);
      })
      .catch(() => {});

    fetch(`${serverBase}/api/news-ticker`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive || !d || !d.ok) return;
        setVisible(d.active !== false);
        if (d.text) {
          const clean = String(d.text).trim();
          setText(clean);
          AsyncStorage.setItem("masrofi_cached_news_ticker", clean).catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [serverBase]);

  React.useEffect(() => {
    if (!visible || !text || contentWidth <= 0) return;
    translateX.setValue(-contentWidth);
    const duration = Math.max(12000, contentWidth * 28);
    const anim = Animated.loop(
      Animated.timing(translateX, {
        toValue: 380,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [visible, text, contentWidth, translateX]);

  if (!visible || !text) return null;

  return (
    <View
      style={{
        backgroundColor: "#10281E",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: "#D4AF37",
        paddingVertical: 8,
        paddingHorizontal: 10,
        marginBottom: 10,
        flexDirection: "row-reverse",
        alignItems: "center",
        overflow: "hidden",
      }}
    >
      <View
        style={{
          backgroundColor: "#D4AF37",
          borderRadius: 8,
          paddingHorizontal: 8,
          paddingVertical: 3,
          marginLeft: 8,
          zIndex: 2,
        }}
      >
        <Text style={{ color: "#10281E", fontSize: 11, fontWeight: "800" }}>أسعار اليوم</Text>
      </View>
      <View style={{ flex: 1, overflow: "hidden" }}>
        <Animated.View
          onLayout={(e) => setContentWidth(e.nativeEvent.layout.width)}
          style={{
            flexDirection: "row",
            transform: [{ translateX }],
          }}
        >
          <Text numberOfLines={1} style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>
            {text}   •   {text}
          </Text>
        </Animated.View>
      </View>
    </View>
  );
}
