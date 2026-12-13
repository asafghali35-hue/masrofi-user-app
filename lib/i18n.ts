import { useEffect, useState } from "react";
import {
  getAccountStorageItem,
  setAccountStorageItem,
} from "./account-storage";

export type AppLanguage = "ar" | "en" | "fr";
export const LANGUAGE_LABELS: Record<AppLanguage, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
};
type Dictionary = Record<string, string>;
const dictionaries: Record<AppLanguage, Dictionary> = {
  ar: {
    settings: "الإعدادات",
    language: "لغة البرنامج",
    applyLanguage: "تطبيق اللغة",
    languageApplied: "تم تطبيق اللغة",
    income: "قبض",
    expense: "دفع",
    transfer: "تحويل",
    account: "الحساب",
    fromAccount: "من الحساب",
    toAccount: "إلى الحساب",
    chooseAccount: "اختر الحساب",
    noAccounts: "لا توجد حسابات مضافة بعد",
    addAccountHint: "أضف حسابًا أو صندوقًا من الإعدادات أولًا",
    save: "حفظ العملية",
    reports: "الكشوفات والتقارير",
    home: "الرئيسية",
  },
  en: {
    settings: "Settings",
    language: "App language",
    applyLanguage: "Apply language",
    languageApplied: "Language applied",
    income: "Income",
    expense: "Expense",
    transfer: "Transfer",
    account: "Account",
    fromAccount: "From account",
    toAccount: "To account",
    chooseAccount: "Choose account",
    noAccounts: "No accounts have been added yet",
    addAccountHint: "Add an account or cashbox from Settings first",
    save: "Save transaction",
    reports: "Reports",
    home: "Home",
  },
  fr: {
    settings: "Paramètres",
    language: "Langue de l’application",
    applyLanguage: "Appliquer la langue",
    languageApplied: "Langue appliquée",
    income: "Recette",
    expense: "Dépense",
    transfer: "Transfert",
    account: "Compte",
    fromAccount: "Depuis le compte",
    toAccount: "Vers le compte",
    chooseAccount: "Choisir un compte",
    noAccounts: "Aucun compte n’a encore été ajouté",
    addAccountHint: "Ajoutez d’abord un compte depuis les paramètres",
    save: "Enregistrer l’opération",
    reports: "Rapports",
    home: "Accueil",
  },
};
const listeners = new Set<(language: AppLanguage) => void>();
let currentLanguage: AppLanguage = "ar";

export function t(key: string, language = currentLanguage) {
  return dictionaries[language][key] ?? dictionaries.ar[key] ?? key;
}
export function isRtl(language = currentLanguage) {
  return language === "ar";
}
export function getCurrentLanguage() {
  return currentLanguage;
}
export async function loadAppLanguage() {
  try {
    const saved = await getAccountStorageItem("masrofi-settings-v1");
    const parsed = saved ? JSON.parse(saved) : {};
    const next =
      parsed.language === "en" || parsed.language === "fr"
        ? parsed.language
        : "ar";
    currentLanguage = next;
    listeners.forEach((listener) => listener(next));
    return next;
  } catch {
    return currentLanguage;
  }
}
export async function setAppLanguage(language: AppLanguage) {
  currentLanguage = language;
  const saved = await getAccountStorageItem("masrofi-settings-v1");
  let settings: Record<string, unknown> = {};
  try {
    settings = saved ? JSON.parse(saved) : {};
  } catch {
    /* Keep defaults. */
  }
  await setAccountStorageItem(
    "masrofi-settings-v1",
    JSON.stringify({ ...settings, language }),
  );
  listeners.forEach((listener) => listener(language));
}
export function useAppLanguage() {
  const [language, setLanguage] = useState<AppLanguage>(currentLanguage);
  useEffect(() => {
    const listener = (next: AppLanguage) => setLanguage(next);
    listeners.add(listener);
    loadAppLanguage();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return {
    language,
    direction: isRtl(language) ? ("rtl" as const) : ("ltr" as const),
    t: (key: string) => t(key, language),
  };
}
