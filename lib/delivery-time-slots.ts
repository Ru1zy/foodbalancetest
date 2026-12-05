export type DeliveryTimeGroup = {
  label: string;
  slots: string[];
};

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function buildTenMinuteSlots(startHour: number, endHour: number): string[] {
  const slots: string[] = [];
  for (let minutes = startHour * 60; minutes < endHour * 60; minutes += 10) {
    const startH = Math.floor(minutes / 60);
    const startM = minutes % 60;
    const endTotal = minutes + 10;
    const endH = Math.floor(endTotal / 60);
    const endM = endTotal % 60;
    slots.push(`${padTwo(startH)}:${padTwo(startM)}-${padTwo(endH)}:${padTwo(endM)}`);
  }
  return slots;
}

/**
 * 10-minute delivery intervals grouped by period.
 * Evening starts at 16:00 (16:00-16:10, 16:10-16:20, ... up to 22:50-23:00).
 */
export const DELIVERY_TIME_GROUPS: DeliveryTimeGroup[] = [
  {
    label: "Вечір",
    slots: buildTenMinuteSlots(16, 23),
  },
  {
    label: "Ранок",
    slots: buildTenMinuteSlots(6, 12),
  },
  {
    label: "День",
    slots: buildTenMinuteSlots(12, 16),
  },
];

export const ALL_DELIVERY_TIME_SLOTS: string[] = DELIVERY_TIME_GROUPS.flatMap(
  (group) => group.slots,
);
