import { LocalDataStore } from "./local";
import { SupabaseDataStore } from "./supabase";
import type { DataStore } from "./types";

let cachedStore: DataStore | null = null;

export function getStore(): DataStore {
  if (cachedStore) return cachedStore;

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "split-pay-files";

  if (supabaseUrl && supabaseKey) {
    cachedStore = new SupabaseDataStore(supabaseUrl, supabaseKey, bucket);
    return cachedStore;
  }

  const allowLocalFallback =
    process.env.USE_LOCAL_STORE === "true" ||
    process.env.NODE_ENV !== "production";

  if (allowLocalFallback) {
    cachedStore = new LocalDataStore();
    return cachedStore;
  }

  throw new Error(
    "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.",
  );
}

export function isLocalStoreMode(): boolean {
  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  return !(supabaseUrl && supabaseKey);
}
