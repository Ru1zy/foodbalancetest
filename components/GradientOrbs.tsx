"use client";

export default function GradientOrbs() {
  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
      {/* Base mesh gradient layer underneath orbs so glow orbs remain visible in dark & light modes */}
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-50/80 via-slate-50 to-teal-50/80 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950" />

      {/* Lightweight radial-gradient orbs without GPU blur-3xl compositing bugs on iOS Safari */}
      <div
        className="hidden dark:block absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(60% 45% at 85% 8%, rgba(16, 185, 129, 0.16) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(20, 184, 166, 0.14) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(99, 102, 241, 0.10) 0%, transparent 70%)",
        }}
      />
      <div
        className="dark:hidden absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(60% 45% at 85% 8%, rgba(52, 211, 153, 0.22) 0%, transparent 70%), radial-gradient(55% 45% at 15% 88%, rgba(45, 212, 191, 0.18) 0%, transparent 70%), radial-gradient(45% 45% at 50% 50%, rgba(251, 191, 36, 0.14) 0%, transparent 70%)",
        }}
      />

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
