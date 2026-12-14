export type DeliveryTimeGroup = {
  label: string;
  slots: string[];
};

function padTwo(n: number): string {
  return String(n).padStart(2, "0");
}

function buildThirtyMinuteSlots(
  startHour: number,
  lastStartHour: number,
  lastStartMinute: number,
): string[] {
  const slots: string[] = [];
  const startTotal = startHour * 60;
  const lastStartTotal = lastStartHour * 60 + lastStartMinute;
  for (let minutes = startTotal; minutes <= lastStartTotal; minutes += 10) {
    const startH = Math.floor(minutes / 60);
    const startM = minutes % 60;
    const endTotal = minutes + 30;
    const endH = Math.floor(endTotal / 60);
    const endM = endTotal % 60;
    slots.push(`${padTwo(startH)}:${padTwo(startM)}-${padTwo(endH)}:${padTwo(endM)}`);
  }
  return slots;
}

/**
 * 30-minute delivery windows stepping every 10 minutes, grouped by period.
 * Evening starts at 16:00 (16:00-16:30, 16:10-16:40, ... up to 22:30-23:00).
 */
export const DELIVERY_TIME_GROUPS: DeliveryTimeGroup[] = [
  {
    label: "Вечір",
    slots: buildThirtyMinuteSlots(16, 22, 30),
  },
  {
    label: "Ранок",
    slots: buildThirtyMinuteSlots(6, 11, 50),
  },
  {
    label: "День",
    slots: buildThirtyMinuteSlots(12, 15, 50),
  },
];

export const ALL_DELIVERY_TIME_SLOTS: string[] = DELIVERY_TIME_GROUPS.flatMap(
  (group) => group.slots,
);
