import { isTelegramPlaceholderPhone } from "./telegram-phone.ts";

export type MergeableUserFields = {
  id: string;
  phone: string;
  name: string;
  chatId: string | null;
  email: string | null;
  googleId: string | null;
  avatarUrl: string | null;
  address: string | null;
  defaultPackage: string | null;
  defaultCutlery: string | null;
  notes: string | null;
  trialUsed: boolean;
};

export type ComputedMergedProfile = {
  phone: string;
  name: string;
  chatId: string | null;
  email: string | null;
  googleId: string | null;
  avatarUrl: string | null;
  address: string | null;
  defaultPackage: string | null;
  defaultCutlery: string | null;
  notes: string | null;
  trialUsed: boolean;
};

const GENERIC_NAMES = new Set([
  "",
  "telegram user",
  "google user",
  "клієнт",
  "користувач",
]);

export function isPlaceholderPhone(phone?: string | null): boolean {
  if (!phone) return true;
  return isTelegramPlaceholderPhone(phone) || phone.startsWith("google_");
}

export function isGenericDisplayName(name?: string | null): boolean {
  const clean = (name || "").trim().toLowerCase();
  return GENERIC_NAMES.has(clean);
}

function mergeNotes(primary: string | null, secondary: string | null): string | null {
  const a = (primary || "").trim();
  const b = (secondary || "").trim();
  if (!a) return b || null;
  if (!b || a === b || a.includes(b)) return a;
  if (b.includes(a)) return b;
  return `${a}\n${b}`.slice(0, 1000);
}

function chooseMergedName(
  keep: MergeableUserFields,
  absorb: MergeableUserFields,
  preferSourceNameIfTargetHasPlaceholderPhone: boolean,
): string {
  const keepName = (keep.name || "").trim();
  const absorbName = (absorb.name || "").trim();

  if (isGenericDisplayName(keepName) && !isGenericDisplayName(absorbName)) {
    return absorbName;
  }

  // When merging a guest profile (which has a real phone & full ПІБ) into a
  // brand-new Telegram shell (which only has the Telegram first name like "Katya"),
  // prefer the guest's saved ПІБ so deliveries keep the real full name.
  if (
    preferSourceNameIfTargetHasPlaceholderPhone &&
    isPlaceholderPhone(keep.phone) &&
    !isPlaceholderPhone(absorb.phone) &&
    !isGenericDisplayName(absorbName)
  ) {
    return absorbName;
  }

  return keepName || absorbName || "Клієнт";
}

/**
 * Pure computation of the resulting profile when `absorb` is merged into `keep`.
 * Shared by server transactions and the admin UI preview so both always agree.
 */
export function computeMergedUserProfile(
  keep: MergeableUserFields,
  absorb: MergeableUserFields,
  options?: { preferSourceNameIfTargetHasPlaceholderPhone?: boolean },
): ComputedMergedProfile {
  const keepHasRealPhone = !isPlaceholderPhone(keep.phone);
  const absorbHasRealPhone = !isPlaceholderPhone(absorb.phone);

  const phone = keepHasRealPhone
    ? keep.phone
    : absorbHasRealPhone
      ? absorb.phone
      : keep.phone;

  const name = chooseMergedName(
    keep,
    absorb,
    Boolean(options?.preferSourceNameIfTargetHasPlaceholderPhone),
  );

  // Keep email + googleId together as a coherent pair from the same owner when possible.
  const keepHasGoogle = Boolean(keep.googleId || keep.email);
  const email = keepHasGoogle ? keep.email : absorb.email;
  const googleId = keepHasGoogle ? keep.googleId : absorb.googleId;

  return {
    phone,
    name,
    chatId: keep.chatId || absorb.chatId || null,
    email: email || null,
    googleId: googleId || null,
    avatarUrl: keep.avatarUrl || absorb.avatarUrl || null,
    address: keep.address || absorb.address || null,
    defaultPackage: keep.defaultPackage || absorb.defaultPackage || null,
    defaultCutlery: keep.defaultCutlery || absorb.defaultCutlery || null,
    notes: mergeNotes(keep.notes, absorb.notes),
    trialUsed: Boolean(keep.trialUsed || absorb.trialUsed),
  };
}
