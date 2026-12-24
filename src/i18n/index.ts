import type { Locale } from "@/lib/types";
import { en, type Messages } from "./en";
import { lo } from "./lo";

export const dictionaries: Record<Locale, Messages> = {
  lo,
  en,
};

export function getMessages(locale: Locale): Messages {
  return dictionaries[locale] ?? lo;
}

export type { Messages };
