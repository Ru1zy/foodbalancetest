"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";

export type AdminClientPickerItem = {
  id: string;
  name: string;
  phone: string;
  chatId?: string | null;
  email?: string | null;
};

type Props<T extends AdminClientPickerItem> = {
  clients: T[];
  selectedClient: T | null;
  onSelect: (client: T | null) => void;
  placeholder?: string;
  emptyText?: string;
  accent?: "blue" | "emerald";
  showChannelBadge?: boolean;
  maxResults?: number;
};

function formatDisplayPhone(phone: string): string {
  if (
    phone.startsWith("google_") ||
    phone.startsWith("tg_") ||
    phone.startsWith("telegram-user:")
  ) {
    return "без тел.";
  }
  return phone;
}

const ACCENT_STYLES = {
  blue: {
    selectedCard: "border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-900",
    selectedAvatar: "bg-blue-500 text-white",
    input:
      "border-slate-200 dark:border-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900/40",
    optionHover: "hover:bg-blue-50 dark:hover:bg-slate-800",
    optionAvatar: "bg-gradient-to-br from-blue-400 to-indigo-500 text-white",
  },
  emerald: {
    selectedCard: "border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900",
    selectedAvatar: "bg-emerald-600 text-white",
    input:
      "border-emerald-200 dark:border-emerald-800 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 dark:focus:ring-emerald-900/40",
    optionHover: "hover:bg-emerald-50 dark:hover:bg-slate-800",
    optionAvatar: "bg-gradient-to-br from-emerald-500 to-teal-600 text-white",
  },
} as const;

export default function AdminClientPicker<T extends AdminClientPickerItem>({
  clients,
  selectedClient,
  onSelect,
  placeholder = "Введіть ПІБ, телефон, Email або ID...",
  emptyText = "Клієнтів не знайдено",
  accent = "blue",
  showChannelBadge = false,
  maxResults,
}: Props<T>) {
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const styles = ACCENT_STYLES[accent];

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const limit = maxResults ?? (q ? 15 : 10);
    if (!q) return clients.slice(0, limit);

    const qDigits = q.replace(/\D/g, "");
    const hasDigitQuery = qDigits.length >= 3;

    return clients
      .filter((c) => {
        const name = (c.name || "").toLowerCase();
        const phone = (c.phone || "").toLowerCase();
        const chatId = (c.chatId || "").toLowerCase();
        const email = (c.email || "").toLowerCase();
        const id = (c.id || "").toLowerCase();

        if (
          name.includes(q) ||
          phone.includes(q) ||
          chatId.includes(q) ||
          email.includes(q) ||
          id.includes(q)
        ) {
          return true;
        }

        if (hasDigitQuery) {
          const phoneDigits = (c.phone || "").replace(/\D/g, "");
          if (phoneDigits.includes(qDigits) || (c.chatId || "").includes(qDigits)) {
            return true;
          }
        }

        return false;
      })
      .slice(0, limit);
  }, [clients, search, maxResults]);

  const handleChangeSelected = () => {
    onSelect(null);
    setIsOpen(true);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };

  if (selectedClient) {
    const displayPhone = formatDisplayPhone(selectedClient.phone);
    return (
      <div
        className={`flex items-center justify-between gap-3 p-3 rounded-xl border shadow-2xs ${styles.selectedCard}`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-bold text-sm ${styles.selectedAvatar}`}
          >
            {(selectedClient.name || "?").charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0 text-xs">
            <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
              {selectedClient.name}
            </div>
            <div className="text-slate-500 dark:text-slate-400 truncate">
              Тел: {displayPhone}
              {selectedClient.chatId
                ? ` • ChatID: ${selectedClient.chatId}`
                : selectedClient.email
                ? ` • ${selectedClient.email}`
                : ""}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleChangeSelected}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Змінити</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative" ref={containerRef}>
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          className={`w-full rounded-xl border bg-white dark:bg-slate-900 pl-10 pr-9 py-2.5 text-xs text-slate-900 dark:text-slate-100 outline-none ${styles.input}`}
        />
        {search && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              setIsOpen(true);
              inputRef.current?.focus();
            }}
            aria-label="Очистити пошук"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1.5 shadow-lg">
          {filteredClients.length === 0 ? (
            <div className="p-3 text-center text-xs text-slate-400">{emptyText}</div>
          ) : (
            filteredClients.map((c) => {
              const displayPhone = formatDisplayPhone(c.phone);
              const secondaryMeta = c.chatId
                ? `ID: ${c.chatId}`
                : c.email
                ? c.email
                : "";

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelect(c);
                    setIsOpen(false);
                    setSearch("");
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-lg p-2 text-left transition cursor-pointer ${styles.optionHover}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-bold text-xs ${styles.optionAvatar}`}
                    >
                      {(c.name || "?").charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 text-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {c.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {displayPhone}
                        {secondaryMeta ? ` • ${secondaryMeta}` : ""}
                      </div>
                    </div>
                  </div>

                  {showChannelBadge && (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        c.chatId
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300"
                          : c.email
                          ? "bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300"
                          : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {c.chatId ? "TG" : c.email ? "Email" : "Без каналу"}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
