import React from "react";
import { Animated, Easing, ScrollView, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";

export function LiveNewsTicker({ serverBase }: { serverBase: string }) {
  const [text, setText] = React.useState("");
  const [visible, setVisible] = React.useState(true);
  const [singleWidth, setSingleWidth] = React.useState(0);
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
    if (!visible || !text || singleWidth <= 0) return;
    translateX.setValue(-singleWidth);
    const duration = Math.max(14000, singleWidth * 32);
    const anim = Animated.loop(
      Animated.timing(translateX, {
        toValue: 0,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [visible, text, singleWidth, translateX]);

  if (!visible || !text) return null;

  const chunk = `${text}    •    `;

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
      <ScrollView horizontal scrollEnabled={false} showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
        <Animated.View style={{ flexDirection: "row", transform: [{ translateX }] }}>
          <Text
            onLayout={(e) => {
              const w = e.nativeEvent.layout.width;
              if (w > 0 && Math.abs(w - singleWidth) > 2) setSingleWidth(w);
            }}
            style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}
          >
            {chunk}
          </Text>
          <Text style={{ color: "#FFFFFF", fontSize: 13, fontWeight: "700" }}>
            {chunk}
          </Text>
        </Animated.View>
      </ScrollView>
    </View>
  );
}
