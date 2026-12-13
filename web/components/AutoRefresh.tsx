"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-reads the server data while the tab is visible, so the floor and traces move on their own. */
export function AutoRefresh({ every = 4000 }: { every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, every);
    return () => clearInterval(id);
  }, [router, every]);
  return null;
}
