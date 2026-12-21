import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system";
import { createAudioPlayer } from "expo-audio";

const WELCOME_TEXT_KEY = "masrofi_welcome_text";
const WELCOME_AUDIO_FILE = `${FileSystem.documentDirectory ?? ""}masrofi_welcome.mp3`;
const WELCOME_CACHED_FOR_KEY = "masrofi_welcome_cached_text";

let activePlayer: ReturnType<typeof createAudioPlayer> | null = null;

export async function resolveWelcomeMessage(): Promise<string> {
  const custom = (await AsyncStorage.getItem(WELCOME_TEXT_KEY).catch(() => null))?.trim() || "";
  if (custom) return custom;

  const lastUser = await AsyncStorage.getItem("masrofi_last_active_user").catch(() => null);
  const scopedKey = lastUser && lastUser !== "default" ? `masrofi:${lastUser}:masrofi-profile-v1` : "masrofi-profile-v1";
  const rawProfile =
    (await AsyncStorage.getItem(scopedKey).catch(() => null)) ||
    (await AsyncStorage.getItem("masrofi-profile-v1").catch(() => null));

  let actualName = "";
  if (rawProfile) {
    try {
      const parsed = JSON.parse(rawProfile);
      actualName = String(parsed?.fullName || parsed?.name || parsed?.ownerName || "").trim();
    } catch {}
  }
  if (!actualName && lastUser && lastUser !== "default") {
    actualName = lastUser;
  }
  return actualName ? `أهلاً وسهلاً بك يا ${actualName}` : "أهلاً وسهلاً بك أيها المستخدم";
}

async function ensureWelcomeAudioFile(text: string): Promise<string | null> {
  try {
    if (!FileSystem.documentDirectory) return null;
    const cachedText = await AsyncStorage.getItem(WELCOME_CACHED_FOR_KEY).catch(() => null);
    const info = await FileSystem.getInfoAsync(WELCOME_AUDIO_FILE).catch(() => ({ exists: false }));
    if (info.exists && cachedText === text) {
      return WELCOME_AUDIO_FILE;
    }
    const ttsUrl = `https://google.com{encodeURIComponent(text)}`;
    const dl = await FileSystem.downloadAsync(ttsUrl, WELCOME_AUDIO_FILE);
    if (dl && dl.status === 200) {
      await AsyncStorage.setItem(WELCOME_CACHED_FOR_KEY, text).catch(() => {});
      return dl.uri;
    }
    return info.exists ? WELCOME_AUDIO_FILE : null;
  } catch {
    return null;
  }
}

export async function playWelcomeVoice(overrideText?: string): Promise<void> {
  try {
    const text = (overrideText !== undefined ? overrideText.trim() : "") || (await resolveWelcomeMessage());
    const localUri = await ensureWelcomeAudioFile(text);
    const sourceUri = localUri || `https://google.com{encodeURIComponent(text)}`;
    if (activePlayer) {
      try { activePlayer.remove(); } catch {}
      activePlayer = null;
    }
    const player = createAudioPlayer({ uri: sourceUri });
    activePlayer = player;
    player.play();
  } catch {}
}
