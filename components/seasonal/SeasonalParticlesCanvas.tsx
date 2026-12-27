"use client";

import { useEffect, useRef } from "react";
import type { ParticleIntensity, SeasonalThemeId } from "@/lib/seasonal-theme";
import { useSeasonalTheme } from "./SeasonalThemeContext";
import { useAccessibility } from "@/components/AccessibilityContext";

interface Particle {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  angle: number;
  spin: number;
  alpha: number;
  kind: "flake" | "dot" | "petal" | "leaf" | "spark";
  color: string;
}

const DESKTOP_COUNTS: Record<ParticleIntensity, number> = {
  light: 20,
  medium: 36,
  festive: 56,
};

const MOBILE_COUNTS: Record<ParticleIntensity, number> = {
  light: 12,
  medium: 20,
  festive: 30,
};

const EASTER_COLORS = ["#f9a8d4", "#fde68a", "#a7f3d0", "#ddd6fe"];
const HALLOWEEN_LEAF_COLORS = ["#ea580c", "#f59e0b", "#d97706"];
const HALLOWEEN_SPARK_COLORS = ["#a855f7", "#fbbf24"];

function createParticle(
  theme: Exclude<SeasonalThemeId, "default">,
  width: number,
  height: number,
  randomY: boolean,
): Particle {
  const baseY = randomY ? Math.random() * height : -18 - Math.random() * 60;

  if (theme === "christmas") {
    const isFlake = Math.random() < 0.42;
    return {
      x: Math.random() * width,
      y: baseY,
      size: isFlake ? 4.5 + Math.random() * 4.5 : 1.8 + Math.random() * 3.1,
      speedY: 18 + Math.random() * 28,
      driftAmp: 12 + Math.random() * 24,
      driftSpeed: 0.45 + Math.random() * 0.65,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.9,
      alpha: isFlake ? 0.55 + Math.random() * 0.35 : 0.45 + Math.random() * 0.4,
      kind: isFlake ? "flake" : "dot",
      color: "",
    };
  }

  if (theme === "easter") {
    return {
      x: Math.random() * width,
      y: baseY,
      size: 4 + Math.random() * 5,
      speedY: 16 + Math.random() * 24,
      driftAmp: 18 + Math.random() * 30,
      driftSpeed: 0.6 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 1.4,
      alpha: 0.55 + Math.random() * 0.3,
      kind: "petal",
      color: EASTER_COLORS[Math.floor(Math.random() * EASTER_COLORS.length)],
    };
  }

  // Halloween: falling autumn leaves + subtle glowing sparks
  const isSpark = Math.random() < 0.3;
  return {
    x: Math.random() * width,
    y: baseY,
    size: isSpark ? 2 + Math.random() * 2.4 : 6 + Math.random() * 5.5,
    speedY: isSpark ? 14 + Math.random() * 18 : 20 + Math.random() * 26,
    driftAmp: isSpark ? 10 + Math.random() * 14 : 22 + Math.random() * 30,
    driftSpeed: 0.5 + Math.random() * 0.8,
    phase: Math.random() * Math.PI * 2,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 1.6,
    alpha: isSpark ? 0.65 + Math.random() * 0.3 : 0.5 + Math.random() * 0.35,
    kind: isSpark ? "spark" : "leaf",
    color: isSpark
      ? HALLOWEEN_SPARK_COLORS[Math.floor(Math.random() * HALLOWEEN_SPARK_COLORS.length)]
      : HALLOWEEN_LEAF_COLORS[Math.floor(Math.random() * HALLOWEEN_LEAF_COLORS.length)],
  };
}

function drawSnowflake(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(0, 0);
    ctx.lineTo(cos * size, sin * size);
    const branchStart = size * 0.58;
    const branchLen = size * 0.32;
    const bx = cos * branchStart;
    const by = sin * branchStart;
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a + 0.55) * branchLen, by + Math.sin(a + 0.55) * branchLen);
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(a - 0.55) * branchLen, by + Math.sin(a - 0.55) * branchLen);
  }
  ctx.stroke();
}

/**
 * Single ultra-lightweight vector canvas overlay for falling seasonal particles.
 * Capped DPR, responsive particle counts, auto-pauses when tab is hidden.
 */
