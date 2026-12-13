import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { apiCall } from "./_core/api";
import { getAccountStorageItem, removeAccountStorageItem, setAccountStorageItem } from "@/lib/account-storage";

export const SYNC_WORKSPACE_KEY = "masrofi-sync-workspace-v1";
const DEVICE_ID_KEY = "masrofi-sync-device-id-v1";

export type SyncWorkspace = { spaceId: string; inviteCode: string; name: string; version: number };
export type SyncPayload = { accounts: unknown[]; transactions: unknown[] };

function randomDeviceId() {
  const bytes = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
  return `m-${Platform.OS}-${bytes}`;
}

export async function getDeviceId() {
  if (Platform.OS === "web") {
    const existing = await AsyncStorage.getItem(DEVICE_ID_KEY);
    if (existing) return existing;
    const next = randomDeviceId();
    await AsyncStorage.setItem(DEVICE_ID_KEY, next);
    return next;
  }
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (existing) return existing;
  const next = randomDeviceId();
  await SecureStore.setItemAsync(DEVICE_ID_KEY, next);
  return next;
}

async function syncOptions(options: RequestInit = {}) {
  const deviceId = await getDeviceId();
  return { ...options, headers: { ...(options.headers as Record<string, string> | undefined), "x-masrofi-device-id": deviceId } };
}

export async function getSyncWorkspace() {
  const raw = await getAccountStorageItem(SYNC_WORKSPACE_KEY);
  if (!raw) return null;
  try { return JSON.parse(raw) as SyncWorkspace; } catch { return null; }
}

export async function saveSyncWorkspace(workspace: SyncWorkspace) {
  await setAccountStorageItem(SYNC_WORKSPACE_KEY, JSON.stringify(workspace));
}

export async function clearSyncWorkspace() {
  await removeAccountStorageItem(SYNC_WORKSPACE_KEY);
}

export async function createSyncWorkspace(payload: SyncPayload, name = "حسابات الأسرة") {
  const result = await apiCall<SyncWorkspace & { payload: SyncPayload }>("/api/sync/create", await syncOptions({ method: "POST", body: JSON.stringify({ name, payload }) }));
  await saveSyncWorkspace({ spaceId: result.spaceId, inviteCode: result.inviteCode, name: result.name, version: result.version });
  return result;
}

export async function joinSyncWorkspace(inviteCode: string) {
  const result = await apiCall<SyncWorkspace & { payload: SyncPayload }>("/api/sync/join", await syncOptions({ method: "POST", body: JSON.stringify({ inviteCode }) }));
  await saveSyncWorkspace({ spaceId: result.spaceId, inviteCode: result.inviteCode, name: result.name, version: result.version });
  return result;
}

export async function pullSyncWorkspace(workspace: SyncWorkspace) {
  const result = await apiCall<{ spaceId: string; version: number; payload: SyncPayload }>(`/api/sync/${workspace.spaceId}`, await syncOptions());
  const next = { ...workspace, version: result.version };
  await saveSyncWorkspace(next);
  return { workspace: next, payload: result.payload };
}

export async function pushSyncWorkspace(workspace: SyncWorkspace, payload: SyncPayload) {
  const result = await apiCall<{ spaceId: string; version: number; payload: SyncPayload }>(`/api/sync/${workspace.spaceId}`, await syncOptions({ method: "PUT", body: JSON.stringify({ version: workspace.version, payload }) }));
  const next = { ...workspace, version: result.version };
  await saveSyncWorkspace(next);
  return { workspace: next, payload: result.payload };
}
