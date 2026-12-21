import { isValidUkrainianPhone, normalizePhone } from "./phone-utils.ts";
import { isValidFullName } from "./validations.ts";

export type SubscriptionContactInput = {
  submittedName?: string | null;
  submittedPhone?: string | null;
  existingName?: string | null;
  existingPhone?: string | null;
};

export type SubscriptionContactResult =
  | {
      ok: true;
      name: string;
      phone: string;
      nameChanged: boolean;
      phoneChanged: boolean;
    }
  | {
      ok: false;
      field: "name" | "phone";
      error: string;
    };

export const SUBSCRIPTION_NAME_ERROR =
  "Вкажіть справжнє ім'я (тільки літери, без цифр та нікнеймів).";

export const SUBSCRIPTION_PHONE_ERROR =
  "Вкажіть дійсний український номер телефону (наприклад: 050, 066, 067, 068, 073, 095-099 тощо), щоб менеджер міг зв'язатися з вами.";

/**
 * Resolves and validates customer name and Ukrainian phone for a subscription purchase.
 * When a field is omitted (`undefined`), falls back to the existing profile value.
 * Placeholder phones (`telegram-user:...`, `tg_...`, `google_...`) are rejected.
 */
export function resolveSubscriptionContact(
  input: SubscriptionContactInput,
): SubscriptionContactResult {
  const existingName = (input.existingName || "").trim();
  const existingNormalizedPhone = normalizePhone(input.existingPhone || "");

  const candidateName =
    input.submittedName !== undefined
      ? (input.submittedName || "").trim()
      : existingName;

  if (!isValidFullName(candidateName)) {
    return {
      ok: false,
      field: "name",
      error: SUBSCRIPTION_NAME_ERROR,
    };
  }

  const rawPhone =
    input.submittedPhone !== undefined
      ? input.submittedPhone || ""
      : input.existingPhone || "";
  const candidatePhone = normalizePhone(rawPhone);

  if (!isValidUkrainianPhone(candidatePhone)) {
    return {
      ok: false,
      field: "phone",
      error: SUBSCRIPTION_PHONE_ERROR,
    };
  }

  return {
    ok: true,
    name: candidateName,
    phone: candidatePhone,
    nameChanged: candidateName !== existingName,
    phoneChanged: candidatePhone !== existingNormalizedPhone,
  };
}
