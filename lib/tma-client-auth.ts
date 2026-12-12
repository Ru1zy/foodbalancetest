import { useOrderStore } from "@/lib/orderStore";
import { useAuthModal } from "@/lib/authModalStore";
import { sanitizeTelegramPhone } from "@/lib/telegram-phone";

type TmaAuthResponse = {
  ok: boolean;
  needsRefresh?: boolean;
  user?: {
    address?: string;
    chatId?: string;
    cutlery?: number;
    name?: string;
    notes?: string;
    phone?: string;
    userId?: string;
    username?: string;
  };
};

export type TmaClientAuthResult = {
  ok: boolean;
  inMiniApp: boolean;
  needsRefresh: boolean;
};

let inflightTmaAuth: Promise<TmaClientAuthResult> | null = null;

function readInitDataFromLocationHash(): string {
  if (typeof window === "undefined" || !window.location.hash) {
    return "";
  }
  try {
    const rawHash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(rawHash);
    return hashParams.get("tgWebAppData")?.trim() || "";
  } catch {
    return "";
  }
}

/**
 * Attempts silent Telegram Mini App authentication using Telegram WebApp `initData`.
 * Deduplicates concurrent calls (mount auto-login + manual button click).
 */
export async function authenticateTelegramMiniApp(): Promise<TmaClientAuthResult> {
  if (typeof window === "undefined") {
    return { ok: false, inMiniApp: false, needsRefresh: false };
  }

  if (inflightTmaAuth) {
    return inflightTmaAuth;
  }

  inflightTmaAuth = (async (): Promise<TmaClientAuthResult> => {
    try {
      const { default: WebApp } = await import("@twa-dev/sdk");
      try {
        WebApp.ready();
        WebApp.expand();
      } catch {
        // Ignore expand/ready failures outside full Telegram WebView
      }

      const initData = (WebApp.initData || "").trim() || readInitDataFromLocationHash();
      if (!initData) {
        return { ok: false, inMiniApp: false, needsRefresh: false };
      }

      const response = await fetch("/api/auth/tma", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ initData }),
      });

      if (!response.ok) {
        return { ok: false, inMiniApp: true, needsRefresh: false };
      }

      const result = (await response.json()) as TmaAuthResponse;
      if (!result?.ok || !result.user) {
        return { ok: false, inMiniApp: true, needsRefresh: false };
      }

      useOrderStore.getState().setCustomerProfile({
        address: result.user.address ?? "",
        chatId: result.user.chatId ?? "",
        cutlery: result.user.cutlery ?? 0,
        isAuthenticated: true,
        name: result.user.name ?? "",
        notes: result.user.notes ?? "",
        phone: sanitizeTelegramPhone(result.user.phone),
        userId: result.user.userId ?? "",
        username: result.user.username ?? "",
      });
      useAuthModal.getState().closeAuthModal();

      return {
        ok: true,
        inMiniApp: true,
        needsRefresh: Boolean(result.needsRefresh),
      };
    } catch (error) {
      console.error("Telegram Mini App auth request failed", error);
      return { ok: false, inMiniApp: false, needsRefresh: false };
    } finally {
      inflightTmaAuth = null;
    }
  })();

  return inflightTmaAuth;
}
