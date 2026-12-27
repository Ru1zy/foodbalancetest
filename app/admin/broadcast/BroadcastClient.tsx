"use client";

import { useState, useRef, useMemo, useEffect } from "react";
import { 
  broadcastMessage, 
  sendDirectTelegramMessage,
  getRecentBroadcasts,
  recallBroadcast,
  editBroadcastMessage
} from "@/app/actions/admin";
import { sanitizeTelegramPreviewHtml } from "@/lib/security-utils";
import type { BroadcastBotChannel } from "@/lib/legacy-bot-bridge";
import AdminClientPicker from "@/components/admin/AdminClientPicker";
import { 
  Send, 
  Bold, 
  Italic, 
  Underline,
  Strikethrough,
  Code, 
  Quote,
  EyeOff,
  Link as LinkIcon, 
  Users, 
  User, 
  Search, 
  AlertTriangle, 
  CheckCircle2, 
  Eye, 
  Sparkles, 
  X,
  MessageSquare,
  Smile,
  ChevronDown,
  HelpCircle,
  BookOpen,
  Check,
  Trash2,
  RotateCcw,
  Edit3,
  Clock,
  ShieldAlert,
  History,
  RefreshCw,
  Truck,
} from "lucide-react";

export type BroadcastUser = {
  id: string;
  name: string;
  phone: string;
  chatId: string | null;
  address: string | null;
  _count: {
    orders: number;
  };
};

export type BroadcastHistoryItem = {
  id: string;
  content: string;
  mode: string;
  targetName: string | null;
  sentCount: number;
  recalledCount: number;
  status: string;
  createdAt: string;
  canRecall: boolean;
};

interface Props {
  clients: BroadcastUser[];
  initialBroadcasts?: BroadcastHistoryItem[];
  initialTemplateId?: string;
  initialChatId?: string;
  weekRangeLabel?: string;
  hasLegacyBot?: boolean;
}

const QUICK_EMOJIS = ["🚚", "🥗", "⏰", "🔥", "⭐", "🎁", "💬", "⚡"];

const EMOJI_CATEGORIES = [
  {
    id: "food",
    name: "Їжа",
    icon: "🥗",
    emojis: [
      "🥗", "🍲", "🍱", "🥩", "🍗", "🍳", "🥑", "🥦", "🥕", "🍅", 
      "🥒", "🍎", "🍌", "🍓", "🥣", "🥪", "🥘", "🥤", "☕", "🍽️",
      "🧀", "🍤", "🍣", "🌮", "🌯", "🍇", "🍊", "🍋", "🍯", "😋"
    ],
  },
  {
    id: "delivery",
    name: "Доставка",
    icon: "🚚",
    emojis: [
      "🚚", "🛵", "📦", "⏰", "⏱️", "⏳", "📍", "🗺️", "🔔", "🚪", 
      "🏠", "🏢", "🚗", "🚲", "🛣️", "🚦", "🎒", "📬", "📞", "📲"
    ],
  },
  {
    id: "emotions",
    name: "Емоції",
    icon: "👍",
    emojis: [
      "👍", "👋", "🙌", "🤝", "😊", "😎", "😉", "💪", "❤️", "🔥", 
      "⚡", "⭐", "✨", "💯", "🎯", "👏", "🎉", "👌", "🤩", "🥳",
      "🙏", "✌️", "😍", "🤤", "💃", "🕺", "🌟", "🏆", "🥇", "💥"
    ],
  },
  {
    id: "badges",
    name: "Значки",
    icon: "📢",
    emojis: [
      "📢", "💬", "ℹ️", "⚠️", "❗", "❓", "🎁", "🏷️", "💳", "💰", 
      "📅", "🚀", "✅", "❌", "📌", "🆕", "💎", "🔑", "🛡️", "🔗"
    ],
  },
];

export const TELEGRAM_HTML_CONSTRUCTS = [
  {
    id: "bold",
    title: "<b>Жирний заголовок</b>",
    description: "Для назв, головної інформації, суми",
    snippet: "<b>Ваш текст</b>",
    openTag: "<b>",
    closeTag: "</b>",
    placeholder: "Жирний текст",
    icon: "B",
    example: "<b>Важливе оновлення</b>",
  },
  {
    id: "italic",
    title: "<i>Курсив</i>",
    description: "Для приміток, підказок, ввічливих фраз",
    snippet: "<i>Ваш текст</i>",
    openTag: "<i>",
    closeTag: "</i>",
    placeholder: "Курсивний текст",
    icon: "I",
    example: "<i>(натисніть, щоб скопіювати)</i>",
  },
  {
    id: "underline",
    title: "<u>Підкреслений</u>",
    description: "Для акценту на термінах чи умовах",
    snippet: "<u>Ваш текст</u>",
    openTag: "<u>",
    closeTag: "</u>",
    placeholder: "Підкреслений текст",
    icon: "U",
    example: "<u>Тільки до неділі</u>",
  },
  {
    id: "strikethrough",
    title: "<s>Закреслена ціна</s>",
    description: "Для акцій (було <s>2400 ₴</s>, стало 2100 ₴)",
    snippet: "<s>2400 ₴</s>",
    openTag: "<s>",
    closeTag: "</s>",
    placeholder: "Стара ціна",
    icon: "S",
    example: "<s>2400 ₴</s> 2100 ₴",
  },
  {
    id: "code",
    title: "<code>Моно-код (копіювання в 1 тап)</code>",
    description: "Для промокодів, картки, телефону — клієнт копіює кліком",
    snippet: "<code>FOOD2026</code>",
    openTag: "<code>",
    closeTag: "</code>",
    placeholder: "ПРОМОКОД",
    icon: "C",
    example: "<code>+380930150507</code>",
  },
  {
    id: "spoiler",
    title: "<tg-spoiler>Прихований спойлер</tg-spoiler>",
    description: "Текст приховано темним блоком, відкривається тапом",
    snippet: "<tg-spoiler>Секретний бонус</tg-spoiler>",
    openTag: "<tg-spoiler>",
    closeTag: "</tg-spoiler>",
    placeholder: "Секретний текст",
    icon: "🫣",
    example: "<tg-spoiler>Знижка 15%</tg-spoiler>",
  },
  {
    id: "quote",
    title: "<blockquote>Блок цитати</blockquote>",
    description: "Виділений блок з лівою смужкою для офіційних оголошень",
    snippet: "<blockquote>Важливе повідомлення або правило сервісу</blockquote>",
    openTag: "<blockquote>",
    closeTag: "</blockquote>",
    placeholder: "Текст цитати",
    icon: "❝",
    example: "<blockquote>Доставка працює з 06:00 до 09:00</blockquote>",
  },
  {
    id: "link",
    title: '<a href="...">Посилання на сайт</a>',
    description: "Клікабельний текст з переходом на сайт",
    snippet: '<a href="https://foodbalance.com.ua">Перейти на сайт</a>',
    openTag: '<a href="https://foodbalance.com.ua">',
    closeTag: "</a>",
    placeholder: "Текст посилання",
    icon: "🔗",
    example: '<a href="https://foodbalance.com.ua">foodbalance.com.ua</a>',
  },
];

