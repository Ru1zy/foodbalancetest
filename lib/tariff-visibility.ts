export const HIDDEN_TARIFFS_SETTING_KEY = "hiddenTariffs";

export const SUSHKA_TARIFF_NAMES = ["Sushka XS", "Sushka S", "Sushka M"] as const;

function normalizeTariffKey(name: string): string {
  return name.trim().toLowerCase();
}

function dedupeTariffNames(names: Iterable<string>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalizeTariffKey(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result;
}

export function parseHiddenTariffNames(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeTariffNames(parsed);
  } catch {
    return [];
  }
}

export function serializeHiddenTariffNames(names: Iterable<string>): string {
  const deduped = dedupeTariffNames(names).sort((a, b) => a.localeCompare(b));
  return JSON.stringify(deduped);
}

export function isTariffHidden(
  tariffName: string,
  hiddenNames: ReadonlySet<string> | readonly string[],
): boolean {
  const target = normalizeTariffKey(tariffName);
  if (!target) return false;
  for (const name of hiddenNames) {
    if (normalizeTariffKey(name) === target) {
      return true;
    }
  }
  return false;
}

export function toggleHiddenTariffName(
  current: readonly string[],
  tariffName: string,
  hidden: boolean,
): string[] {
  const targetKey = normalizeTariffKey(tariffName);
  if (!targetKey) return dedupeTariffNames(current);

  const filtered = dedupeTariffNames(current).filter(
    (name) => normalizeTariffKey(name) !== targetKey,
  );
  if (hidden) {
    filtered.push(tariffName.trim());
  }
  return filtered.sort((a, b) => a.localeCompare(b));
}

export function toggleHiddenTariffGroup(
  current: readonly string[],
  groupNames: readonly string[],
  hidden: boolean,
): string[] {
  let next = dedupeTariffNames(current);
  for (const name of groupNames) {
    next = toggleHiddenTariffName(next, name, hidden);
  }
  return next;
}
