export type PopoverRect = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

export type ClampPopoverOptions = {
  anchorRect: PopoverRect;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  placement?: "down" | "up";
  align?: "left" | "right";
  margin?: number;
  gap?: number;
};

export type ClampedPopoverCoords = {
  top: number;
  left: number;
  maxHeight: number;
};

const MIN_POPOVER_MAX_HEIGHT = 120;

export function clampPopoverCoords({
  anchorRect,
  menuWidth,
  menuHeight,
  viewportWidth,
  viewportHeight,
  placement = "down",
  align = "right",
  margin = 12,
  gap = 8,
}: ClampPopoverOptions): ClampedPopoverCoords {
  const safeViewportW = Math.max(0, viewportWidth);
  const safeViewportH = Math.max(0, viewportHeight);
  const maxAllowedWidth = Math.max(0, safeViewportW - margin * 2);
  const effectiveWidth = Math.min(Math.max(0, menuWidth), maxAllowedWidth);

  const idealLeft =
    align === "right" ? anchorRect.right - effectiveWidth : anchorRect.left;
  const maxLeft = Math.max(margin, safeViewportW - margin - effectiveWidth);
  const left = Math.round(Math.min(Math.max(idealLeft, margin), maxLeft));

  if (placement === "up") {
    const spaceAbove = anchorRect.top - gap - margin;
    const spaceBelow = safeViewportH - anchorRect.bottom - gap - margin;

    if (spaceAbove < MIN_POPOVER_MAX_HEIGHT && spaceBelow > spaceAbove) {
      const top = Math.round(Math.max(margin, anchorRect.bottom + gap));
      const maxHeight = Math.round(
        Math.max(MIN_POPOVER_MAX_HEIGHT, safeViewportH - top - margin),
      );
      return { top, left, maxHeight };
    }

    const maxHeight = Math.round(Math.max(MIN_POPOVER_MAX_HEIGHT, spaceAbove));
    const renderedHeight = Math.min(Math.max(0, menuHeight), maxHeight);
    const top = Math.round(
      Math.max(margin, anchorRect.top - gap - renderedHeight),
    );
    return { top, left, maxHeight };
  }

  const top = Math.round(Math.max(margin, anchorRect.bottom + gap));
  const maxHeight = Math.round(
    Math.max(MIN_POPOVER_MAX_HEIGHT, safeViewportH - top - margin),
  );
  return { top, left, maxHeight };
}
