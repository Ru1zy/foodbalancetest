import { z } from "zod";
import { normalizePhone, isValidUkrainianPhone } from "./phone-utils.ts";
import { DEFAULT_CITY_ID, getCityConfig, type CityId } from "./cities.ts";

/**
 * Validates real human name and surname.
 * Rejects nicknames, gamer tags, numbers, symbols, and random consonant strings.
 */
export function isValidFullName(name: string): boolean {
  const trimmed = (name || "").trim();
  if (trimmed.length < 2 || trimmed.length > 60) return false;

  // 1. Must not contain digits (rejects nicknames like "241.", "w3dsaq", "user123")
  if (/\d/.test(trimmed)) return false;

  // 2. Must not contain forbidden symbols or punctuation
  if (/[_@#$%^&*()+=<>{}[\]\\/|~`!?:;.,]/.test(trimmed)) return false;

  // 3. Must only consist of Ukrainian/Cyrillic or Latin letters, spaces, hyphens and apostrophes
  const validCharsRegex = /^[a-zA-Zа-яА-ЯіїєґІЇЄҐ\s'’ʼ-]+$/;
  if (!validCharsRegex.test(trimmed)) return false;

  // 4. Must not have trailing/leading hyphens or apostrophes, nor consecutive ones
  if (/^[-'’ʼ]|[-'’ʼ]$|[-'’ʼ]{2,}/.test(trimmed)) return false;

  // 5. Must not mix Latin and Cyrillic within the same word, and must contain vowels
  const words = trimmed.split(/\s+/);
  for (const word of words) {
    const hasCyrillic = /[а-яА-ЯіїєґІЇЄҐ]/.test(word);
    const hasLatin = /[a-zA-Z]/.test(word);
    if (hasCyrillic && hasLatin) return false;

    // Check consonant spam (e.g. "qwrtpsdf" or "впрстдл")
    if (/[bcdfghjklmnpqrstvwxyz]{5,}/i.test(word)) return false;
    if (/[бвгґджзйклмнпрстфхцчшщ]{5,}/i.test(word)) return false;

    // Each word part must have a vowel
    const subWords = word.split("-");
    const vowelRegex = /[аеєиіїоуюяэыёaeiouyАЕЄИІЇОУЮЯЭЫЁAEIOUY]/;
    for (const sub of subWords) {
      if (sub.length > 1 && !vowelRegex.test(sub)) {
        return false;
      }
    }
  }

  // 6. Must not be a repeated single letter like "aaaaa" or "бббб"
  if (/^([a-zA-Zа-яА-ЯіїєґІЇЄҐ])\1{2,}$/i.test(trimmed)) return false;

  return true;
}

export const UNSUPPORTED_CITY_ERROR =
  "Наразі доставка здійснюється виключно в межах м. Запоріжжя. Замовлення в інші міста та передмістя тимчасово недоступні.";

export function getUnsupportedCityError(cityId: CityId = DEFAULT_CITY_ID): string {
  const city = getCityConfig(cityId);
  return `Наразі доставка здійснюється виключно в межах ${city.cityPrefixLabel}. Замовлення в інші міста та передмістя тимчасово недоступні.`;
}

const UNSUPPORTED_CITY_ZAPORIZHZHIA_REGEX =
  /(?<![а-яА-ЯіїєґІЇЄҐa-zA-Z-])(?:(?:м|місто|г|город)\.?\s*)?(київ|києві|києва|киев|киеве|киева|kyiv|kiev|львів|львові|львов|lviv|одеса|одесі|одесса|odesa|odessa|харків|харкові|харьков|kharkiv|дніпро|дніпрі|днепр|днепре|dnipro|полтава|полтаві|вінниця|вінниці|винница|житомир|суми|сумах|черкаси|чернігів|херсон|миколаїв|николаев|кропивницький|тернопіль|рівне|луцьк|ужгород|івано-франківськ|чернівці|хмельницький|кривий\s+ріг|кривой\s+рог|маріуполь|кременчук|біла\s+церква|бровари|ірпінь|буча|бориспіль|кушугум|балабине|балабино|малокатеринівка|вільнянськ|вольнянск)(?![а-яА-ЯіїєґІЇЄҐa-zA-Z-])/i;

const UNSUPPORTED_CITY_DNIPRO_REGEX =
  /(?<![а-яА-ЯіїєґІЇЄҐa-zA-Z-])(?:(?:м|місто|г|город)\.?\s*)?(київ|києві|києва|киев|киеве|киева|kyiv|kiev|львів|львові|львов|lviv|одеса|одесі|одесса|odesa|odessa|харків|харкові|харьков|kharkiv|запоріжжя|запоріжжі|запорожье|zaporizhzhia|полтава|полтаві|вінниця|вінниці|винница|житомир|суми|сумах|черкаси|чернігів|херсон|миколаїв|николаев|кропивницький|тернопіль|рівне|луцьк|ужгород|івано-франківськ|чернівці|хмельницький|кривий\s+ріг|кривой\s+рог|маріуполь|кременчук|біла\s+церква|бровари|ірпінь|буча|бориспіль|кам['’`]?янське|каменское|новомосковськ|новомосковск|підгородне|подгородное|синельникове|синельниково|павлоград)(?![а-яА-ЯіїєґІЇЄҐa-zA-Z-])/i;

/**
 * Returns true if the address explicitly references a city or suburb outside the selected city's delivery bounds.
 * Hyphen and Cyrillic boundaries prevent false positives on local streets (e.g. "вул. Київська", "пр. Дніпровський", "вул. Запорізьке шосе").
 */
export function isUnsupportedDeliveryCity(
  address: string,
  cityId: CityId = DEFAULT_CITY_ID,
): boolean {
  const trimmed = (address || "").trim();
  if (!trimmed) return false;
  if (cityId === "dnipro") {
    return UNSUPPORTED_CITY_DNIPRO_REGEX.test(trimmed);
  }
  return UNSUPPORTED_CITY_ZAPORIZHZHIA_REGEX.test(trimmed);
}

export function createCheckoutSchema(cityId: CityId = DEFAULT_CITY_ID) {
  return z.object({
    name: z
      .string()
      .min(2, "Введіть коректне ПІБ або ім'я (мінімум 2 символи)")
      .refine(isValidFullName, {
        message: "Вкажіть справжнє ПІБ або ім'я та прізвище (тільки літери, без цифр та нікнеймів)",
      }),
    phone: z
      .string()
      .transform((val) => normalizePhone(val))
      .refine(isValidUkrainianPhone, {
        message: "Неправильний або неіснуючий номер телефону (перевірте код оператора: 050, 066, 067, 068, 073, 075, 077, 093, 095-099 тощо)",
      }),
    address: z
      .string()
      .min(5, "Введіть повну адресу доставки")
      .max(300, "Адреса занадто довга (максимум 300 символів)")
      .refine((val) => !isUnsupportedDeliveryCity(val, cityId), {
        message: getUnsupportedCityError(cityId),
      }),
    comment: z.string().max(1000, "Коментар занадто довгий (максимум 1000 символів)"),
    cutlery: z.number().int().min(0).max(10),
    paymentMethod: z.enum(["balance", "cash", "plata", "bank_transfer"]),
    receiptUrl: z
      .string()
      .trim()
      .max(500, "Посилання на квитанцію занадто довге")
      .refine(
        (val) => !val || (/^https:\/\/[^\s]+$/i.test(val) && !val.includes("..")),
        "Некоректне посилання на квитанцію",
      )
      .optional(),
    sendEmailReceipt: z.boolean().optional(),
    receiptEmail: z.string().email("Неправильний формат email").optional().or(z.literal("")),
  });
}

export const checkoutSchema = createCheckoutSchema(DEFAULT_CITY_ID);

export type CheckoutSchema = z.infer<typeof checkoutSchema>;
