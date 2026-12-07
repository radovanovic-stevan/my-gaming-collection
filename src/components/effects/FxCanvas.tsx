import { useEffect, useRef } from 'react';

/** One effect's moving parts, driven frame by frame by FxCanvas. */
export interface Scene {
  /** Draw one frame; the canvas is already cleared. `dt` is in seconds. */
  frame(ctx: CanvasRenderingContext2D, dt: number, w: number, h: number): void;
  /** The window changed size (also called once before the first frame). */
  resize?(w: number, h: number): void;
  /** The page was scrolled down by this many pixels. */
  scroll?(down: number): void;
}

/**
 * A full-window canvas over the site that the pointer passes through. It handles the pixel ratio, resizing,
 * scrolling and the animation loop, so an effect only says what to draw.
 */
export function FxCanvas({ scene }: { scene: () => Scene }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const s = scene();
    let w = 0;
    let h = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      s.resize?.(w, h);
    };

    let lastY = window.scrollY;
    const onScroll = () => {
      const down = window.scrollY - lastY;
      lastY = window.scrollY;
      if (down > 0) s.scroll?.(down);
    };

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('scroll', onScroll, { passive: true });

    let raf = 0;
    let prev = performance.now();
    const frame = (now: number) => {
      // A long gap means the tab was hidden; don't let everything jump.
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      s.frame(ctx, dt, w, h);
      ctx.restore();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
    };
    // The scene is made once, when the effect is switched on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
