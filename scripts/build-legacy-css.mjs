import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";
import tailwindcssPostcss from "@tailwindcss/postcss";
import { transform } from "lightningcss";
import gradientFallback from "../postcss-gradient-fallback.cjs";

const ROOT = process.cwd();
const INPUT_CSS = path.join(ROOT, "app", "globals.css");
const OUTPUT_CSS = path.join(ROOT, "public", "legacy-compat.css");

const LEGACY_TARGETS = {
  chrome: 60 << 16,
  firefox: 65 << 16,
  safari: 12 << 16,
  edge: 79 << 16,
};

const LOGICAL_EXPANSIONS = {
  inset: ["top", "right", "bottom", "left"],
  "inset-block": ["top", "bottom"],
  "inset-block-start": ["top"],
  "inset-block-end": ["bottom"],
  "inset-inline": ["left", "right"],
  "inset-inline-start": ["left"],
  "inset-inline-end": ["right"],
  "margin-block": ["margin-top", "margin-bottom"],
  "margin-block-start": ["margin-top"],
  "margin-block-end": ["margin-bottom"],
  "margin-inline": ["margin-left", "margin-right"],
  "margin-inline-start": ["margin-left"],
  "margin-inline-end": ["margin-right"],
  "padding-block": ["padding-top", "padding-bottom"],
  "padding-block-start": ["padding-top"],
  "padding-block-end": ["padding-bottom"],
  "padding-inline": ["padding-left", "padding-right"],
  "padding-inline-start": ["padding-left"],
  "padding-inline-end": ["padding-right"],
};

function splitTopLevelCommas(selector) {
  const parts = [];
  let depthParen = 0;
  let depthBracket = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const ch = selector[i];
    if (ch === "\\") {
      i++;
      continue;
    }
    if (ch === "(") depthParen++;
    else if (ch === ")" && depthParen > 0) depthParen--;
    else if (ch === "[") depthBracket++;
    else if (ch === "]" && depthBracket > 0) depthBracket--;
    else if (ch === "," && depthParen === 0 && depthBracket === 0) {
      parts.push(selector.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(selector.slice(start));
  return parts;
}

function unwrapWhere(input) {
  let s = input;
  while (s.includes(":where(")) {
    const idx = s.indexOf(":where(");
    let depth = 0;
    let end = -1;
    for (let i = idx + 6; i < s.length; i++) {
      if (s[i] === "\\") {
        i++;
        continue;
      }
      if (s[i] === "(") depth++;
      else if (s[i] === ")") {
        depth--;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end === -1) break;
    const inner = s.slice(idx + 7, end);
    s = s.slice(0, idx) + inner + s.slice(end + 1);
  }
  return s;
}

function transformLegacySelector(selector) {
  return splitTopLevelCommas(selector)
    .map((part) => {
      let s = part.trim();
      if (!s) return "";

      if (s.includes("::backdrop")) {
        s = s.replace(/::backdrop/g, "").trim();
      }
      if (!s) return "";

      // Drop RTL-only `:is(:lang(ae),...)` variants (app uses Ukrainian/Cyrillic LTR)
      if (s.includes(":lang(ae)")) {
        if (s.includes(":not(:is(:lang(")) {
          s = s.replace(/:not\(:is\(:lang\([^)]+\)(?:\s*,\s*:lang\([^)]+\))*\)\)/g, "");
        } else {
          return "";
        }
      }

      // Expand button/input reset selector
      if (/^input:where\(\s*\[type=button\]/i.test(s)) {
        return "input[type=button],input[type=reset],input[type=submit]";
      }

      // Clean hidden=until-found attribute selector
      if (s.includes("hidden=until-found")) {
        s = "[hidden]";
      }

      // Expand select optgroup reset cleanly without :is/:where
      if (/:where\(select:is\(\[multiple\]/i.test(s)) {
        const tail = s.replace(/^:where\(select:is\(\[multiple\]\s*,\s*\[size\]\)\)/i, "");
        return `select[multiple]${tail},select[size]${tail}`;
      }

      // Expand group / peer patterns with :is(:where(...)) (non-greedy prefix!)
      s = s.replace(
        /^(.+?):is\(:where\(([^)]+)\):is\(\[open\]\s*,\s*:popover-open\s*,\s*:open\)\s+\*\)(.*)$/,
        (_m, cls, groupSel, tail) => `${groupSel}[open] ${cls}${tail}`
      );
      s = s.replace(
        /^(.+?):is\(:where\(([^)]+)\)(:[^)\s]+)\s+\*\)(.*)$/,
        (_m, cls, groupSel, pseudo, tail) => `${groupSel}${pseudo} ${cls}${tail}`
      );
      s = s.replace(
        /^(.+?):is\(:where\(([^)]+)\)(:[^~]+)~(?:\s*)\*\)(.*)$/,
        (_m, cls, peerSel, pseudo, tail) => `${peerSel}${pseudo} ~ ${cls}${tail}`
      );

      // Convert `:where(.dark\:divide-slate-800:is(.dark *)>:not(:last-child))` and `.dark\:...:is(.dark *)`
      s = s.replace(
        /^:where\(([^)]*):is\(\.dark \*\)(>[^)]+)\)$/,
        (_m, cls, childSel) => `.dark ${cls}${childSel}`
      );
      s = s.replace(
        /^(.+?):is\(\.dark \*\)(.*)$/,
        (_m, cls, tail) => `.dark ${cls}${tail}, .dark${cls}${tail}`
      );

      s = s.replace(/abbr:where\(\[title\]\)/g, "abbr[title]");

      // Unwrap any remaining :where(...) cleanly (including nested parens like :not(:last-child))
      s = unwrapWhere(s);

      return s;
    })
    .filter(Boolean)
    .join(",");
}