export function buildNewWeekTemplateSnippet(weekRangeLabel?: string): string {
  const periodLine = weekRangeLabel ? ` (${weekRangeLabel})` : "";
  return `🎉 <b>Відкриваємо запис на новий тиждень${periodLine}!</b>\n\nОновлене меню вже готове — обирайте улюблені раціони та дні доставки на нашому сайті:\n👉 <a href="https://foodbalance.com.ua">foodbalance.com.ua</a>\n\nНагадуємо: замовлення приймаються за 2 дні до бажаної дати доставки до <b>20:00</b> (на понеділок — до суботи <b>23:00</b>).\n\nСмачного тижня разом із Food Balance 💚`;
}

export const TELEGRAM_TEMPLATES = [
  {
    id: "new_week",
    title: "🎉 Відкриття запису на новий тиждень",
    description: "Анонс нового меню після заповнення та відкриття тижня",
    snippet: buildNewWeekTemplateSnippet(),
  },
  {
    id: "delivery",
    title: "🚚 Сповіщення про доставку",
    description: "Повідомлення клієнту, що замовлення у кур'єра",
    snippet: `🚚 <b>Доставка вашого замовлення!</b>\n\nШановний клієнте, ваш раціон успішно зібрано та передано кур'єру.\nОчікуйте доставку у звичний ранковий інтервал.\n\n📞 Зв'язок з нами: <code>+380930150507</code>`,
  },
  {
    id: "promo",
    title: "🔥 Акція та промокод",
    description: "Знижка на наступний тиждень або замовлення",
    snippet: `🔥 <b>Спеціальна пропозиція від FoodBalance!</b>\n\nОтримайте знижку на наступне замовлення за промокодом:\n<code>FOOD10</code> <i>(натисніть на код, щоб скопіювати)</i>\n\n👉 Оформити замовлення: <a href="https://foodbalance.com.ua">foodbalance.com.ua</a>`,
  },
  {
    id: "menu_update",
    title: "🥗 Оновлення меню",
    description: "Оголошення про нові страви та раціони",
    snippet: `🥗 <b>Оновлено щотижневе меню!</b>\n\nМи додали нові свіжі страви у всі тарифи на наступний тиждень.\nОзнайомтесь з оновленим меню на нашому сайті:\n\n👉 <a href="https://foodbalance.com.ua">Переглянути меню</a>`,
  },
  {
    id: "payment_reminder",
    title: "💳 Нагадування про оплату",
    description: "Ввічливе нагадування про сплату замовлення",
    snippet: `💳 <b>Нагадування про оплату</b>\n\nБудь ласка, не забудьте сплатити замовлення для підтвердження доставки на завтра.\n\nЯкщо ви вже оплатили — щиро дякуємо, очікуйте на кур'єра!`,
  },
];

