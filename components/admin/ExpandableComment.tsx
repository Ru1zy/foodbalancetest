"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

type ExpandableCommentProps = {
  text: string;
  prefix?: ReactNode;
  className?: string;
};

export default function ExpandableComment({
  text,
  prefix,
  className = "",
}: ExpandableCommentProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const textRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = textRef.current;
    if (!el || expanded) return;

    const measure = () => {
      setHasOverflow(el.scrollHeight > el.clientHeight + 2);
    };

    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);

  return (
    <div className={className}>
      <div
        ref={textRef}
        className={`whitespace-pre-line break-words ${expanded ? "" : "line-clamp-3"}`}
      >
        {prefix}
        {text}
      </div>
      {(hasOverflow || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          className="mt-1 inline-flex items-center text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
        >
          {expanded ? "згорнути" : "ще"}
        </button>
      )}
    </div>
  );
}