function normalizePercentScale(value) {
  const trimmed = value.trim();
  if (trimmed.endsWith("%")) {
    const num = Number(trimmed.slice(0, -1));
    if (!Number.isNaN(num)) {
      return String(num / 100);
    }
  }
  return trimmed;
}

function legacyAstPlugin() {
  return {
    postcssPlugin: "legacy-ast-compat",
    Once(root, { Declaration }) {
      // 1. Collect and remove @property + modern-color @supports gates (collect first to avoid skip bugs!)
      const atRulesToRemove = [];
      root.walkAtRules((atRule) => {
        if (atRule.name === "property") {
          atRulesToRemove.push(atRule);
        } else if (
          atRule.name === "supports" &&
          /color-mix\(|lab\(|oklab|oklch|display-p3/i.test(atRule.params)
        ) {
          atRulesToRemove.push(atRule);
        }
      });
      for (const node of atRulesToRemove) {
        node.remove();
      }

      // 2. Collect and unwrap @supports (-webkit-hyphens / -moz-orient) then @layer blocks in document order
      let hasLayers = true;
      while (hasLayers) {
        hasLayers = false;
        const layers = [];
        root.walkAtRules("layer", (atRule) => {
          layers.push(atRule);
        });
        if (layers.length > 0) {
          hasLayers = true;
          for (const atRule of layers) {
            if (!atRule.nodes || atRule.nodes.length === 0) {
              atRule.remove();
              continue;
            }
            const innerSupports = [];
            atRule.walkAtRules("supports", (inner) => {
              if (/-webkit-hyphens|-moz-orient/.test(inner.params)) {
                innerSupports.push(inner);
              }
            });
            for (const inner of innerSupports) {
              inner.replaceWith(inner.nodes || []);
            }
            atRule.replaceWith(atRule.nodes);
          }
        }
      }

      // 3. Unwrap @media (hover: hover) so hover works reliably across legacy mouse browsers
      const hoverMedias = [];
      root.walkAtRules("media", (atRule) => {
        if (/\bhover\s*:\s*hover\b/i.test(atRule.params)) {
          hoverMedias.push(atRule);
        }
      });
      for (const m of hoverMedias) {
        m.replaceWith(m.nodes || []);
      }

      // 4. Normalize selectors & declarations inside rules
      const rules = [];
      root.walkRules((rule) => {
        rules.push(rule);
      });

      for (const rule of rules) {
        if (rule.selector.includes("::file-selector-button")) {
          const cleaned = rule.selector
            .split(",")
            .map((p) => p.trim())
            .filter((p) => p && !p.includes("::file-selector-button"));
          if (cleaned.length === 0) {
            rule.remove();
            continue;
          }
          rule.selector = cleaned.join(",");
        }

        rule.selector = transformLegacySelector(rule.selector);
        if (!rule.selector) {
          rule.remove();
          continue;
        }

        if (
          rule.selector === "*,:before,:after" ||
          rule.selector === "*, :before, :after"
        ) {
          rule.append(
            new Declaration({ prop: "--tw-legacy-rotate", value: "0deg" })
          );
        }

        let needsTransformFallback = false;
        let hasRotateDecl = null;

        const decls = [];
        rule.walkDecls((decl) => {
          decls.push(decl);
        });

        for (const decl of decls) {
          if (
            decl.prop === "--tw-gradient-position" &&
            /\s+in\s+(?:oklab|oklch|lab|lch|hsl|hwb)\b/i.test(decl.value)
          ) {
            decl.value = decl.value
              .replace(/\s+in\s+(?:oklab|oklch|lab|lch|hsl|hwb).*$/i, "")
              .trim();
          }

          // Expand CSS logical properties to universal top/right/bottom/left
          if (Object.prototype.hasOwnProperty.call(LOGICAL_EXPANSIONS, decl.prop)) {
            const physicalProps = LOGICAL_EXPANSIONS[decl.prop];
            for (const physical of physicalProps) {
              decl.cloneBefore({ prop: physical, value: decl.value });
            }
            decl.remove();
            continue;
          }

          if (decl.prop === "--tw-scale-x" || decl.prop === "--tw-scale-y") {
            decl.value = normalizePercentScale(decl.value);
          }

          if (decl.prop === "translate" || decl.prop === "scale") {
            needsTransformFallback = true;
            decl.remove();
          } else if (decl.prop === "rotate") {
            hasRotateDecl = decl.value;
            needsTransformFallback = true;
            decl.remove();
          } else if (
            (decl.prop === "min-height" ||
              decl.prop === "height" ||
              decl.prop === "max-height") &&
            /\d+dvh\b/.test(decl.value)
          ) {
            decl.value = decl.value.replace(/(\d+(?:\.\d+)?)dvh\b/g, "$1vh");
          }
        }

        if (hasRotateDecl !== null) {
          rule.append(
            new Declaration({ prop: "--tw-legacy-rotate", value: hasRotateDecl })
          );
        }
        if (needsTransformFallback) {
          rule.append(
            new Declaration({
              prop: "transform",
              value:
                "translate(var(--tw-translate-x, 0), var(--tw-translate-y, 0)) rotate(var(--tw-legacy-rotate, 0deg)) scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))",
            })
          );
        }

        if (!rule.nodes || rule.nodes.length === 0) {
          rule.remove();
        }
      }
    },
  };
}

legacyAstPlugin.postcss = true;

const LEGACY_OVERRIDES_CSS = `
/* Windows 7 & Legacy Browser Typography, Gradient-Text & Surface Overrides */
html.legacy-browser,
html.legacy-browser body,
html.legacy-browser .font-sans,
html.legacy-browser button,
html.legacy-browser input,
html.legacy-browser select,
html.legacy-browser textarea {
  font-family: "Segoe UI", "Trebuchet MS", -apple-system, BlinkMacSystemFont, Tahoma, Arial, Helvetica, sans-serif !important;
}

html.legacy-browser .font-black,
html.legacy-browser .font-extrabold {
  font-weight: 700 !important;
}

html.legacy-browser .glass-panel {
  background: rgba(255, 255, 255, 0.94);
}

html.legacy-browser.dark .glass-panel {
  background: rgba(15, 23, 42, 0.94);
}

html.legacy-browser .animate-bubble-rise,
html.legacy-browser .cursor-spotlight {
  display: none !important;
}

@supports not (-webkit-background-clip: text) {
  html.legacy-browser .bg-clip-text.text-transparent {
    color: #059669 !important;
    background-image: none !important;
  }
  html.legacy-browser .bg-clip-text.text-transparent.from-orange-400,
  html.legacy-browser .bg-clip-text.text-transparent.to-orange-600 {
    color: #ea580c !important;
  }
}
`;

async function main() {
  const inputCss = fs.readFileSync(INPUT_CSS, "utf8");

  const twResult = await postcss([
    tailwindcssPostcss({ optimize: true }),
    gradientFallback(),
  ]).process(inputCss, { from: INPUT_CSS });

  const unwrappedResult = await postcss([legacyAstPlugin()]).process(
    twResult.css,
    { from: INPUT_CSS }
  );

  const combined = `${unwrappedResult.css}\n${LEGACY_OVERRIDES_CSS}`;
  const downleveled = transform({
    filename: "legacy-compat.css",
    code: Buffer.from(combined, "utf8"),
    minify: true,
    targets: LEGACY_TARGETS,
  });

  // Final cleanup pass in case LightningCSS emitted @supports (color: lab/display-p3)
  const finalRoot = postcss.parse(downleveled.code.toString("utf8"));
  const postSupports = [];
  finalRoot.walkAtRules("supports", (atRule) => {
    if (/color-mix\(|lab\(|oklab|oklch|display-p3/i.test(atRule.params)) {
      postSupports.push(atRule);
    }
  });
  for (const node of postSupports) {
    node.remove();
  }
  const finalCss = finalRoot.toString();

  fs.mkdirSync(path.dirname(OUTPUT_CSS), { recursive: true });
  fs.writeFileSync(OUTPUT_CSS, finalCss, "utf8");

  console.log(
    `Built legacy-compat.css (${Math.round(finalCss.length / 1024)} KB) — in oklab: ${
      finalCss.split("in oklab").length - 1
    }, lab(: ${finalCss.split("lab(").length - 1}, :where(: ${
      finalCss.split(":where(").length - 1
    }, :is(.dark *): ${finalCss.split(":is(.dark *)").length - 1}, @layer: ${
      finalCss.split("@layer").length - 1
    }`
  );
}

main().catch((err) => {
  console.error("Failed to build legacy-compat.css:", err);
  process.exit(1);
});