export default function SeasonalParticlesCanvas() {
  const { config, effectsEnabled } = useSeasonalTheme();
  const { prefs } = useAccessibility();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const activeTheme =
    config.theme !== "default" &&
    config.particlesEnabled &&
    effectsEnabled &&
    !prefs.reduceMotion
      ? config.theme
      : null;

  useEffect(() => {
    if (!activeTheme) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = 1;
    let height = 1;
    let dpr = 1;
    let particles: Particle[] = [];
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    const measureViewport = () => ({
      width: Math.max(1, Math.round(canvas.offsetWidth || window.innerWidth)),
      height: Math.max(1, Math.round(canvas.offsetHeight || window.innerHeight)),
      dpr: Math.min(window.devicePixelRatio || 1, 1.5),
    });

    const getTargetCount = (w: number) =>
      w < 640
        ? MOBILE_COUNTS[config.particleIntensity]
        : DESKTOP_COUNTS[config.particleIntensity];

    const applyCanvasBuffer = (w: number, h: number, nextDpr: number) => {
      canvas.width = Math.max(1, Math.floor(w * nextDpr));
      canvas.height = Math.max(1, Math.floor(h * nextDpr));
      ctx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);
    };

    const renderFrame = (dt: number) => {
      if (dt > 0) {
        elapsed += dt;
      }

      ctx.clearRect(0, 0, width, height);
      const isDark = document.documentElement.classList.contains("dark");

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (dt > 0) {
          p.y += p.speedY * dt;
          p.angle += p.spin * dt;
        }
        const drawX = p.x + Math.sin(elapsed * p.driftSpeed + p.phase) * p.driftAmp;

        if (p.y > height + 24) {
          particles[i] = createParticle(activeTheme, width, height, false);
          continue;
        }

        ctx.save();
        ctx.translate(drawX, p.y);
        ctx.rotate(p.angle);
        ctx.globalAlpha = p.alpha;

        if (p.kind === "flake") {
          // Icy-blue edge in light mode so snow stays visible against light cards/backgrounds.
          ctx.strokeStyle = isDark ? "#f0f9ff" : "#7dd3fc";
          ctx.lineWidth = isDark ? 1.15 : 1.3;
          drawSnowflake(ctx, p.size);
        } else if (p.kind === "dot") {
          ctx.fillStyle = isDark ? "#ffffff" : "#93c5fd";
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "petal") {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.9, p.size * 0.5, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.kind === "leaf") {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.moveTo(0, -p.size);
          ctx.quadraticCurveTo(p.size * 0.85, -p.size * 0.15, 0, p.size);
          ctx.quadraticCurveTo(-p.size * 0.85, -p.size * 0.15, 0, -p.size);
          ctx.fill();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    };

    const init = () => {
      const next = measureViewport();
      width = next.width;
      height = next.height;
      dpr = next.dpr;
      applyCanvasBuffer(width, height, dpr);
      particles = Array.from({ length: getTargetCount(width) }, () =>
        createParticle(activeTheme, width, height, true),
      );
      renderFrame(0);
    };

    const handleResize = () => {
      const { width: nextWidth, height: nextHeight, dpr: nextDpr } = measureViewport();

      // Ignore mobile browser address-bar hide/show height jitter.
      if (nextWidth === width && nextDpr === dpr && Math.abs(nextHeight - height) < 160) {
        return;
      }

      const prevWidth = width;
      width = nextWidth;
      height = nextHeight;
      dpr = nextDpr;
      applyCanvasBuffer(width, height, dpr);

      // Preserve existing particles instead of resetting them all on resize.
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x = prevWidth > 0 ? (p.x / prevWidth) * width : p.x;
        if (p.y > height + 24) {
          p.y = p.y % Math.max(1, height);
        }
      }

      const targetCount = getTargetCount(width);
      if (particles.length < targetCount) {
        const missing = targetCount - particles.length;
        for (let i = 0; i < missing; i++) {
          particles.push(createParticle(activeTheme, width, height, true));
        }
      } else if (particles.length > targetCount) {
        particles.length = targetCount;
      }

      renderFrame(0);
    };

    const drawFrame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      renderFrame(dt);
      rafId = window.requestAnimationFrame(drawFrame);
    };

    const startLoop = () => {
      if (rafId || document.hidden) return;
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(drawFrame);
    };

    const stopLoop = () => {
      if (!rafId) return;
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const handleVisibility = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    init();
    startLoop();
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      stopLoop();
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [activeTheme, config.particleIntensity]);

  if (!activeTheme) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed-viewport-layer pointer-events-none z-30 select-none"
    />
  );
}
