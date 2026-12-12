/**
 * Configuration and defaults for the homepage "Як виглядає ваша щоденна доставка"
 * 4-card showcase block, editable from the Admin panel.
 */

export const SHOWCASE_SETTING_KEY = "deliveryShowcaseBlock";

export interface ShowcaseCardItem {
  id: string;
  image: string;
  tag: string;
  title: string;
  description: string;
}

export interface DeliveryShowcaseConfig {
  badge: string;
  heading: string;
  subtitle: string;
  items: ShowcaseCardItem[];
}

export const DEFAULT_DELIVERY_SHOWCASE: DeliveryShowcaseConfig = {
  badge: "✨ Реальні фото щоденного раціону",
  heading: "Як виглядає ваша щоденна доставка",
  subtitle:
    "Щодня готуємо зі свіжих відбірних продуктів та доставляємо ввечері на наступний день у фірмових крафтових пакетах по Запоріжжю.",
  items: [
    {
      id: "sealed-boxes",
      image: "/images/meals/delivery-sealed-boxes.jpg",
      tag: "📦 Герметична упаковка",
      title: "Ланч-бокси з маркуванням",
      description:
        "Кожна страва герметично запакована та має фірмовий стикер із назвою, часом прийому та КБЖВ. Зручно брати з собою в офіс чи спортзал.",
    },
    {
      id: "chef-meals",
      image: "/images/meals/sport-meals.jpg",
      tag: "👨‍🍳 Шеф-меню щодня",
      title: "Ресторанна якість страв",
      description:
        "Різноманітний раціон без повторень: ніжні запіканки, соковите м'ясо, корисні десерти та домашні соуси без хімії.",
    },
    {
      id: "fresh-balance",
      image: "/images/meals/balance-topdown.jpg",
      tag: "🥗 100% свіжість",
      title: "Збалансовані макронутрієнти",
      description:
        "Точний баланс білків, жирів та складних вуглеводів під вашу ціль: безпечне схуднення, рельєф чи підтримка форми.",
    },
    {
      id: "convenient-heating",
      image: "/images/meals/active-stew.jpg",
      tag: "♨️ Готово за 2 хвилини",
      title: "Зручний розігрів у мікрохвильовці",
      description:
        "Бокси підходять для швидкого розігріву. Смачна тепла їжа завжди під рукою без зайвого миття посуду.",
    },
  ],
};

function strOrFallback(raw: unknown, fallback: string): string {
  return typeof raw === "string" && raw.trim().length > 0 ? raw.trim() : fallback;
}

export function parseDeliveryShowcaseConfig(raw?: string | null): DeliveryShowcaseConfig {
  if (!raw || !raw.trim()) {
    return {
      ...DEFAULT_DELIVERY_SHOWCASE,
      items: DEFAULT_DELIVERY_SHOWCASE.items.map((item) => ({ ...item })),
    };
  }

  try {
    const parsed = JSON.parse(raw) as Partial<DeliveryShowcaseConfig> | null;
    if (!parsed || typeof parsed !== "object") {
      return {
        ...DEFAULT_DELIVERY_SHOWCASE,
        items: DEFAULT_DELIVERY_SHOWCASE.items.map((item) => ({ ...item })),
      };
    }

    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items: ShowcaseCardItem[] = DEFAULT_DELIVERY_SHOWCASE.items.map((def, idx) => {
      const candidate =
        rawItems.find((r) => r && typeof r === "object" && r.id === def.id) ?? rawItems[idx];
      if (!candidate || typeof candidate !== "object") return { ...def };
      return {
        id: def.id,
        image: strOrFallback(candidate.image, def.image),
        tag: strOrFallback(candidate.tag, def.tag),
        title: strOrFallback(candidate.title, def.title),
        description: strOrFallback(candidate.description, def.description),
      };
    });

    return {
      badge: strOrFallback(parsed.badge, DEFAULT_DELIVERY_SHOWCASE.badge),
      heading: strOrFallback(parsed.heading, DEFAULT_DELIVERY_SHOWCASE.heading),
      subtitle: strOrFallback(parsed.subtitle, DEFAULT_DELIVERY_SHOWCASE.subtitle),
      items,
    };
  } catch {
    return {
      ...DEFAULT_DELIVERY_SHOWCASE,
      items: DEFAULT_DELIVERY_SHOWCASE.items.map((item) => ({ ...item })),
    };
  }
}
