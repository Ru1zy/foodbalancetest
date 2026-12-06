"use client";

type BubbleSpec = {
  left: string;
  size: number;
  duration: string;
  delay: string;
  drift: string;
  opacity: number;
  tone: "emerald" | "teal" | "amber";
};

const BUBBLES: BubbleSpec[] = [
  { left: "6%", size: 42, duration: "19s", delay: "-4s", drift: "18px", opacity: 0.34, tone: "emerald" },
  { left: "14%", size: 22, duration: "14s", delay: "-9s", drift: "-14px", opacity: 0.38, tone: "teal" },
  { left: "23%", size: 58, duration: "24s", delay: "-13s", drift: "26px", opacity: 0.26, tone: "emerald" },
  { left: "34%", size: 28, duration: "16s", delay: "-2s", drift: "-20px", opacity: 0.34, tone: "amber" },
  { left: "44%", size: 46, duration: "21s", delay: "-11s", drift: "16px", opacity: 0.28, tone: "teal" },
  { left: "54%", size: 20, duration: "13s", delay: "-6s", drift: "-12px", opacity: 0.36, tone: "emerald" },
  { left: "63%", size: 64, duration: "26s", delay: "-17s", drift: "22px", opacity: 0.24, tone: "amber" },
  { left: "73%", size: 32, duration: "17s", delay: "-8s", drift: "-18px", opacity: 0.34, tone: "teal" },
  { left: "82%", size: 48, duration: "22s", delay: "-15s", drift: "20px", opacity: 0.28, tone: "emerald" },
  { left: "91%", size: 26, duration: "15s", delay: "-3s", drift: "-16px", opacity: 0.36, tone: "amber" },
  { left: "18%", size: 34, duration: "20s", delay: "-16s", drift: "22px", opacity: 0.28, tone: "teal" },
  { left: "68%", size: 38, duration: "18s", delay: "-12s", drift: "-24px", opacity: 0.3, tone: "emerald" },
];

const TONE_CLASSES: Record<BubbleSpec["tone"], string> = {
  emerald:
    "bg-emerald-400/30 dark:bg-emerald-400/15 border-emerald-500/40 dark:border-emerald-300/25 shadow-[0_0_24px_rgba(16,185,129,0.22)]",
  teal:
    "bg-teal-400/30 dark:bg-cyan-400/15 border-teal-500/40 dark:border-cyan-300/25 shadow-[0_0_24px_rgba(20,184,166,0.22)]",
  amber:
    "bg-amber-400/28 dark:bg-orange-400/12 border-amber-500/35 dark:border-orange-300/20 shadow-[0_0_22px_rgba(245,158,11,0.18)]",
};

/**
 * Pure CSS floating translucent bubbles rendered above the mesh backdrop
 * without canvas timers or horizontal overflow.
 */
export default function AnimatedBackground() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 -z-10 overflow-hidden pointer-events-none select-none"
    >
      {BUBBLES.map((bubble, idx) => (
        <span
          key={idx}
          className={`animate-bubble-rise absolute -bottom-24 rounded-full border backdrop-blur-[1px] ${TONE_CLASSES[bubble.tone]}`}
          style={
            {
              left: bubble.left,
              width: `${bubble.size}px`,
              height: `${bubble.size}px`,
              "--bubble-duration": bubble.duration,
              "--bubble-delay": bubble.delay,
              "--bubble-drift": bubble.drift,
              "--bubble-opacity": bubble.opacity,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
