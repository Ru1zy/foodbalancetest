/**
 * PostCSS plugin that adds sRGB gradient fallbacks for Tailwind CSS v4's
 * `in oklab` gradient interpolation (`--tw-gradient-position: to ... in oklab`).
 *
 * Chromium <= 109 (Windows 7 max version) drops the entire `background-image`
 * when `in oklab` is present, causing gradient buttons, backgrounds, and
 * `bg-clip-text text-transparent` logos to disappear. Wrapping `in oklab` in
 * `@supports` preserves oklab interpolation for modern browsers while keeping
 * standard sRGB gradients working everywhere else.
 */
const IN_OKLAB_RE = /\s+in\s+(?:oklab|oklch|lab|lch)(?=\s*$|\s*,|\s*\))/gi;

module.exports = () => ({
  postcssPlugin: "postcss-gradient-fallback",
  OnceExit(root, { AtRule, Rule }) {
    const targets = [];
    root.walkDecls("--tw-gradient-position", (decl) => {
      if (IN_OKLAB_RE.test(decl.value)) {
        IN_OKLAB_RE.lastIndex = 0;
        targets.push(decl);
      }
      IN_OKLAB_RE.lastIndex = 0;
    });

    for (const decl of targets) {
      const parentRule = decl.parent;
      if (!parentRule || parentRule.type !== "rule") continue;

      const oklabValue = decl.value;
      const srgbValue = oklabValue.replace(IN_OKLAB_RE, "").trim();
      IN_OKLAB_RE.lastIndex = 0;
      if (!srgbValue || srgbValue === oklabValue) continue;

      decl.value = srgbValue;

      const supportsRule = new AtRule({
        name: "supports",
        params: "(background-image: linear-gradient(to right in oklab, red, blue))",
      });
      const overrideRule = new Rule({ selector: parentRule.selector });
      overrideRule.append({ prop: decl.prop, value: oklabValue });
      supportsRule.append(overrideRule);

      parentRule.after(supportsRule);
    }
  },
});

module.exports.postcss = true;
