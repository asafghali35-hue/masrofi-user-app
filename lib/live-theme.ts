import { useEffect, useState } from "react";
import { getAccountStorageItem, setAccountStorageItem } from "./account-storage";

export const ACCENT_COLORS: Record<string, string> = {
  green: "#287B5B",
  blue: "#2563EB",
  purple: "#7C3AED",
  orange: "#D97706",
  crimson: "#DC2626",
  teal: "#0D9488",
  navy: "#1E3A8A",
  magenta: "#DB2777",
  olive: "#65A30D",
  charcoal: "#334155",
};

export const BG_COLORS: Record<string, string> = {
  light: "#F5F7F4",
  cream: "#F5ECD7",
  gray: "#E2E6EC",
  sky: "#E3F0FA",
  mint: "#E1F3EA",
  lavender: "#EDE7F6",
  rose: "#FBE8EE",
  peach: "#FCECE1",
  sand: "#EFE6D5",
  slate: "#CFD8E3",
};

let currentAccent = "#287B5B";
let currentBg = "#F5F7F4";
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => {
    try { fn(); } catch {}
  });
}

export async function setLiveAccent(id: string) {
  if (ACCENT_COLORS[id]) currentAccent = ACCENT_COLORS[id];
  notify();
  try {
    const raw = await getAccountStorageItem("masrofi-settings-v1");
    const prev = raw ? JSON.parse(raw) : {};
    await setAccountStorageItem("masrofi-settings-v1", JSON.stringify({ ...prev, themeColor: id, color: id }));
  } catch {}
}

export async function setLiveBg(id: string) {
  if (BG_COLORS[id]) currentBg = BG_COLORS[id];
  notify();
  try {
    const raw = await getAccountStorageItem("masrofi-settings-v1");
    const prev = raw ? JSON.parse(raw) : {};
    await setAccountStorageItem("masrofi-settings-v1", JSON.stringify({ ...prev, background: id }));
  } catch {}
}

export function useLiveTheme() {
  const [theme, setTheme] = useState({ accent: currentAccent, bg: currentBg });

  useEffect(() => {
    let mounted = true;
    const sync = async () => {
      try {
        const raw = await getAccountStorageItem("masrofi-settings-v1");
        if (raw) {
          const p = JSON.parse(raw);
          const aKey = p?.themeColor || p?.color;
          const bKey = p?.background;
          if (aKey && ACCENT_COLORS[aKey]) currentAccent = ACCENT_COLORS[aKey];
          if (bKey && BG_COLORS[bKey]) currentBg = BG_COLORS[bKey];
        }
      } catch {}
      if (mounted) setTheme({ accent: currentAccent, bg: currentBg });
    };
    sync();
    const onChange = () => {
      if (mounted) setTheme({ accent: currentAccent, bg: currentBg });
    };
    listeners.add(onChange);
    const interval = setInterval(sync, 1200);
    return () => {
      mounted = false;
      listeners.delete(onChange);
      clearInterval(interval);
    };
  }, []);

  return theme;
}
