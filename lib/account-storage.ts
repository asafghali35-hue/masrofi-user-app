import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Auth from "@/lib/_core/auth";
import { getApiBaseUrl } from "@/constants/oauth";

async function getIdentity(): Promise<string> {
  const user = await Auth.getUserInfo();
  const identity = user?.username ?? (user as any)?.id ?? (user as any)?.openId;
  return identity && String(identity).trim() !== "" ? String(identity).trim() : "default";
}

export async function getAccountStorageKey(baseKey: string): Promise<string | null> {
  const id = await getIdentity();
  return `${baseKey}:account:${encodeURIComponent(id)}`;
}

export async function getAccountStorageItem(baseKey: string): Promise<string | null> {
  const id = await getIdentity();
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  const localVal = await AsyncStorage.getItem(key);

  if (id !== "default") {
    try {
      const baseUrl = getApiBaseUrl();
      if (baseUrl) {
        const res = await fetch(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`);
        if (res.ok) {
          const json = await res.json();
          const remoteVal = json?.data?.[baseKey];
          if (typeof remoteVal === "string" && remoteVal.length > 0) {
            await AsyncStorage.setItem(key, remoteVal);
            return remoteVal;
          }
        }
      }
    } catch {}
  }

  return localVal;
}

export async function setAccountStorageItem(baseKey: string, value: string): Promise<void> {
  const id = await getIdentity();
  const key = `${baseKey}:account:${encodeURIComponent(id)}`;
  await AsyncStorage.setItem(key, value);

  if (id !== "default") {
    try {
      const baseUrl = getApiBaseUrl();
      if (baseUrl) {
        await fetch(`${baseUrl}/api/user-data/${encodeURIComponent(id)}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ key: baseKey, value }),
        });
      }
    } catch {}
  }
}

export async function removeAccountStorageItem(baseKey: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.removeItem(key);
}
