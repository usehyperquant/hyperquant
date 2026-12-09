"use client";

import { useEffect, useRef } from "react";

/*
 * Hero background (M1): five coral bands at -38°, drawn with an ordered dot dither so they read as print, drifting at a
 * quarter of the scroll speed and breathing sideways over 40 s. Paused off-screen and in a hidden tab; one static frame
 * under prefers-reduced-motion. Without JavaScript the CSS fallback behind it shows the same bands.
 */
const BANDS = [
  { x: 0.18, w: 0.075, a: 0.85 },
  { x: 0.33, w: 0.05, a: 0.5 },
  { x: 0.47, w: 0.09, a: 0.75 },
  { x: 0.63, w: 0.045, a: 0.4 },
  { x: 0.76, w: 0.07, a: 0.65 },
];
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

export function Bands() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    const cell = 4;
    const tan = Math.tan((38 * Math.PI) / 180);

    const draw = (t: number) => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const drift = reduced ? 0 : window.scrollY * 0.25;
      const breathe = reduced ? 0 : Math.sin(t / 6366) * w * 0.02;
      ctx.fillStyle = "#ff6362";
      for (let y = 0; y < h; y += cell) {
        const shift = (h - y) * tan * 0.55 - drift * 0.6;
        for (let x = 0; x < w; x += cell) {
          let a = 0;
          for (const b of BANDS) {
            const c = b.x * w + breathe + shift - h * 0.25;
            const d = Math.abs(x - c) / (b.w * w);
            if (d < 1) a = Math.max(a, b.a * (1 - d * d));
          }
          if (a <= 0) continue;
          // fade towards the bottom and the edges, and keep the middle (where the headline sits) quiet
          a *= Math.min(1, (h - y) / (h * 0.5)) * Math.min(1, x / (w * 0.08), (w - x) / (w * 0.08));
          const cx = (x - w / 2) / (w * 0.32);
          const cy = (y - h * 0.5) / (h * 0.3);
          a *= Math.min(1, 0.25 + Math.sqrt(cx * cx + cy * cy) * 0.75);
          const th = BAYER[((y / cell) % 4) * 4 + ((x / cell) % 4)];
          if (a > th) {
            ctx.globalAlpha = 0.2 + a * 0.4;
            ctx.fillRect(x, y, cell - 1.2, cell - 1.2);
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    // The canvas replaces the CSS fallback bands once it draws.
    const fallback = canvas.previousElementSibling as HTMLElement | null;
    if (fallback) fallback.style.opacity = "0";
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);
    if (reduced) {
      draw(0);
      const onResize = () => draw(0);
      window.addEventListener("resize", onResize);
      return () => {
        io.disconnect();
        window.removeEventListener("resize", onResize);
      };
    }
    // Throttle to ~30 fps: the dither is per-cell work.
    let last = 0;
    const throttled = (t: number) => {
      if (t - last > 33) {
        last = t;
        if (visible && document.visibilityState === "visible") draw(t);
      }
      raf = requestAnimationFrame(throttled);
    };
    raf = requestAnimationFrame(throttled);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);
  return (
    <>
      <div className="bands-fallback" aria-hidden="true" />
      <canvas ref={ref} className="bands" aria-hidden="true" />
    </>
  );
}
