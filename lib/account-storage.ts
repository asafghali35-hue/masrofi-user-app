
import AsyncStorage from "@react-native-async-storage/async-storage";
export async function markOfflineDirty() {
  try { await AsyncStorage.setItem("masrofi_offline_dirty", "1"); } catch {}
}
export async function clearOfflineDirty() {
  try { await AsyncStorage.removeItem("masrofi_offline_dirty"); } catch {}
}
export async function isOfflineDirty(): Promise<boolean> {
  try { return (await AsyncStorage.getItem("masrofi_offline_dirty")) === "1"; } catch { return false; }
}

import * as Auth from "@/lib/_core/auth";
import { getApiBaseUrl } from "@/constants/oauth";

const CLOUD_URL = "https://masrofi-admin-new.onrender.com";

function getServerUrl(): string {
  const url = getApiBaseUrl();
  return url && url.startsWith("http") ? url : CLOUD_URL;
}

async function getIdentity(): Promise<string> {
  const user = await Auth.getUserInfo().catch(() => null);
  let identity =
    (user as any)?.username ??
    (user as any)?.id ??
    (user as any)?.openId ??
    (user as any)?.name;
  if (!identity || String(identity).trim() === "") {
    try {
      const raw = await AsyncStorage.getItem("masrofi_offline_creds");
      if (raw) {
        const parsed = JSON.parse(raw);
        identity = parsed?.user?.username || parsed?.username;
      }
    } catch {}
  }
  return identity && String(identity).trim() !== ""
    ? String(identity).trim().toLowerCase()
    : "default";
}

export async function getAccountStorageKey(baseKey: string): Promise<string | null> {
  const id = await getIdentity();
  return `${baseKey}:account:${encodeURIComponent(id)}`;
}

async function fetchWithRetry(url: string, options?: RequestInit, retries = 3): Promise<Response> {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, options);
      if (res.ok) return res;
    } catch {}
    await new Promise((r) => setTimeout(r, 2000));
  }
  return fetch(url, options);
}

export async function getAccountStorageItem(baseKey: string): Promise<string | null> {
  const scoped = await getScopedKey(baseKey);
  const direct = await AsyncStorage.getItem(scoped);
  if (direct !== null) return direct;
  try {
    const allKeys = await AsyncStorage.getAllKeys();
    const fallbackKeys = allKeys.filter((k) => k.startsWith(baseKey + ":") && k !== scoped);
    for (const fk of fallbackKeys) {
      const val = await AsyncStorage.getItem(fk);
      if (val && val.length > 10) return val;
    }
  } catch {}
  return AsyncStorage.getItem(baseKey);
}

export async function setAccountStorageItem(baseKey: string, value: string): Promise<void> {
  const id = await getIdentity();
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  await AsyncStorage.setItem(key, value);

  if (id !== "default") {
    try {
      const baseUrl = getServerUrl();
      await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: baseKey, value }),
      });
    } catch {}
  }
}

export async function removeAccountStorageItem(baseKey: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.removeItem(key);
}
