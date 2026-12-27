"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from "react";
import {
  ACCESSIBILITY_STORAGE_KEY,
  DEFAULT_ACCESSIBILITY_PREFS,
  isDefaultAccessibilityPrefs,
  parseAccessibilityPrefs,
  type AccessibilityPrefs,
  type FontScale,
} from "@/lib/accessibility";

const A11Y_CHANGE_EVENT = "fb-a11y-prefs-change";
const DEFAULT_SERIALIZED = JSON.stringify(DEFAULT_ACCESSIBILITY_PREFS);

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(A11Y_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(A11Y_CHANGE_EVENT, callback);
  };
}

function readSnapshot(): string {
  if (typeof window === "undefined") return DEFAULT_SERIALIZED;
  try {
    return window.localStorage.getItem(ACCESSIBILITY_STORAGE_KEY) || DEFAULT_SERIALIZED;
  } catch {
    return DEFAULT_SERIALIZED;
  }
}

function readServerSnapshot(): string {
  return DEFAULT_SERIALIZED;
}

function applyPrefsToDom(prefs: AccessibilityPrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (prefs.fontScale === "large" || prefs.fontScale === "xlarge") {
    root.setAttribute("data-font-scale", prefs.fontScale);
  } else {
    root.removeAttribute("data-font-scale");
  }

  if (prefs.highContrast) {
    root.setAttribute("data-high-contrast", "true");
  } else {
    root.removeAttribute("data-high-contrast");
  }

  if (prefs.reduceMotion) {
    root.setAttribute("data-reduce-motion", "true");
  } else {
    root.removeAttribute("data-reduce-motion");
  }
}

function writePrefs(next: AccessibilityPrefs) {
  applyPrefsToDom(next);
  if (typeof window === "undefined") return;
  try {
    if (isDefaultAccessibilityPrefs(next)) {
      window.localStorage.removeItem(ACCESSIBILITY_STORAGE_KEY);
    } else {
      window.localStorage.setItem(ACCESSIBILITY_STORAGE_KEY, JSON.stringify(next));
    }
    window.dispatchEvent(new Event(A11Y_CHANGE_EVENT));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface AccessibilityContextValue {
  prefs: AccessibilityPrefs;
  isDefault: boolean;
  setFontScale: (scale: FontScale) => void;
  toggleHighContrast: () => void;
  toggleReduceMotion: () => void;
  resetPrefs: () => void;
}

const AccessibilityContext = createContext<AccessibilityContextValue>({
  prefs: DEFAULT_ACCESSIBILITY_PREFS,
  isDefault: true,
  setFontScale: () => {},
  toggleHighContrast: () => {},
  toggleReduceMotion: () => {},
  resetPrefs: () => {},
});

export function AccessibilityProvider({ children }: { children: React.ReactNode }) {
  const serialized = useSyncExternalStore(subscribe, readSnapshot, readServerSnapshot);
  const prefs = useMemo(() => parseAccessibilityPrefs(serialized), [serialized]);
  const isDefault = useMemo(() => isDefaultAccessibilityPrefs(prefs), [prefs]);

  useEffect(() => {
    applyPrefsToDom(prefs);
  }, [prefs]);

  const setFontScale = useCallback(
    (fontScale: FontScale) => {
      writePrefs({ ...prefs, fontScale });
    },
    [prefs],
  );

  const toggleHighContrast = useCallback(() => {
    writePrefs({ ...prefs, highContrast: !prefs.highContrast });
  }, [prefs]);

  const toggleReduceMotion = useCallback(() => {
    writePrefs({ ...prefs, reduceMotion: !prefs.reduceMotion });
  }, [prefs]);

  const resetPrefs = useCallback(() => {
    writePrefs({ ...DEFAULT_ACCESSIBILITY_PREFS });
  }, []);

  const value = useMemo(
    () => ({
      prefs,
      isDefault,
      setFontScale,
      toggleHighContrast,
      toggleReduceMotion,
      resetPrefs,
    }),
    [prefs, isDefault, setFontScale, toggleHighContrast, toggleReduceMotion, resetPrefs],
  );

  return (
    <AccessibilityContext.Provider value={value}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  return useContext(AccessibilityContext);
}
