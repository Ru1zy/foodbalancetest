"use client";

import { PropsWithChildren, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { authenticateTelegramMiniApp } from "@/lib/tma-client-auth";

export default function TelegramProvider({ children }: PropsWithChildren) {
  const router = useRouter();
  const requestedRef = useRef(false);

  useEffect(() => {
    if (requestedRef.current) {
      return;
    }

    requestedRef.current = true;

    void authenticateTelegramMiniApp().then((result) => {
      if (result.ok && result.needsRefresh) {
        router.refresh();
      }
    });
  }, [router]);

  return children;
}