export default function BroadcastClient({
  clients,
  initialBroadcasts,
  initialTemplateId,
  initialChatId,
  weekRangeLabel,
  hasLegacyBot = false,
}: Props) {
  const templates = useMemo(
    () =>
      TELEGRAM_TEMPLATES.map((tpl) =>
        tpl.id === "new_week"
          ? { ...tpl, snippet: buildNewWeekTemplateSnippet(weekRangeLabel) }
          : tpl,
      ),
    [weekRangeLabel],
  );

  const initialPresetContent = useMemo(() => {
    if (!initialTemplateId) return "";
    const match = templates.find((t) => t.id === initialTemplateId);
    return match ? match.snippet : "";
  }, [initialTemplateId, templates]);

  const initialMatchedClient = useMemo(() => {
    if (!initialChatId) return null;
    return clients.find((c) => c.chatId === initialChatId) ?? null;
  }, [clients, initialChatId]);

  const [mode, setMode] = useState<"all" | "single">(
    initialMatchedClient ? "single" : "all",
  );
  const [botChannel, setBotChannel] = useState<BroadcastBotChannel>(
    hasLegacyBot ? "smart" : "new_only",
  );
  const [selectedClient, setSelectedClient] = useState<BroadcastUser | null>(
    initialMatchedClient,
  );
  
  const [content, setContent] = useState(initialPresetContent);
  const [showPresetBanner, setShowPresetBanner] = useState(Boolean(initialPresetContent));
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  
  // Broadcast history & recall state
  const [broadcasts, setBroadcasts] = useState<BroadcastHistoryItem[]>(initialBroadcasts || []);
  const [historyFilter, setHistoryFilter] = useState<"all" | "broadcast" | "delivery">("all");
  const [historySearch, setHistorySearch] = useState("");
  const [recallingId, setRecallingId] = useState<string | null>(null);
  const [editingBroadcast, setEditingBroadcast] = useState<BroadcastHistoryItem | null>(null);
  const [editingText, setEditingText] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [isRefreshingHistory, setIsRefreshingHistory] = useState(false);

  const filteredBroadcasts = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return broadcasts.filter((b) => {
      if (historyFilter === "broadcast" && b.mode === "delivery") return false;
      if (historyFilter === "delivery" && b.mode !== "delivery") return false;
      if (!q) return true;
      const targetMatch = (b.targetName || "").toLowerCase().includes(q);
      const plainContent = b.content.replace(/<[^>]+>/g, " ").toLowerCase();
      return targetMatch || plainContent.includes(q);
    });
  }, [broadcasts, historyFilter, historySearch]);

  // Emoji picker & constructs dropdown & guide modal states
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [isConstructsOpen, setIsConstructsOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState("food");

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiPickerRef = useRef<HTMLDivElement>(null);
  const constructsRef = useRef<HTMLDivElement>(null);

  const refreshHistory = async () => {
    setIsRefreshingHistory(true);
    try {
      const updated = await getRecentBroadcasts();
      setBroadcasts(updated);
    } catch (e) {
      console.error(e);
    } finally {
      setIsRefreshingHistory(false);
    }
  };

  const handleRecall = async (b: BroadcastHistoryItem) => {
    const isIndividual = b.mode === "single" || b.mode === "delivery";
    const confirmPrompt = isIndividual
      ? `🚨 ВІДКЛИКАННЯ ПОВІДОМЛЕННЯ!\n\nВидалити це повідомлення з особистого чату клієнта ${b.targetName || ""}? Воно безслідно зникне з його переписки в Telegram.`
      : `🚨 УВАГА! ВІДКЛИКАННЯ МАСОВОЇ РОЗСИЛКИ!\n\nВидалити це повідомлення у ВСІХ ${b.sentCount} клієнтів?\nВоно буде безслідно стерто з їхніх чатів у Telegram.`;

    if (!confirm(confirmPrompt)) return;

    setRecallingId(b.id);
    try {
      const res = await recallBroadcast(b.id);
      alert(res.message);
      await refreshHistory();
    } catch (err) {
      alert("Помилка при спробі відкликати повідомлення.");
    } finally {
      setRecallingId(null);
    }
  };

  const startEditBroadcast = (b: BroadcastHistoryItem) => {
    setEditingBroadcast(b);
    setEditingText(b.content);
  };

  const submitEditBroadcast = async () => {
    if (!editingBroadcast) return;
    const trimmed = editingText.trim();
    if (!trimmed) {
      alert("Текст повідомлення не може бути порожнім.");
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await editBroadcastMessage(editingBroadcast.id, trimmed);
      alert(res.message);
      setEditingBroadcast(null);
      await refreshHistory();
    } catch (err) {
      alert("Помилка при оновленні тексту повідомлень.");
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Close emoji picker and search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (emojiPickerRef.current && !emojiPickerRef.current.contains(target)) {
        setIsEmojiPickerOpen(false);
      }
      if (constructsRef.current && !constructsRef.current.contains(target)) {
        setIsConstructsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  // Handle Escape key to close modal/popovers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsGuideOpen(false);
        setIsConstructsOpen(false);
        setIsEmojiPickerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const insertTag = (openTag: string, closeTag: string, placeholder = "текст") => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => (prev ? `${prev} ${openTag}${placeholder}${closeTag}` : `${openTag}${placeholder}${closeTag}`));
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? content.length;
    const selectedText = content.substring(start, end);
    const textToWrap = selectedText || placeholder;
    const replacement = `${openTag}${textToWrap}${closeTag}`;

    const newContent = content.substring(0, start) + replacement + content.substring(end);
    setContent(newContent);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + openTag.length,
        start + openTag.length + textToWrap.length
      );
    }, 0);
  };

  const insertSnippet = (snippet: string) => {
    const textarea = textareaRef.current;
    if (!textarea) {
      setContent((prev) => (prev ? `${prev}\n\n${snippet}` : snippet));
      return;
    }

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? content.length;

    // If text was selected, replace selection
    if (start !== end) {
      const newContent = content.substring(0, start) + snippet + content.substring(end);
      setContent(newContent);
      setTimeout(() => {
        textarea.focus();
        const newPos = start + snippet.length;
        textarea.setSelectionRange(newPos, newPos);
      }, 0);
      return;
    }

    // No selection: insert at cursor position (or append), never replacing existing text
    const before = content.substring(0, start);
    const after = content.substring(start);
    const needsNewline = before.length > 0 && !before.endsWith("\n") && !snippet.startsWith("\n");
    const inserted = (needsNewline ? "\n\n" : "") + snippet;

    const newContent = before + inserted + after;
    setContent(newContent);

    setTimeout(() => {
      textarea.focus();
      const newPos = start + inserted.length;
      textarea.setSelectionRange(newPos, newPos);
    }, 0);
  };

  const insertLink = () => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const url = prompt("Введіть URL посилання (з https://):", "https://");
    if (!url) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selectedText = content.substring(start, end) || "посилання";
    const replacement = `<a href="${url}">${selectedText}</a>`;

    const newContent = content.substring(0, start) + replacement + content.substring(end);
    setContent(newContent);
  };

  const insertEmoji = (emoji: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const newContent = content.substring(0, start) + emoji + content.substring(end);
    setContent(newContent);

    setTimeout(() => {
      textarea.focus();
      const newPos = start + emoji.length;
      textarea.setSelectionRange(newPos, newPos);
    }, 0);
  };

  const handleSend = async () => {
    const trimmed = (content || "").trim();
    if (!trimmed) {
      alert("Введіть текст повідомлення перед відправкою.");
      return;
    }

    if (mode === "single") {
      if (!selectedClient || !selectedClient.chatId) {
        alert("Будь ласка, оберіть клієнта для надсилання повідомлення.");
        return;
      }

      const confirmSingle = `Надіслати персональне повідомлення клієнту ${selectedClient.name}?\n\nТекст:\n"${trimmed.slice(0, 100)}..."`;
      if (!confirm(confirmSingle)) {
        return;
      }

      setIsSending(true);
      setResult(null);

      try {
        const res = await sendDirectTelegramMessage(
          selectedClient.chatId,
          trimmed,
          selectedClient.name,
          botChannel,
        );
        setResult({
          ok: res.ok,
          message: res.ok
            ? res.message || `Повідомлення успішно надіслано клієнту ${selectedClient.name}!`
            : res.message || "Помилка при відправці",
        });

        if (res.ok) {
          setContent("");
          setShowPresetBanner(false);
          await refreshHistory();
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Помилка при виконанні";
        setResult({ ok: false, message });
      } finally {
        setIsSending(false);
      }
      return;
    }

    // Mode === "all"
    if (clients.length === 0 && botChannel === "new_only") {
      alert("Не знайдено жодного клієнта з підключеним Telegram.");
      return;
    }

    const channelLabel =
      botChannel === "smart"
        ? "Новий бот + автодосилка в старий бот (без дублів)"
        : botChannel === "both"
          ? "Обидва боти дублем (новий + старий)"
          : "Тільки новий бот";

    const confirmMsg = `УВАГА! Ви збираєтесь надіслати масову розсилку клієнтам у Telegram.\nКанал: ${channelLabel}\n\nПочаток тексту:\n"${trimmed.slice(0, 120)}..."\n\nПродовжити?`;
    if (!confirm(confirmMsg)) {
      return;
    }

    setIsSending(true);
    setResult(null);

    try {
      const res = await broadcastMessage(trimmed, botChannel);
      setResult({
        ok: res.ok,
        message: res.ok
          ? res.message || `Розсилку успішно завершено! Надіслано ${res.sent} повідомлень.`
          : res.message || "Помилка при виконанні розсилки",
      });

      if (res.ok) {
        setContent("");
        setShowPresetBanner(false);
        await refreshHistory();
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Помилка при виконанні розсилки";
      setResult({ ok: false, message });
    } finally {
      setIsSending(false);
    }
  };

  const formatTelegramPreview = (html: string) => {
    if (!html.trim()) {
      return `<span class="text-slate-400 italic">Тут відображатиметься попередній перегляд вашого повідомлення...</span>`;
    }
    return sanitizeTelegramPreviewHtml(html);
  };

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Editor Column */}
      <div className="lg:col-span-7 space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-7 shadow-sm">
          {/* Pre-filled new-week template banner */}
          {showPresetBanner && (
            <div className="mb-5 flex items-start justify-between gap-3 rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200">
              <div className="leading-relaxed">
                <b className="font-bold">🎉 Шаблон відкриття тижня вже вставлено!</b>{" "}
                Перевірте текст (можете дописати тематичну назву тижня) — радимо спочатку протестувати на собі через «Окремому клієнту», а потім відправити всім.
              </div>
              <button
                type="button"
                onClick={() => setShowPresetBanner(false)}
                className="shrink-0 text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300/70 dark:hover:text-emerald-100 cursor-pointer"
                aria-label="Закрити підказку"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Dual-bot delivery channel selector (visible when LEGACY_BOT_TOKEN is configured) */}
          {hasLegacyBot && (
            <div className="mb-5 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 p-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
                  🤖 Канал Telegram-ботів
                </span>
                <span className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                  {botChannel === "smart"
                    ? "Новий бот + досилка клієнтам старого (без дублів)"
                    : botChannel === "both"
                      ? "Надішле в обидва боти одночасно"
                      : "Тільки підписникам нового бота"}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setBotChannel("smart")}
                  className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                    botChannel === "smart"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                  }`}
                >
                  ✨ 2 боти (без дублів)
                </button>
                <button
                  type="button"
                  onClick={() => setBotChannel("new_only")}
                  className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                    botChannel === "new_only"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                  }`}
                >
                  🚀 Тільки новий бот
                </button>
                <button
                  type="button"
                  onClick={() => setBotChannel("both")}
                  className={`rounded-lg px-2.5 py-2 text-xs font-bold transition cursor-pointer ${
                    botChannel === "both"
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:border-indigo-400"
                  }`}
                >
                  🔁 Обидва дублем
                </button>
              </div>
            </div>
          )}

          {/* Mode Selector Tabs */}
          <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("all");
                setResult(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition ${
                mode === "all"
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Всім клієнтам ({clients.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("single");
                setResult(null);
              }}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition ${
                mode === "single"
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-sm"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
              }`}
            >
              <User className="w-4 h-4" />
              <span>Окремому клієнту</span>
            </button>
          </div>

          {/* Single Client Selection Interface */}
          {mode === "single" && (
            <div className="mb-5 p-4 rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/40 dark:bg-slate-800/60">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-2">
                👤 Одержувач повідомлення:
              </label>

              <AdminClientPicker
                clients={clients}
                selectedClient={selectedClient}
                onSelect={setSelectedClient}
                accent="blue"
                placeholder="Введіть ім'я, телефон або ChatID для пошуку..."
                emptyText="Клієнтів з Telegram не знайдено"
              />
            </div>
          )}

          {/* Formatting Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex flex-wrap items-center gap-1">
              {/* Bold */}
              <button
                type="button"
                onClick={() => insertTag("<b>", "</b>", "жирний текст")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Жирний (<b>текст</b>)"
              >
                <Bold className="w-4 h-4" />
              </button>

              {/* Italic */}
              <button
                type="button"
                onClick={() => insertTag("<i>", "</i>", "курсивний текст")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Курсив (<i>текст</i>)"
              >
                <Italic className="w-4 h-4" />
              </button>

              {/* Underline */}
              <button
                type="button"
                onClick={() => insertTag("<u>", "</u>", "підкреслений текст")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Підкреслений (<u>текст</u>)"
              >
                <Underline className="w-4 h-4" />
              </button>

              {/* Strikethrough */}
              <button
                type="button"
                onClick={() => insertTag("<s>", "</s>", "закреслений текст")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Закреслений (<s>текст</s>) для цін або акцій"
              >
                <Strikethrough className="w-4 h-4" />
              </button>

              {/* Monospace Code */}
              <button
                type="button"
                onClick={() => insertTag("<code>", "</code>", "КОД_АБО_ТЕЛЕФОН")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Моноширинний код (<code>текст</code> — копіюється кліком у Telegram)"
              >
                <Code className="w-4 h-4" />
              </button>

              {/* Spoiler */}
              <button
                type="button"
                onClick={() => insertTag("<tg-spoiler>", "</tg-spoiler>", "прихований спойлер")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Спойлер (<tg-spoiler>текст</tg-spoiler> — приховано плашкою)"
              >
                <EyeOff className="w-4 h-4" />
              </button>

              {/* Quote */}
              <button
                type="button"
                onClick={() => insertTag("<blockquote>", "</blockquote>", "текст цитати")}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Блок цитати (<blockquote>текст</blockquote>)"
              >
                <Quote className="w-4 h-4" />
              </button>

              {/* Link */}
              <button
                type="button"
                onClick={insertLink}
                disabled={isSending}
                className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                title="Вставити посилання (<a href=...>)"
              >
                <LinkIcon className="w-4 h-4" />
              </button>

              <div className="h-6 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              {/* Constructs & Templates Dropdown */}
              <div className="relative" ref={constructsRef}>
                <button
                  type="button"
                  onClick={() => setIsConstructsOpen((prev) => !prev)}
                  disabled={isSending}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition shadow-sm ${
                    isConstructsOpen
                      ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 ring-2 ring-indigo-200 dark:ring-indigo-900/50"
                      : "border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50"
                  }`}
                  title="Швидкі конструкції Telegram та готові шаблони FoodBalance"
                >
                  <span className="text-sm">🧩</span>
                  <span>Конструкції</span>
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isConstructsOpen ? "rotate-180" : ""}`} />
                </button>

                {/* Constructs Popover */}
                {isConstructsOpen && (
                  <div className="absolute left-0 top-full mt-2 z-30 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-slate-100 dark:border-slate-800">
                      <div>
                        <div className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                          <span>🧩 Telegram конструкції</span>
                        </div>
                        <div className="text-[10.5px] text-slate-400">
                          Вставляється в поточне місце без стирання тексту
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsConstructsOpen(false)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="max-h-80 overflow-y-auto space-y-3.5 pr-1 text-xs">
                      {/* Formats Grid */}
                      <div>
                        <div className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 dark:text-slate-500 mb-1.5 flex items-center justify-between">
                          <span>Теги оформлення:</span>
                          <span className="text-[10px] font-normal text-slate-400">тисни для вставки</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {TELEGRAM_HTML_CONSTRUCTS.map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                insertTag(item.openTag, item.closeTag, item.placeholder);
                                setIsConstructsOpen(false);
                              }}
                              className="flex flex-col items-start p-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 hover:border-indigo-300 dark:hover:border-indigo-700 text-left transition group"
                            >
                              <div className="flex items-center justify-between w-full">
                                <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
                                  {item.title.replace(/<[^>]*>/g, "")}
                                </span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200/60 dark:border-slate-700 text-indigo-600 dark:text-indigo-400 font-bold">
                                  {item.openTag}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-1">
                                {item.description}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Templates List */}
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                        <div className="text-[10px] uppercase font-extrabold tracking-wider text-slate-400 dark:text-slate-500 mb-1.5">
                          Готові шаблони для клієнтів (додати в кінець):
                        </div>
                        <div className="space-y-1.5">
                          {templates.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => {
                                insertSnippet(tpl.snippet);
                                setIsConstructsOpen(false);
                              }}
                              className="flex items-center justify-between w-full p-2 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-300 dark:hover:border-blue-700 text-left transition group"
                            >
                              <div className="min-w-0 pr-2">
                                <div className="font-bold text-slate-800 dark:text-slate-200 text-xs truncate">
                                  {tpl.title}
                                </div>
                                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                                  {tpl.description}
                                </div>
                              </div>
                              <span className="shrink-0 text-[10px] font-bold text-blue-600 dark:text-blue-400 px-2 py-1 rounded-md bg-blue-100/80 dark:bg-blue-900/60 group-hover:bg-blue-600 group-hover:text-white transition">
                                + Вставити
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Emoji Picker Dropdown Button */}
              <div className="relative" ref={emojiPickerRef}>
                <button
                  type="button"
                  onClick={() => setIsEmojiPickerOpen((prev) => !prev)}
                  disabled={isSending}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    isEmojiPickerOpen
                      ? "border-amber-500 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400"
                      : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                  }`}
                  title="Відкрити меню смайликів"
                >
                  <Smile className="w-4 h-4 text-amber-500" />
                  <span>Смайли</span>
                </button>

                {/* Emoji Popover Menu */}
                {isEmojiPickerOpen && (
                  <div className="absolute left-0 top-full mt-2 z-30 w-72 sm:w-80 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl animate-in fade-in zoom-in-95 duration-150">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                      <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                        Оберіть смайлик:
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsEmojiPickerOpen(false)}
                        className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Category Tabs */}
                    <div className="flex items-center gap-1 pb-2 border-b border-slate-100 dark:border-slate-800 mb-2">
                      {EMOJI_CATEGORIES.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveCategory(cat.id)}
                          className={`flex-1 flex items-center justify-center gap-1 py-1 rounded-md text-[11px] font-semibold transition ${
                            activeCategory === cat.id
                              ? "bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300"
                              : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          }`}
                        >
                          <span>{cat.icon}</span>
                          <span className="hidden sm:inline">{cat.name}</span>
                        </button>
                      ))}
                    </div>

                    {/* Emoji Grid */}
                    <div className="grid grid-cols-7 sm:grid-cols-8 gap-1 max-h-48 overflow-y-auto p-1">
                      {EMOJI_CATEGORIES.find((cat) => cat.id === activeCategory)?.emojis.map(
                        (emoji, index) => (
                          <button
                            key={index}
                            type="button"
                            onClick={() => insertEmoji(emoji)}
                            className="h-8 w-8 flex items-center justify-center rounded-lg text-lg hover:bg-blue-50 dark:hover:bg-slate-800 transition active:scale-125"
                            title={emoji}
                          >
                            {emoji}
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Guide Button in toolbar */}
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                disabled={isSending}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-xs font-semibold transition"
                title="Відкрити гайд та шпаргалку з Telegram HTML"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Шпаргалка HTML</span>
              </button>
            </div>

            {/* Quick emoji shortcuts row */}
            <div className="flex items-center gap-1 overflow-x-auto py-1">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => insertEmoji(em)}
                  disabled={isSending}
                  className="px-2 py-1 rounded-md text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition active:scale-95"
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          {/* Textarea */}
          <div className="mt-2">
            <textarea
              ref={textareaRef}
              rows={9}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              disabled={isSending}
              placeholder={
                mode === "single"
                  ? "Введіть особисте повідомлення для клієнта...\n\nПриклад:\nВітаємо, Владе! Ваше замовлення успішно оновлено. Зверніть увагу на нові страви у меню."
                  : "Введіть текст оголошення для всіх користувачів...\n\nПриклад:\n🚚 <b>Важливе оновлення!</b>\nШановні клієнти, оновлено графік та меню на наступний тиждень."
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100 font-sans"
            />
            <div className="flex justify-between items-center mt-2 text-xs text-slate-400">
              <span>Символів: {content.length}</span>
              <button
                type="button"
                onClick={() => setIsGuideOpen(true)}
                className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline transition font-medium cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Підтримується Telegram HTML (Гайд)</span>
              </button>
            </div>
          </div>

          {/* Result Alert */}
          {result && (
            <div
              className={`mt-4 rounded-xl p-4 border text-sm flex items-start gap-3 ${
                result.ok
                  ? "bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"
                  : "bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200"
              }`}
            >
              {result.ok ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <div className="text-xs leading-relaxed">
                <p className="font-bold">{result.ok ? "Успішно виконано!" : "Помилка:"}</p>
                <p className="mt-0.5">{result.message}</p>
              </div>
            </div>
          )}

          {/* Send Button Card */}
          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                {mode === "all"
                  ? `Повідомлення отримають усі ${clients.length} користувачів бота`
                  : selectedClient
                  ? `Адресат: ${selectedClient.name} (ChatID: ${selectedClient.chatId})`
                  : "Оберіть отримувача в списку вище"}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSend}
              disabled={
                isSending ||
                !content.trim() ||
                (mode === "all" && clients.length === 0) ||
                (mode === "single" && !selectedClient)
              }
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-md transition hover:from-blue-700 hover:to-indigo-700 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              <span>
                {isSending
                  ? "Відправка..."
                  : mode === "all"
                  ? `Надіслати всім (${clients.length})`
                  : `Надіслати клієнту`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Telegram Preview Column */}
      <div className="lg:col-span-5 space-y-4">
        <div className="sticky top-6">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-2">
            <Eye className="w-4 h-4 text-blue-500" />
            <span>Попередній перегляд у Telegram</span>
          </div>

          {/* Telegram Phone Simulator Frame */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#EFEFEF] dark:bg-[#0f141c] p-4 shadow-sm overflow-hidden">
            {/* Telegram Chat Header */}
            <div className="flex items-center gap-3 pb-3 mb-3 border-b border-slate-200/80 dark:border-slate-800/80">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500 text-white font-black text-sm">
                FB
              </div>
              <div className="min-w-0">
                <div className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5 truncate">
                  <span>FoodBalance Bot</span>
                  <span className="rounded-full bg-blue-100 dark:bg-blue-900/60 px-1.5 py-0.2 text-[9px] font-bold text-blue-600 dark:text-blue-300">
                    bot
                  </span>
                </div>
                <div className="text-[11px] text-blue-500 dark:text-blue-400 truncate">
                  {mode === "all"
                    ? `📢 Канал розсилки (${clients.length} одержувачів)`
                    : selectedClient
                    ? `👤 Діалог з: ${selectedClient.name}`
                    : `👤 Персональне сповіщення`}
                </div>
              </div>
            </div>

            {/* Telegram Message Bubble */}
            <div className="flex justify-start">
              <div className="max-w-[92%] rounded-2xl rounded-tl-sm bg-white dark:bg-[#212d3b] p-3.5 shadow-sm text-xs leading-relaxed text-slate-900 dark:text-slate-100 break-words border border-slate-100 dark:border-slate-700/50">
                <div
                  dangerouslySetInnerHTML={{
                    __html: formatTelegramPreview(content),
                  }}
                  className="telegram-html-preview"
                />
                <div className="text-[10px] text-slate-400 text-right mt-1.5 select-none">
                  {new Date().toLocaleTimeString("uk-UA", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Mode Info Card */}
          <div className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/70 p-4 text-xs text-slate-600 dark:text-slate-400 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <MessageSquare className="w-4 h-4 text-blue-500" />
              <span>Підказка:</span>
            </div>
            <p className="leading-relaxed">
              • Ви можете вставляти <b>будь-які смайлики</b> напряму з клавіатури (наприклад, <code>Win + .</code> у Windows), або обирати з випадаючого меню <code>😀 Смайли</code>.
            </p>
            <p className="leading-relaxed">
              • Усі стандартні емодзі підтримуються Telegram та коректно доставляються на пристрої клієнтів.
            </p>
          </div>
        </div>
      </div>
      </div>

      {/* Broadcast History & Recall Section */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-slate-100">
              <History className="w-5 h-5 text-indigo-500" />
              <span>Історія повідомлень та відкликання (Recall)</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Ви можете <b>безслідно видалити</b> або <b>відредагувати</b> будь-яке надіслане ботом повідомлення (розсилки, доставку та особисті нотатки) у Telegram протягом 48 годин.
            </p>
          </div>

          <button
            type="button"
            onClick={refreshHistory}
            disabled={isRefreshingHistory}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingHistory ? "animate-spin text-blue-500" : ""}`} />
            <span>Оновити список</span>
          </button>
        </div>

        {/* Filter pills + Search */}
        <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all" as const, label: `Усі (${broadcasts.length})` },
              {
                id: "broadcast" as const,
                label: `📢 Розсилки (${broadcasts.filter((b) => b.mode !== "delivery").length})`,
              },
              {
                id: "delivery" as const,
                label: `🚚 Доставка / нотатки (${broadcasts.filter((b) => b.mode === "delivery").length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  historyFilter === tab.id
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-72">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Пошук за ім'ям клієнта або текстом..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-8 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder-slate-400 outline-none focus:border-indigo-500"
            />
            {historySearch && (
              <button
                type="button"
                onClick={() => setHistorySearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {broadcasts.length === 0 ? (
          <div className="py-12 text-center text-slate-400 text-xs">
            <Clock className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
            <p>Ще не було надіслано жодної розсилки з моменту запуску системи.</p>
            <p className="text-[11px] text-slate-500 mt-1">
              Усі нові повідомлення автоматично з&apos;являтимуться тут із можливістю швидкого відкликання або редагування.
            </p>
          </div>
        ) : filteredBroadcasts.length === 0 ? (
          <div className="py-10 text-center text-slate-400 text-xs">
            <p>Нічого не знайдено за вашим фільтром або запитом.</p>
          </div>
        ) : (
          <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {filteredBroadcasts.map((b) => (
              <div
                key={b.id}
                className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition hover:bg-slate-50/50 dark:hover:bg-slate-800/20 px-2 rounded-xl"
              >
                {/* Left: Info & Content preview */}
                <div className="space-y-1.5 min-w-0 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {/* Mode Badge */}
                    {b.mode === "all" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 text-[11px] font-bold">
                        <Users className="w-3 h-3" />
                        <span>Всім клієнтам ({b.sentCount})</span>
                      </span>
                    ) : b.mode === "delivery" ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-teal-100 dark:bg-teal-950/80 text-teal-700 dark:text-teal-300 text-[11px] font-bold">
                        <Truck className="w-3 h-3" />
                        <span>Доставка • {b.targetName || "Клієнту"}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/80 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold">
                        <User className="w-3 h-3" />
                        <span>{b.targetName || "Клієнту"}</span>
                      </span>
                    )}

                    {/* Status Badge */}
                    {b.status === "RECALLED" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-950/80 text-red-700 dark:text-red-300 text-[10.5px] font-bold">
                        <Trash2 className="w-3 h-3" />
                        <span>Відкликано (видалено у {b.recalledCount})</span>
                      </span>
                    ) : b.status === "EDITED" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300 text-[10.5px] font-bold">
                        <Edit3 className="w-3 h-3" />
                        <span>Відредаговано</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 text-[10.5px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Доставлено ({b.sentCount})</span>
                      </span>
                    )}

                    {/* Date/Time */}
                    <span className="text-slate-400 text-[11px] flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{new Date(b.createdAt).toLocaleString("uk-UA")}</span>
                    </span>
                  </div>

                  {/* Message content snippet */}
                  <div className="text-xs text-slate-700 dark:text-slate-300 line-clamp-2 font-sans bg-slate-50 dark:bg-slate-950/60 p-2.5 rounded-lg border border-slate-100 dark:border-slate-800">
                    <span
                      dangerouslySetInnerHTML={{
                        __html: formatTelegramPreview(b.content),
                      }}
                      className="telegram-html-preview"
                    />
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                  {b.status !== "RECALLED" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => startEditBroadcast(b)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 transition cursor-pointer"
                        title="Змінити текст цього повідомлення прямо в чатах клієнтів"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-blue-500" />
                        <span>Редагувати</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleRecall(b)}
                        disabled={recallingId === b.id}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-600 dark:text-red-400 text-xs font-bold hover:bg-red-100 dark:hover:bg-red-900/60 transition disabled:opacity-50 cursor-pointer"
                        title="Безслідно видалити це повідомлення з Telegram у всіх отримувачів"
                      >
                        <Trash2 className={`w-3.5 h-3.5 ${recallingId === b.id ? "animate-spin" : ""}`} />
                        <span>
                          {recallingId === b.id
                            ? "Видалення..."
                            : b.mode === "single" || b.mode === "delivery"
                              ? "🚨 Відкликати"
                              : "🚨 Відкликати у всіх"}
                        </span>
                      </button>
                    </>
                  ) : (
                    <span className="text-[11px] text-slate-400 italic px-2">
                      Повідомлення видалено з чатів
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Sent Message Modal */}
      {editingBroadcast && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-blue-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Редагування надісланого повідомлення
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingBroadcast(null)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
              Текст повідомлення зміниться прямо в чатах усіх отримувачів у Telegram (без повторного звукового сповіщення).
            </p>

            <div className="mt-3">
              <textarea
                rows={6}
                value={editingText}
                onChange={(e) => setEditingText(e.target.value)}
                disabled={isSavingEdit}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2.5 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-blue-500"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBroadcast(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Скасувати
              </button>
              <button
                type="button"
                onClick={submitEditBroadcast}
                disabled={isSavingEdit || !editingText.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition disabled:opacity-50 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isSavingEdit ? "Оновлення..." : "Зберегти та змінити в Telegram"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Telegram HTML Guide Modal */}
      {isGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-gradient-to-r from-blue-50/50 via-white to-indigo-50/50 dark:from-slate-900 dark:to-slate-900">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-600 dark:text-blue-400">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Гайд з форматування Telegram HTML
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Шпаргалка для адміністратора: як оформлювати розсилки без помилок
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
              {/* 3 Golden Rules */}
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-4 space-y-2">
                <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300 text-xs uppercase tracking-wider">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>3 Головні правила (щоб бот не видавав помилку)</span>
                </div>
                <ul className="text-xs text-amber-900 dark:text-amber-200 space-y-1.5 list-disc list-inside">
                  <li>
                    <b>Кожен тег обов&apos;язково закривати:</b> якщо відкрили <code>&lt;b&gt;</code>, в кінці фрази має бути <code>&lt;/b&gt;</code>. Якщо забути — повідомлення не відправиться!
                  </li>
                  <li>
                    <b>Не можна використовувати символи &lt; або &gt; у звичайному тексті:</b> Telegram сприйме це як неіснуючий HTML-тег і видасть помилку. Замість <code>&lt; 500 грн</code> пишіть словами: <code>менше 500 грн</code>.
                  </li>
                  <li>
                    <b>Не перехрещувати теги:</b> правильно: <code>&lt;b&gt;&lt;i&gt;текст&lt;/i&gt;&lt;/b&gt;</code>, а неправильно: <code>&lt;b&gt;&lt;i&gt;текст&lt;/b&gt;&lt;/i&gt;</code>.
                  </li>
                </ul>
              </div>

              {/* Tags Cheatsheet Table */}
              <div className="space-y-3">
                <div className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Всі доступні конструкції з живими прикладами
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-semibold">
                      <tr>
                        <th className="p-3">Стиль</th>
                        <th className="p-3">Як писати в редакторі</th>
                        <th className="p-3">Як бачить клієнт у Telegram</th>
                        <th className="p-3 text-right">Дія</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {TELEGRAM_HTML_CONSTRUCTS.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <td className="p-3 font-semibold text-slate-800 dark:text-slate-200">
                            <div>{item.title.replace(/<[^>]*>/g, "")}</div>
                            <div className="text-[10px] text-slate-400 font-normal mt-0.5">{item.description}</div>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-blue-600 dark:text-blue-400 bg-slate-50/40 dark:bg-slate-900/40">
                            <code>{item.snippet}</code>
                          </td>
                          <td className="p-3">
                            <div
                              dangerouslySetInnerHTML={{ __html: formatTelegramPreview(item.snippet) }}
                              className="telegram-html-preview text-slate-900 dark:text-slate-100"
                            />
                          </td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                insertSnippet(item.snippet);
                                setIsGuideOpen(false);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900 text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                            >
                              <span>+ Вставити</span>
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Ready-made templates */}
              <div className="space-y-3">
                <div className="font-bold text-xs uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Готові комбо-шаблони для клієнтів (в 1 клік)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {templates.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex flex-col justify-between"
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-800 dark:text-slate-200">
                          {tpl.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                          {tpl.description}
                        </div>
                        <div className="mt-2 p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-24 overflow-y-auto whitespace-pre-wrap">
                          {tpl.snippet}
                        </div>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-200/60 dark:border-slate-700/60 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            insertSnippet(tpl.snippet);
                            setIsGuideOpen(false);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 text-xs font-bold transition shadow-sm cursor-pointer"
                        >
                          Вставити цей шаблон
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="flex items-center justify-between px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50">
              <div className="text-xs text-slate-500 dark:text-slate-400">
                💡 Всі ці теги також доступні в меню <b>🧩 Конструкції</b> над полем вводу
              </div>
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="px-5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-800 dark:text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Зрозуміло, закрити
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
