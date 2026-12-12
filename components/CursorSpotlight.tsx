"use client";

import { useEffect, useRef } from "react";

/**
 * Lightweight ambient pointer spotlight layered with the mesh backdrop:
 * - Desktop (`hover: hover` + `pointer: fine`): smoothly follows the cursor via rAF + CSS vars.
 * - Touchscreens: triggers a quick subtle tap glow under the finger that fades out in ~0.5s.
 * - Automatically disabled for `prefers-reduced-motion` and Windows 7 (`html.legacy-browser`).
 */
export default function CursorSpotlight() {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = overlayRef.current;
    if (!el || typeof window === "undefined") return;

    const root = document.documentElement;
    if (
      root.classList.contains("legacy-browser") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const supportsHoverPointer = window.matchMedia(
      "(hover: hover) and (pointer: fine)",
    ).matches;

    let rafId: number | null = null;
    let fadeTimer: ReturnType<typeof setTimeout> | null = null;
    let lastX = -999;
    let lastY = -999;

    const applySpot = (x: number, y: number, sizePx: number, opacity: string) => {
      el.style.setProperty("--spot-x", `${x}px`);
      el.style.setProperty("--spot-y", `${y}px`);
      el.style.setProperty("--spot-size", `${sizePx}px`);
      el.style.opacity = opacity;
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      lastX = Math.round(e.clientX);
      lastY = Math.round(e.clientY);
      if (rafId != null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        applySpot(lastX, lastY, 560, "1");
      });
    };

    const handlePointerLeave = () => {
      if (rafId != null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      el.style.opacity = "0";
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      if (fadeTimer) {
        clearTimeout(fadeTimer);
        fadeTimer = null;
      }
      applySpot(Math.round(e.clientX), Math.round(e.clientY), 280, "0.95");
      fadeTimer = setTimeout(() => {
        el.style.opacity = "0";
        fadeTimer = null;
      }, 160);
    };

    if (supportsHoverPointer) {
      window.addEventListener("pointermove", handlePointerMove, { passive: true });
      document.addEventListener("pointerleave", handlePointerLeave, { passive: true });
      window.addEventListener("blur", handlePointerLeave, { passive: true });
    }

    window.addEventListener("pointerdown", handlePointerDown, { passive: true });

    return () => {
      if (supportsHoverPointer) {
        window.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("pointerleave", handlePointerLeave);
        window.removeEventListener("blur", handlePointerLeave);
      }
      window.removeEventListener("pointerdown", handlePointerDown);
      if (rafId != null) window.cancelAnimationFrame(rafId);
      if (fadeTimer) clearTimeout(fadeTimer);
    };
  }, []);

  return (
    <div
      ref={overlayRef}
      aria-hidden="true"
      className="cursor-spotlight fixed inset-0 z-0 pointer-events-none select-none opacity-0 transition-opacity duration-500 ease-out"
    />
  );
}
