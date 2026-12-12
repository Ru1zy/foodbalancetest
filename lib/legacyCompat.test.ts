import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import {
  detectLegacyCompat,
  LEGACY_BOOTSTRAP_SCRIPT,
  LEGACY_COMPAT_CSS_PATH,
} from "./legacyCompat.ts";

test("detects Windows 7 Chrome 109 and Firefox ESR as legacy", () => {
  const win7Chrome = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0.0.0 Safari/537.36",
  });
  assert.equal(win7Chrome.isLegacy, true);
  assert.equal(win7Chrome.osTag, "win7");
  assert.ok(win7Chrome.reasons.includes("os-win7"));
  assert.ok(win7Chrome.reasons.includes("ua-chrome-lt-111"));

  const win7FirefoxEsr = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 6.1; Win64; x64; rv:115.0) Gecko/20100101 Firefox/115.0",
  });
  assert.equal(win7FirefoxEsr.isLegacy, true);
  assert.equal(win7FirefoxEsr.osTag, "win7");
});

test("detects old browsers even on newer OS via UA or CSS feature flags", () => {
  const oldChrome = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/92.0.4515.159 Safari/537.36",
  });
  assert.equal(oldChrome.isLegacy, true);
  assert.ok(oldChrome.reasons.includes("ua-chrome-lt-111"));

  const oldSafari = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Safari/605.1.15",
  });
  assert.equal(oldSafari.isLegacy, true);
  assert.ok(oldSafari.reasons.includes("ua-safari-lt-16.4"));

  const missingOklabGradient = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36",
    supportsOklabGradient: false,
  });
  assert.equal(missingOklabGradient.isLegacy, true);
  assert.ok(missingOklabGradient.reasons.includes("no-oklab-gradient"));
});

test("leaves modern browsers untouched unless ?legacy=1 is requested", () => {
  const modernDesktop = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    hasCssSupports: true,
    supportsOklch: true,
    supportsColorMix: true,
    supportsOklabGradient: true,
    supportsIsSelector: true,
    supportsDvh: true,
    supportsLayer: true,
  });
  assert.equal(modernDesktop.isLegacy, false);
  assert.equal(modernDesktop.osTag, "modern");

  const modernIos = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
  });
  assert.equal(modernIos.isLegacy, false);

  const forcedLegacy = detectLegacyCompat({
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36",
    search: "?legacy=1",
  });
  assert.equal(forcedLegacy.isLegacy, true);
  assert.equal(forcedLegacy.osTag, "forced");

  const forcedModern = detectLegacyCompat({
    userAgent: "Mozilla/5.0 (Windows NT 6.1; Win64; x64) Chrome/109.0.0.0",
    search: "?legacy=0",
  });
  assert.equal(forcedModern.isLegacy, false);
});

test("inline bootstrap script parses as valid ES5 and toggles legacy stylesheet cleanly", () => {
  // Ensure script parses in strict ES5 context without modern syntax
  assert.doesNotThrow(() => new vm.Script(LEGACY_BOOTSTRAP_SCRIPT));

  function runScript(ua: string, search: string, supportsModernCss: boolean) {
    const attrs = new Map<string, string>();
    const appendedLinks: Array<{ rel: string; href: string }> = [];
    const el = {
      className: "h-full antialiased",
      setAttribute(k: string, v: string) {
        attrs.set(k, v);
      },
    };
    const sandbox = {
      window: {
        location: { search },
        CSS: supportsModernCss ? { supports: () => true } : undefined,
        CSSLayerBlockRule: supportsModernCss ? function () {} : undefined,
      },
      navigator: { userAgent: ua },
      document: {
        documentElement: el,
        head: {
          appendChild(node: { rel: string; href: string }) {
            appendedLinks.push(node);
          },
        },
        querySelector() {
          return null;
        },
        createElement() {
          return { setAttribute() {} };
        },
        getElementsByTagName() {
          return [];
        },
      },
    };
    vm.runInNewContext(LEGACY_BOOTSTRAP_SCRIPT, sandbox);
    return { el, attrs, appendedLinks };
  }

  const modernRun = runScript(
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0 Safari/537.36",
    "",
    true
  );
  assert.equal(modernRun.el.className.includes("legacy-browser"), false);
  assert.equal(modernRun.appendedLinks.length, 0);
  assert.equal(modernRun.attrs.get("data-os"), "modern");

  const win7Run = runScript(
    "Mozilla/5.0 (Windows NT 6.1; Win64; x64) Chrome/109.0.0.0 Safari/537.36",
    "",
    false
  );
  assert.equal(win7Run.el.className.includes("legacy-browser"), true);
  assert.equal(win7Run.attrs.get("data-os"), "win7");
  assert.equal(win7Run.attrs.get("data-legacy"), "1");
  assert.equal(win7Run.appendedLinks.length, 1);
  assert.equal(win7Run.appendedLinks[0].href, LEGACY_COMPAT_CSS_PATH);
});
