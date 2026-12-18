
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
        identity =
          parsed?.user?.username ??
          parsed?.user?.id ??
          parsed?.user?.openId ??
          parsed?.username;
      }
    } catch {}
  }
  if (!identity || String(identity).trim() === "") {
    try {
      const keys = await AsyncStorage.getAllKeys();
      const dataKey = keys.find((k) => k.startsWith("masrofi-data-v1:") && !k.endsWith(":default"));
      if (dataKey) identity = dataKey.split(":")[1];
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
  let id = await getIdentity();
  if (id === "default") {
    const lastId = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
    if (lastId && lastId !== "default") id = lastId;
  } else {
    AsyncStorage.setItem("masrofi_last_active_user", id).catch(() => {});
  }
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  let localVal = await AsyncStorage.getItem(key);
  if (!localVal) {
    const legacyVal = await AsyncStorage.getItem(baseKey);
    if (legacyVal) {
      localVal = legacyVal;
      await AsyncStorage.setItem(key, legacyVal);
    }
  }

  if (id !== "default") {
    try {
      const baseUrl = getServerUrl();
      const res = await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`);
      if (res.ok) {
        const json = await res.json();
        const remoteVal = json?.data?.[baseKey];
        if (typeof remoteVal === "string" && remoteVal.length >= 2) {
          await AsyncStorage.setItem(key, remoteVal);
          return remoteVal;
        }
      }
    } catch {}
  }

  return localVal;
}

export async function setAccountStorageItem(baseKey: string, value: string, forceReset = false): Promise<void> {
  let id = await getIdentity();
  if (id === "default") {
    const lastId = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
    if (lastId && lastId !== "default") id = lastId;
  } else {
    AsyncStorage.setItem("masrofi_last_active_user", id).catch(() => {});
  }
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  await AsyncStorage.setItem(key, value);
  await AsyncStorage.setItem(baseKey, value);

  if (id !== "default") {
    try {
      const baseUrl = getServerUrl();
      await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: baseKey, value, forceReset }),
      });
    } catch {}
  }
}

export async function removeAccountStorageItem(baseKey: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.removeItem(key);
}
