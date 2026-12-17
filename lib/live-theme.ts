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

export interface BgPattern {
  bg: string;
  shape1: string;
  shape2: string;
}

export const BG_PATTERNS: Record<string, BgPattern> = {
  marble: { bg: "#F4F6F5", shape1: "#E4ECE8", shape2: "#DCE6E1" },
  sand: { bg: "#F6EEDB", shape1: "#EADBC0", shape2: "#E2CFAF" },
  waves: { bg: "#E4F1FB", shape1: "#CBE3F7", shape2: "#B8D8F3" },
  mintleaf: { bg: "#E2F4EB", shape1: "#C7E8D8", shape2: "#B3DEC9" },
  lavender: { bg: "#EFE9F9", shape1: "#DFD3F3", shape2: "#D1C1EC" },
  sunset: { bg: "#FCECE3", shape1: "#F7D6C4", shape2: "#F2C5AD" },
  rosepetal: { bg: "#FBE8EF", shape1: "#F5D0DE", shape2: "#EEBDD0" },
  royalnight: { bg: "#DCE4F0", shape1: "#C6D3E6", shape2: "#B4C4DC" },
};

let currentAccent = "#287B5B";
let currentBgId = "marble";
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((fn) => { try { fn(); } catch {} });
}

export async function saveThemeAndBgNow(accentId: string, bgId: string) {
  if (ACCENT_COLORS[accentId]) currentAccent = ACCENT_COLORS[accentId];
  if (BG_PATTERNS[bgId]) currentBgId = bgId;
  notify();
  try {
    const raw = await getAccountStorageItem("masrofi-settings-v1");
    const prev = raw ? JSON.parse(raw) : {};
    await setAccountStorageItem(
      "masrofi-settings-v1",
      JSON.stringify({ ...prev, themeColor: accentId, color: accentId, background: bgId })
    );
  } catch {}
}

export function useLiveTheme() {
  const [state, setState] = useState({
    accent: currentAccent,
    bgId: currentBgId,
    pattern: BG_PATTERNS[currentBgId] || BG_PATTERNS.marble,
  });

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
          if (bKey && BG_PATTERNS[bKey]) currentBgId = bKey;
        }
      } catch {}
      if (mounted) {
        setState({
          accent: currentAccent,
          bgId: currentBgId,
          pattern: BG_PATTERNS[currentBgId] || BG_PATTERNS.marble,
        });
      }
    };
    sync();
    const onChange = () => {
      if (mounted) {
        setState({
          accent: currentAccent,
          bgId: currentBgId,
          pattern: BG_PATTERNS[currentBgId] || BG_PATTERNS.marble,
        });
      }
    };
    listeners.add(onChange);
    const interval = setInterval(sync, 1000);
    return () => {
      mounted = false;
      listeners.delete(onChange);
      clearInterval(interval);
    };
  }, []);

  return state;
}
