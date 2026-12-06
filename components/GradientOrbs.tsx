"use client";

export default function GradientOrbs() {
  return (
    <div aria-hidden="true" className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
      {/* Base mesh gradient layer underneath orbs so glow orbs remain visible in dark & light modes */}
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/70 via-slate-50 to-teal-50/70 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />

      {/* Animated gradient orbs */}
      <div className="absolute -top-36 -right-36 w-80 h-80 sm:w-96 sm:h-96 bg-emerald-400/25 dark:bg-emerald-500/15 rounded-full filter blur-3xl animate-blob" />
      <div className="absolute -bottom-36 -left-36 w-80 h-80 sm:w-96 sm:h-96 bg-teal-400/20 dark:bg-cyan-500/12 rounded-full filter blur-3xl animate-blob animation-delay-2000" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 sm:w-96 sm:h-96 bg-amber-300/20 dark:bg-indigo-500/12 rounded-full filter blur-3xl animate-blob animation-delay-4000" />

      {/* Subtle grid pattern */}
      <div
        className="absolute inset-0 opacity-[0.025] dark:opacity-[0.03]"
        style={{
          backgroundImage: `
            linear-gradient(to right, #888 1px, transparent 1px),
            linear-gradient(to bottom, #888 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }}
      />
    </div>
  );
}
