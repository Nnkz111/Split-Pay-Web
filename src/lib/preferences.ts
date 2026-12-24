import type { Locale } from "./types";

const LOCALE_KEY = "splitpay:locale";
const RECENT_GROUPS_KEY = "splitpay:recent_groups";

export interface RecentGroupItem {
  token: string;
  name: string;
  visitedAt: string;
}

export function getSavedLocale(): Locale {
  if (typeof window === "undefined") return "lo";
  try {
    const val = window.localStorage.getItem(LOCALE_KEY);
    return val === "en" ? "en" : "lo";
  } catch {
    return "lo";
  }
}

export function saveLocale(locale: Locale) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    // ignore storage errors
  }
}

export function getMyMemberId(groupId: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(`splitpay:me:${groupId}`);
  } catch {
    return null;
  }
}

export function saveMyMemberId(groupId: string, memberId: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`splitpay:me:${groupId}`, memberId);
  } catch {
    // ignore storage errors
  }
}

export function getRecentGroups(): RecentGroupItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_GROUPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function saveRecentGroup(token: string, name: string) {
  if (typeof window === "undefined") return;
  try {
    const list = getRecentGroups().filter((g) => g.token !== token);
    list.unshift({ token, name, visitedAt: new Date().toISOString() });
    window.localStorage.setItem(RECENT_GROUPS_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // ignore storage errors
  }
}

export function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}
