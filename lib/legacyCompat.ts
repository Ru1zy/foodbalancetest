export const LEGACY_COMPAT_CSS_PATH = "/legacy-compat.css";

export interface BrowserCompatInput {
  userAgent?: string;
  search?: string;
  supportsOklch?: boolean;
  supportsColorMix?: boolean;
  supportsOklabGradient?: boolean;
  supportsIsSelector?: boolean;
  supportsDvh?: boolean;
  supportsLayer?: boolean;
  hasCssSupports?: boolean;
}

export interface BrowserCompatResult {
  isLegacy: boolean;
  osTag: "win7" | "win-legacy" | "ios-legacy" | "forced" | "modern";
  reasons: string[];
}

function parseQueryOverride(search?: string): "force-legacy" | "force-modern" | null {
  if (!search) return null;
  const query = search.startsWith("?") ? search.slice(1) : search;
  for (const part of query.split("&")) {
    const [k, v] = part.split("=");
    if (k === "legacy") {
      if (v === "1" || v === "true") return "force-legacy";
      if (v === "0" || v === "false") return "force-modern";
    }
  }
  return null;
}

/**
 * Classifies whether the current client OS or browser engine lacks Tailwind v4
 * CSS support (or runs on legacy Windows 7 / XP / Vista / 8 environments) so
 * modern devices stay completely untouched while older PCs receive standard
 * RGB gradients, unwrapped CSS layers, and native font fallbacks.
 */
export function detectLegacyCompat(input: BrowserCompatInput): BrowserCompatResult {
  const override = parseQueryOverride(input.search);
  if (override === "force-legacy") {
    return { isLegacy: true, osTag: "forced", reasons: ["query-override"] };
  }
  if (override === "force-modern") {
    return { isLegacy: false, osTag: "modern", reasons: ["query-override-off"] };
  }

  const ua = input.userAgent || "";
  const reasons: string[] = [];
  let osTag: BrowserCompatResult["osTag"] = "modern";

  // 1. OS checks
  if (/Windows NT 6\.1/i.test(ua)) {
    osTag = "win7";
    reasons.push("os-win7");
  } else if (/Windows NT (?:5\.|6\.[023])/i.test(ua)) {
    osTag = "win-legacy";
    reasons.push("os-win-legacy");
  } else {
    const iosMatch = /CPU (?:iPhone )?OS (\d+)_(\d+)/i.exec(ua);
    if (iosMatch) {
      const major = Number(iosMatch[1]);
      const minor = Number(iosMatch[2]);
      if (major < 16 || (major === 16 && minor < 4)) {
        osTag = "ios-legacy";
        reasons.push("os-ios-legacy");
      }
    }
  }

  // 2. User-Agent engine minimums for Tailwind v4 (Chrome 111+, Edge 111+, Firefox 113+, Safari 16.4+)
  if (/MSIE |Trident\//i.test(ua) || /\bEdge\/\d+/i.test(ua)) {
    reasons.push("ua-ie-or-legacy-edge");
  } else {
    const edgMatch = /\bEdg(?:A|iOS)?\/(\d+)/i.exec(ua);
    if (edgMatch && Number(edgMatch[1]) < 111) {
      reasons.push("ua-edge-lt-111");
    }

    const chromeMatch = /\b(?:Chrome|Chromium|CriOS)\/(\d+)/i.exec(ua);
    if (chromeMatch && Number(chromeMatch[1]) < 111) {
      reasons.push("ua-chrome-lt-111");
    }

    const ffMatch = /\bFirefox\/(\d+)/i.exec(ua);
    if (ffMatch && Number(ffMatch[1]) < 113) {
      reasons.push("ua-firefox-lt-113");
    }

    // Desktop Safari (exclude Chrome/CriOS/Android/Firefox/Edge wrappers)
    if (
      /\bSafari\//i.test(ua) &&
      !/\b(?:Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android)\b/i.test(ua)
    ) {
      const safariMatch = /\bVersion\/(\d+)(?:\.(\d+))?/i.exec(ua);
      if (safariMatch) {
        const sMaj = Number(safariMatch[1]);
        const sMin = Number(safariMatch[2] || "0");
        if (sMaj < 16 || (sMaj === 16 && sMin < 4)) {
          reasons.push("ua-safari-lt-16.4");
        }
      }
    }
  }

  // 3. CSS engine capability checks (authoritative check for CSS syntax gaps)
  if (input.hasCssSupports === false) {
    reasons.push("no-css-supports");
  }
  if (input.supportsOklch === false) {
    reasons.push("no-oklch");
  }
  if (input.supportsColorMix === false) {
    reasons.push("no-color-mix");
  }
  if (input.supportsOklabGradient === false) {
    reasons.push("no-oklab-gradient");
  }
  if (input.supportsIsSelector === false) {
    reasons.push("no-is-selector");
  }
  if (input.supportsDvh === false) {
    reasons.push("no-dvh");
  }
  if (input.supportsLayer === false) {
    reasons.push("no-css-layer");
  }

  return {
    isLegacy: reasons.length > 0,
    osTag,
    reasons,
  };
}

