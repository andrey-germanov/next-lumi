"use client";

import { useEffect } from "react";
import { APP_STORE_URL } from "@/lib/constants";

/**
 * iPadOS Safari sends a Mac User-Agent, so the redirect in next.config.ts
 * misses it. Only the browser can tell: no Mac has a touch screen.
 */
export default function IpadRedirect() {
  useEffect(() => {
    if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) {
      window.location.replace(APP_STORE_URL + window.location.search);
    }
  }, []);
  return null;
}
