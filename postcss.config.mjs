import gradientFallback from "./postcss-gradient-fallback.cjs";

const config = {
  plugins: ["@tailwindcss/postcss", [gradientFallback, {}]],
};

export default config;
