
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
  let rawId = await getIdentity();
  if (!rawId || rawId === "default") {
    const lastId = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
    if (lastId && lastId !== "default") rawId = lastId;
  }
  const id = String(rawId || "default").trim().toLowerCase();
  if (id !== "default") {
    AsyncStorage.setItem("masrofi_last_active_user", id).catch(() => {});
  }

  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  let localVal = await AsyncStorage.getItem(key);

  if (!localVal || localVal === "[]" || localVal === "{}") {
    try {
      const allKeys = await AsyncStorage.getAllKeys();
      const candidates = allKeys.filter(
        (k) => k === baseKey || k.toLowerCase() === key.toLowerCase() || k.startsWith(`${baseKey}:account:`)
      );
      for (const ck of candidates) {
        const v = await AsyncStorage.getItem(ck);
        if (v && v.length > (localVal?.length || 2)) {
          localVal = v;
        }
      }
      if (localVal) await AsyncStorage.setItem(key, localVal);
    } catch {}
  }

  if (id !== "default") {
    const baseUrl = getServerUrl();
    const keyDirty = (await AsyncStorage.getItem(`masrofi_dirty_${baseKey}`).catch(() => null)) === "1";
    const anyDirty = await isOfflineDirty();
    if ((keyDirty || anyDirty) && localVal !== null) {
      try {
        const pushRes = await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: baseKey, value: localVal, forceReset: false }),
        });
        if (pushRes && pushRes.ok) {
          await AsyncStorage.removeItem(`masrofi_dirty_${baseKey}`).catch(() => {});
          await clearOfflineDirty();
        }
      } catch {}
      return localVal;
    }
    try {
      const res = await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`);
      if (res.ok) {
        const json = await res.json();
        const remoteVal = json?.data?.[baseKey];
        if (typeof remoteVal === "string" && remoteVal.length >= 2) {
          await AsyncStorage.setItem(key, remoteVal);
          await AsyncStorage.setItem(baseKey, remoteVal);
          return remoteVal;
        }
      }
    } catch {}
  }

  return localVal;
}

export async function setAccountStorageItem(baseKey: string, value: string, forceReset = false): Promise<void> {
  let rawId = await getIdentity();
  if (!rawId || rawId === "default") {
    const lastId = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
    if (lastId && lastId !== "default") rawId = lastId;
  }
  const id = String(rawId || "default").trim().toLowerCase();
  if (id !== "default") {
    AsyncStorage.setItem("masrofi_last_active_user", id).catch(() => {});
  }
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  await AsyncStorage.setItem(key, value);
  await AsyncStorage.setItem(baseKey, value);

  await markOfflineDirty();
  await AsyncStorage.setItem(`masrofi_dirty_${baseKey}`, "1").catch(() => {});
  if (id !== "default") {
    try {
      const baseUrl = getServerUrl();
      const res = await fetchWithRetry(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: baseKey, value, forceReset }),
      });
      if (res && res.ok) {
        await AsyncStorage.removeItem(`masrofi_dirty_${baseKey}`).catch(() => {});
        await clearOfflineDirty();
      }
    } catch {}
  }
}

export async function removeAccountStorageItem(baseKey: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.removeItem(key);
}
