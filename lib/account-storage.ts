import AsyncStorage from "@react-native-async-storage/async-storage";
import { getUserInfo } from "@/lib/_core/auth";

/**
 * All accounting data is scoped to the authenticated account. The legacy
 * unscoped keys are intentionally never migrated: they may contain old demo
 * data or another account's records.
 */
export async function getAccountStorageKey(baseKey: string): Promise<string | null> {
  const user = await getUserInfo();
  const identity = user?.id ?? (user as any)?.openId ?? (user as any)?.username;
  return identity === undefined || identity === null || String(identity).trim() === ""
    ? null
    : `${baseKey}:account:${encodeURIComponent(String(identity))}`;
}

export async function getAccountStorageItem(baseKey: string): Promise<string | null> {
  const key = await getAccountStorageKey(baseKey);
  return key ? AsyncStorage.getItem(key) : null;
}

export async function setAccountStorageItem(baseKey: string, value: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.setItem(key, value);
}

export async function removeAccountStorageItem(baseKey: string): Promise<void> {
  const key = await getAccountStorageKey(baseKey);
  if (key) await AsyncStorage.removeItem(key);
}
