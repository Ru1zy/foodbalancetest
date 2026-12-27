export const ACCESSIBILITY_STORAGE_KEY = "fb_a11y_prefs_v1";

export type FontScale = "normal" | "large" | "xlarge";

export interface AccessibilityPrefs {
  fontScale: FontScale;
  highContrast: boolean;
  reduceMotion: boolean;
}

export const DEFAULT_ACCESSIBILITY_PREFS: AccessibilityPrefs = {
  fontScale: "normal",
  highContrast: false,
  reduceMotion: false,
};

export const FONT_SCALE_OPTIONS: ReadonlyArray<{
  id: FontScale;
  shortLabel: string;
  pctLabel: string;
  ariaLabel: string;
}> = [
  {
    id: "normal",
    shortLabel: "А",
    pctLabel: "100%",
    ariaLabel: "Звичайний розмір шрифту (100%)",
  },
  {
    id: "large",
    shortLabel: "А+",
    pctLabel: "112%",
    ariaLabel: "Збільшений розмір шрифту (112%)",
  },
  {
    id: "xlarge",
    shortLabel: "А++",
    pctLabel: "125%",
    ariaLabel: "Великий розмір шрифту (125%)",
  },
];

const VALID_SCALES = new Set<FontScale>(["normal", "large", "xlarge"]);

export function sanitizeAccessibilityPrefs(raw: unknown): AccessibilityPrefs {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_ACCESSIBILITY_PREFS };
  }
  const rec = raw as Record<string, unknown>;
  const fontScale: FontScale =
    typeof rec.fontScale === "string" && VALID_SCALES.has(rec.fontScale as FontScale)
      ? (rec.fontScale as FontScale)
      : "normal";

  return {
    fontScale,
    highContrast: Boolean(rec.highContrast),
    reduceMotion: Boolean(rec.reduceMotion),
  };
}

export function parseAccessibilityPrefs(rawJson: string | null | undefined): AccessibilityPrefs {
  if (!rawJson || !rawJson.trim()) {
    return { ...DEFAULT_ACCESSIBILITY_PREFS };
  }
  try {
    return sanitizeAccessibilityPrefs(JSON.parse(rawJson));
  } catch {
    return { ...DEFAULT_ACCESSIBILITY_PREFS };
  }
}

export function isDefaultAccessibilityPrefs(prefs: AccessibilityPrefs): boolean {
  return (
    prefs.fontScale === "normal" &&
    !prefs.highContrast &&
    !prefs.reduceMotion
  );
}

/**
 * Tiny pre-hydration script placed in <head> so saved font-scale, high-contrast,
 * and reduced-motion preferences apply before the first paint (zero flash).
 */
export const ACCESSIBILITY_BOOTSTRAP_SCRIPT = `(function(){try{var raw=localStorage.getItem(${JSON.stringify(
  ACCESSIBILITY_STORAGE_KEY,
)});if(!raw)return;var p=JSON.parse(raw);var el=document.documentElement;if(p&&typeof p==="object"){if(p.fontScale==="large"||p.fontScale==="xlarge"){el.setAttribute("data-font-scale",p.fontScale);}if(p.highContrast){el.setAttribute("data-high-contrast","true");}if(p.reduceMotion){el.setAttribute("data-reduce-motion","true");}}}catch(e){}})();`;
