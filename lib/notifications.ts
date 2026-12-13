import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { getAccountStorageItem } from "./account-storage";
type SyncTransaction = {
  type: "income" | "expense" | "transfer";
  title: string;
  amount: number;
  currency?: string;
};

let configured = false;
let permissionGranted = false;

async function prepareNotifications() {
  if (Platform.OS === "web") return false;
  if (!configured) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    if (Platform.OS === "android")
      await Notifications.setNotificationChannelAsync("sync-transactions", {
        name: "عمليات المزامنة",
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: "default",
      });
    configured = true;
  }
  if (!permissionGranted) {
    const current = await Notifications.getPermissionsAsync();
    const result = current.granted
      ? current
      : await Notifications.requestPermissionsAsync();
    permissionGranted = result.granted;
  }
  return permissionGranted;
}

export async function notifyRemoteTransaction(
  transaction: SyncTransaction,
  accountName: string,
  targetAccountName?: string,
) {
  if (!(await prepareNotifications())) return;
  let tone: "default" | "soft" | "bright" = "default";
  try {
    const saved = await getAccountStorageItem("masrofi-settings-v1");
    const selected = saved ? JSON.parse(saved).notificationSound : "default";
    if (selected === "soft" || selected === "bright") tone = selected;
  } catch {
    /* Use the default system tone. */
  }
  const channelId = `sync-transactions-${tone}`;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(channelId, {
      name: `عمليات المزامنة · ${tone}`,
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: tone === "default" ? "default" : `${tone}-notification.wav`,
    });
  }
  const type =
    transaction.type === "income"
      ? "مقبوضات"
      : transaction.type === "expense"
        ? "مدفوعات"
        : "تحويل";
  const destination = targetAccountName ? ` إلى ${targetAccountName}` : "";
  await Notifications.scheduleNotificationAsync({
    content: {
      title: `عملية جديدة من الهاتف الآخر · ${type}`,
      body: `${transaction.title || type}: ${transaction.amount} ${transaction.currency || "USD"} · ${accountName}${destination}`,
      sound: tone === "default" ? "default" : `${tone}-notification.wav`,
      ...(Platform.OS === "android" ? { channelId } : {}),
    },
    trigger: null,
  });
}
