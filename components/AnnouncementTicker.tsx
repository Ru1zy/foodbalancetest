"use client";

import type { CSSProperties } from "react";
import { usePathname } from "next/navigation";
import {
  TICKER_SPEED_SECONDS,
  sanitizeTickerHref,
  shouldRenderAnnouncementTicker,
  type AnnouncementTickerConfig,
  type TickerTone,
} from "@/lib/announcement-ticker";

const TONE_CLASSES: Record<
  TickerTone,
  { strip: string; pill: string; dot: string }
> = {
  amber: {
    strip:
      "bg-amber-400 text-slate-950 border-amber-500/60 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400/50",
    pill: "bg-slate-950 text-amber-300 hover:bg-slate-800",
    dot: "bg-slate-950/40",
  },
  red: {
    strip:
      "bg-rose-600 text-white border-rose-700/70 dark:bg-rose-600 dark:text-white dark:border-rose-500/50",
    pill: "bg-white text-rose-700 hover:bg-rose-50",
    dot: "bg-white/50",
  },
  emerald: {
    strip:
      "bg-emerald-600 text-white border-emerald-700/70 dark:bg-emerald-600 dark:text-white dark:border-emerald-500/50",
    pill: "bg-white text-emerald-800 hover:bg-emerald-50",
    dot: "bg-white/50",
  },
  slate: {
    strip:
      "bg-slate-900 text-white border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-700",
    pill: "bg-amber-400 text-slate-950 hover:bg-amber-300",
    dot: "bg-white/40",
  },
};

function TickerItem({
  text,
  linkLabel,
  linkHref,
  tone,
  isDuplicate,
  preview,
}: {
  text: string;
  linkLabel: string;
  linkHref: string;
  tone: TickerTone;
  isDuplicate: boolean;
  preview: boolean;
}) {
  const styles = TONE_CLASSES[tone];
  const hasLink = Boolean(linkLabel && linkHref);
  const isExternal = linkHref.startsWith("https://");

  return (
    <span
      aria-hidden={isDuplicate || undefined}
      className={`inline-flex items-center gap-3 pr-6 whitespace-nowrap ${
        isDuplicate ? "fb-ticker-repeat" : ""
      }`}
    >
      <span className="text-xs sm:text-sm font-extrabold tracking-wide">
        {text}
      </span>
      {hasLink && (
        <a
          href={linkHref}
          target={isExternal ? "_blank" : undefined}
          rel={isExternal ? "noopener noreferrer" : undefined}
          tabIndex={isDuplicate ? -1 : undefined}
          onClick={preview ? (e) => e.preventDefault() : undefined}
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black transition shrink-0 ${styles.pill}`}
        >
          {linkLabel} →
        </a>
      )}
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full shrink-0 ${styles.dot}`}
      />
    </span>
  );
}

export function AnnouncementTickerView({
  config,
  preview = false,
}: {
  config: AnnouncementTickerConfig;
  preview?: boolean;
}) {
  if (!preview && !shouldRenderAnnouncementTicker(config)) {
    return null;
  }

  const displayText =
    config.text.trim() ||
    "Тут з’явиться текст вашого важливого оголошення (наприклад, графік роботи на свята)";
  const safeHref = sanitizeTickerHref(config.linkHref);
  const safeLabel = config.linkLabel.trim();
  const toneStyles = TONE_CLASSES[config.tone] ?? TONE_CLASSES.amber;
  const durationSec = TICKER_SPEED_SECONDS[config.speed] ?? 28;
  const trackStyle = {
    "--fb-ticker-duration": `${durationSec}s`,
  } as CSSProperties;

  return (
    <div
      role="region"
      aria-label="Важливе оголошення"
      className={`relative z-30 border-b py-2 ${toneStyles.strip} ${
        !config.enabled && preview ? "opacity-60" : ""
      }`}
    >
      <div className="fb-ticker-viewport">
        <div className="fb-ticker-track" style={trackStyle}>
          <div className="fb-ticker-group">
            {[0, 1, 2].map((idx) => (
              <TickerItem
                key={`a-${idx}`}
                text={displayText}
                linkLabel={safeLabel}
                linkHref={safeHref}
                tone={config.tone}
                isDuplicate={idx > 0}
                preview={preview}
              />
            ))}
          </div>
          <div className="fb-ticker-group fb-ticker-dup" aria-hidden="true">
            {[0, 1, 2].map((idx) => (
              <TickerItem
                key={`b-${idx}`}
                text={displayText}
                linkLabel={safeLabel}
                linkHref={safeHref}
                tone={config.tone}
                isDuplicate={true}
                preview={preview}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AnnouncementTicker({
  config,
}: {
  config: AnnouncementTickerConfig;
}) {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) {
    return null;
  }
  if (!shouldRenderAnnouncementTicker(config)) {
    return null;
  }
  return <AnnouncementTickerView config={config} />;
}
