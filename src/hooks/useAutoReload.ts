"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface UseAutoReloadOptions {
  intervalMs?: number;
  enabled?: boolean;
}

/**
 * Reloads data every 5 seconds while the page is visible,
 * and immediately when the user returns to the tab/app.
 */
export function useAutoReload(
  loader: () => Promise<void>,
  options: UseAutoReloadOptions = {},
) {
  const { intervalMs = 5000, enabled = true } = options;
  const loaderRef = useRef(loader);
  const inFlightRef = useRef(false);
  const [isOffline, setIsOffline] = useState(false);

  loaderRef.current = loader;

  const triggerReload = useCallback(async () => {
    if (inFlightRef.current) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setIsOffline(true);
      return;
    }
    inFlightRef.current = true;
    try {
      await loaderRef.current();
      setIsOffline(false);
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const handleOnline = () => {
      setIsOffline(false);
      void triggerReload();
    };
    const handleOffline = () => setIsOffline(true);

    setIsOffline(typeof navigator !== "undefined" && !navigator.onLine);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void triggerReload();
      }
    };

    const handleFocus = () => {
      if (document.visibilityState === "visible") {
        void triggerReload();
      }
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void triggerReload();
      }
    }, intervalMs);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [enabled, intervalMs, triggerReload]);

  return { isOffline, triggerReload };
}
