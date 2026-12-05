import { useEffect, useRef } from 'react';

/** Width of one column of the pile, in CSS pixels. */
const COL = 3;
/** The pile never grows past this share of the window. */
const MAX_PILE = 0.95;

interface Flake {
  x: number;
  y: number;
  r: number;
  vy: number;
  drift: number;
  phase: number;
}

interface Puff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  /** Clumps are drawn as a few lumps together; dust is a single dot. */
  clump: boolean;
  spin: number;
}

/**
 * Snow over the whole site. Flakes land on the bottom of the window and pile up; scrolling down shakes the pile
 * off. It's a canvas that ignores the pointer, so nothing under it stops working.
 */
export function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    let w = 0;
    let h = 0;
    let pile = new Float32Array(0);
    const flakes: Flake[] = [];
    const puffs: Puff[] = [];

    const spawn = (f: Partial<Flake> = {}): Flake => {
      const r = 0.8 + Math.random() ** 2 * 2.6;
      return { x: Math.random() * w, y: -10 - Math.random() * h, r, vy: 30 + r * 18, drift: 8 + Math.random() * 16, phase: Math.random() * Math.PI * 2, ...f };
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Keep the pile that's there, stretched to the new width.
      const old = pile;
      pile = new Float32Array(Math.ceil(w / COL) + 1);
      for (let i = 0; i < pile.length && old.length; i++) pile[i] = old[Math.floor((i / pile.length) * old.length)];
      const want = Math.round(Math.min(160, Math.max(50, (w * h) / 9000)));
      while (flakes.length < want) flakes.push(spawn({ y: Math.random() * h }));
      flakes.length = want;
    };

    /** A flake becomes part of the pile, and snow that's piled too steeply slides down to its neighbours. */
    const land = (x: number, r: number) => {
      const i = Math.max(0, Math.min(pile.length - 1, Math.round(x / COL)));
      // Far more than one flake's worth, so a pile shows up in a minute rather than an hour.
      const add = (r * 45) / COL;
      const cap = h * MAX_PILE;
      // Spread over a few columns as a soft mound, not a single spike.
      const SPREAD = [0.04, 0.1, 0.18, 0.36, 0.18, 0.1, 0.04];
      for (let k = 0; k < SPREAD.length; k++) {
        const j = i + k - 3;
        if (j >= 0 && j < pile.length) pile[j] = Math.min(cap, pile[j] + add * SPREAD[k]);
      }
      // Snow settles at a gentle slope: anything steeper slides to the lower neighbour.
      const SLOPE = 0.8;
      for (let pass = 0; pass < 3; pass++) {
        for (let j = Math.max(1, i - 40); j < Math.min(pile.length, i + 41); j++) {
          const d = pile[j] - pile[j - 1];
          if (Math.abs(d) > SLOPE) {
            const move = (d - Math.sign(d) * SLOPE) / 2;
            pile[j] -= move;
            pile[j - 1] += move;
          }
        }
      }
    };

    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      const down = y - lastY;
      lastY = y;
      if (down <= 0) return;
      // Scrolling down doesn't wipe the pile at once: it's knocked loose, and crumbles away over the next frames.
      knock = Math.min(h * MAX_PILE, knock + down * 0.35);
      jolt = Math.min(1, jolt + down / 120);
    };

    /** How much more of the pile is still to crumble, and how hard the last scroll was (0–1). */
    let knock = 0;
    let jolt = 0;

    /** Take a slice off the top of the pile and throw it up as clumps and powder. */
    const crumble = (dt: number) => {
      if (knock <= 0) return;
      const step = Math.min(knock, Math.max(0.6, knock * 9 * dt));
      knock -= step;
      for (let j = 0; j < pile.length; j++) {
        const took = Math.min(pile[j], step);
        if (took <= 0) continue;
        const top = h - pile[j];
        pile[j] -= took;
        // About one bit of snow for every 26px² knocked off, so a bigger pile makes a bigger burst.
        let n = (took * COL) / 26;
        while (n > 0 && puffs.length < 600) {
          if (n < 1 && Math.random() > n) break;
          n -= 1;
          const clump = Math.random() < 0.3;
          puffs.push({
            x: j * COL + Math.random() * COL,
            y: top + Math.random() * took,
            vx: (Math.random() - 0.5) * (clump ? 70 : 120),
            vy: -(50 + Math.random() * 110) * (0.5 + jolt),
            r: clump ? 2 + Math.random() * 2.2 : 0.7 + Math.random() * 1.2,
            life: 0.8 + Math.random() * 0.5,
            clump,
            spin: Math.random() * Math.PI * 2,
          });
        }
      }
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

      ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgb(40 50 70 / 0.45)';
      ctx.shadowBlur = 3;
      for (const f of flakes) {
        f.phase += dt;
        f.y += f.vy * dt;
        f.x += Math.sin(f.phase * 1.3) * f.drift * dt;
        if (f.x < -5) f.x = w + 5;
        if (f.x > w + 5) f.x = -5;
        const col = Math.max(0, Math.min(pile.length - 1, Math.round(f.x / COL)));
        if (f.y + f.r >= h - pile[col]) {
          land(f.x, f.r);
          Object.assign(f, spawn({ y: -10 - Math.random() * 40 }));
          continue;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }

      crumble(dt);
      jolt = Math.max(0, jolt - dt * 2);
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        // Clumps are heavy and drop fast; powder hangs in the air and drifts.
        p.vy += (p.clump ? 520 : 260) * dt;
        p.vx *= 1 - (p.clump ? 0.4 : 1.6) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.spin += p.vx * 0.02 * dt;
        p.life -= dt * (p.clump ? 0.9 : 1.3);
        // A clump that falls back to the ground breaks into powder.
        if (p.clump && p.vy > 0 && p.y >= h - 2) {
          for (let k = 0; k < 3 && puffs.length < 650; k++) {
            puffs.push({ x: p.x, y: h - 2, vx: (Math.random() - 0.5) * 90, vy: -30 - Math.random() * 60, r: 0.6 + Math.random() * 0.9, life: 0.5, clump: false, spin: 0 });
          }
          p.life = 0;
        }
        if (p.life <= 0 || p.y > h + 6) {
          puffs.splice(i, 1);
          continue;
        }
        // Melting: shrinks and fades in its last moments.
        const fade = Math.min(1, p.life * 2);
        ctx.globalAlpha = fade;
        ctx.beginPath();
        if (p.clump) {
          const r = p.r * (0.6 + 0.4 * fade);
          for (let k = 0; k < 3; k++) {
            const a = p.spin + (k * Math.PI * 2) / 3;
            // Lobes that overlap most of the way read as one lumpy clod, not a clover.
            const cx = p.x + Math.cos(a) * r * 0.3;
            const cy = p.y + Math.sin(a) * r * 0.3;
            ctx.moveTo(cx + r * (0.75 + k * 0.08), cy);
            ctx.arc(cx, cy, r * (0.75 + k * 0.08), 0, Math.PI * 2);
          }
        } else {
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (pile.some((v) => v > 0.3)) {
        ctx.shadowColor = 'rgb(40 50 70 / 0.35)';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let j = 0; j < pile.length; j++) ctx.lineTo(j * COL, h - pile[j]);
        ctx.lineTo(w, h);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, h - h * MAX_PILE, 0, h);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(1, '#e4ecf5');
        ctx.fillStyle = g;
        ctx.fill();
      }
      ctx.shadowBlur = 0;

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  return <canvas ref={ref} className="snow" aria-hidden="true" />;
}