/**
 * Pure ES5 inline `<head>` bootstrap executed synchronously before first paint.
 * Leaves modern devices/browsers 100% untouched; on Windows 7 or older engines,
 * adds `.legacy-browser` and injects `/legacy-compat.css`.
 */
export const LEGACY_BOOTSTRAP_SCRIPT = `(function(){try{var d=document,el=d.documentElement,loc=window.location?window.location.search:"";if(loc.indexOf("legacy=0")!==-1||loc.indexOf("legacy=false")!==-1){el.setAttribute("data-os","modern");return}var force=loc.indexOf("legacy=1")!==-1||loc.indexOf("legacy=true")!==-1;var ua=(navigator&&navigator.userAgent)||"";var osTag="modern";var leg=force;if(force){osTag="forced"}if(/Windows NT 6\\.1/i.test(ua)){osTag="win7";leg=true}else if(/Windows NT (?:5\\.|6\\.[023])/i.test(ua)){osTag="win-legacy";leg=true}else{var im=/CPU (?:iPhone )?OS (\\d+)_(\\d+)/i.exec(ua);if(im&&(parseInt(im[1],10)<16||(parseInt(im[1],10)===16&&parseInt(im[2],10)<4))){osTag="ios-legacy";leg=true}}if(/MSIE |Trident\\//i.test(ua)||/\\bEdge\\/\\d+/i.test(ua)){leg=true}else{var em=/\\bEdg(?:A|iOS)?\\/(\\d+)/i.exec(ua);if(em&&parseInt(em[1],10)<111)leg=true;var cm=/\\b(?:Chrome|Chromium|CriOS)\\/(\\d+)/i.exec(ua);if(cm&&parseInt(cm[1],10)<111)leg=true;var fm=/\\bFirefox\\/(\\d+)/i.exec(ua);if(fm&&parseInt(fm[1],10)<113)leg=true;if(/\\bSafari\\//i.test(ua)&&!/\\b(?:Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android)\\b/i.test(ua)){var sm=/\\bVersion\\/(\\d+)(?:\\.(\\d+))?/i.exec(ua);if(sm&&(parseInt(sm[1],10)<16||(parseInt(sm[1],10)===16&&parseInt(sm[2]||"0",10)<4)))leg=true}}var C=window.CSS;if(!C||typeof C.supports!=="function"){leg=true}else{if(!C.supports("color","oklch(0.7 0.1 180)")||!C.supports("color","color-mix(in oklab, red 50%, transparent)")||!C.supports("background-image","linear-gradient(to right in oklab, #000, #fff)")||!C.supports("selector(:is(*))")||!C.supports("min-height","100dvh"))leg=true}if(typeof window.CSSLayerBlockRule==="undefined")leg=true;if(!leg){el.setAttribute("data-os",osTag);return}el.setAttribute("data-legacy","1");el.setAttribute("data-os",osTag);if((" "+el.className+" ").indexOf(" legacy-browser ")===-1){el.className=(el.className?el.className+" ":"")+"legacy-browser"}if(!d.querySelector('link[data-legacy-compat="1"]')){var l=d.createElement("link");l.rel="stylesheet";l.href="${LEGACY_COMPAT_CSS_PATH}";l.setAttribute("data-legacy-compat","1");var h=d.head||d.getElementsByTagName("head")[0];if(h)h.appendChild(l)}}catch(e){}})();`;

/**
 * Idempotent client-side fallback that applies legacy CSS/OS compatibility on
 * hydration (covering error/not-found shell routes like `__next_error__` where
 * synchronous `<head>` inline scripts in `RootLayout` may be bypassed).
 */
export function applyLegacyCompatClient(): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return;
  }

  const cssObj = window.CSS;
  const hasCssSupports = Boolean(cssObj && typeof cssObj.supports === "function");
  const result = detectLegacyCompat({
    userAgent: navigator.userAgent,
    search: window.location?.search,
    hasCssSupports,
    supportsOklch: hasCssSupports ? cssObj.supports("color", "oklch(0.7 0.1 180)") : false,
    supportsColorMix: hasCssSupports
      ? cssObj.supports("color", "color-mix(in oklab, red 50%, transparent)")
      : false,
    supportsOklabGradient: hasCssSupports
      ? cssObj.supports("background-image", "linear-gradient(to right in oklab, #000, #fff)")
      : false,
    supportsIsSelector: hasCssSupports ? cssObj.supports("selector(:is(*))") : false,
    supportsDvh: hasCssSupports ? cssObj.supports("min-height", "100dvh") : false,
    supportsLayer:
      typeof (window as unknown as { CSSLayerBlockRule?: unknown }).CSSLayerBlockRule !==
      "undefined",
  });

  const el = document.documentElement;
  el.setAttribute("data-os", result.osTag);

  if (!result.isLegacy) {
    return;
  }

  el.setAttribute("data-legacy", "1");
  el.classList.add("legacy-browser");

  if (!document.querySelector('link[data-legacy-compat="1"]')) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = LEGACY_COMPAT_CSS_PATH;
    link.setAttribute("data-legacy-compat", "1");
    document.head?.appendChild(link);
  }
}
