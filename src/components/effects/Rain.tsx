import { FxCanvas, rand, type Scene } from './FxCanvas';

interface Drop {
  x: number;
  y: number;
  len: number;
  v: number;
}

interface Splash {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

interface Ripple {
  x: number;
  r: number;
  max: number;
  life: number;
}

interface Bolt {
  /** Each line is a run of points: the main bolt first, then its branches. */
  lines: [number, number][][];
  life: number;
}

/** Puddle water along the bottom of the window, in CSS pixels. */
const PUDDLE = 10;

/** A jagged line down from (x, y), drifting sideways as it goes. */
function jag(x: number, y: number, toY: number, step: number): [number, number][] {
  const pts: [number, number][] = [[x, y]];
  while (y < toY) {
    y += rand(step * 0.5, step * 1.4);
    x += rand(-step, step);
    pts.push([x, y]);
  }
  return pts;
}

function makeBolt(w: number, h: number): Bolt {
  const main = jag(rand(w * 0.1, w * 0.9), -10, rand(h * 0.55, h * 0.9), 26);
  const lines = [main];
  // A few forks off the main bolt, shorter and fainter.
  for (let i = 0; i < 3; i++) {
    const [x, y] = main[Math.floor(rand(2, main.length - 2))] ?? main[0];
    lines.push(jag(x, y, y + rand(60, 180), 18));
  }
  return { lines, life: 0.28 };
}

function rainScene(storm: boolean): Scene {
  const drops: Drop[] = [];
  const splashes: Splash[] = [];
  const ripples: Ripple[] = [];
  const wind = storm ? 0.3 : 0.12;
  let W = 0;
  let H = 0;
  // Storm only: the flash's brightness, when the next strike comes, a second flicker queued after a strike.
  let flash = 0;
  let nextStrike = rand(2, 5);
  let reflash = -1;
  let bolt: Bolt | null = null;

  const spawn = (d: Partial<Drop> = {}): Drop => ({
    x: rand(-H * wind, W),
    y: rand(-H, 0),
    len: rand(10, storm ? 26 : 18),
    v: rand(storm ? 900 : 650, storm ? 1300 : 950),
    ...d,
  });

  const ripple = (x: number, max: number) => {
    if (ripples.length < 120) ripples.push({ x, r: 1, max, life: 1 });
  };

  return {
    resize(w, h) {
      W = w;
      H = h;
      const want = Math.round(Math.min(storm ? 420 : 240, (w * h) / (storm ? 2600 : 5200)));
      while (drops.length < want) drops.push(spawn({ y: rand(0, h) }));
      drops.length = want;
    },

    scroll(down) {
      // Scrolling sloshes the puddles: a spread of ripples and spray along the bottom.
      const n = Math.min(24, Math.ceil(down / 8));
      for (let i = 0; i < n; i++) {
        const x = rand(0, W);
        ripple(x, rand(18, 40));
        for (let k = 0; k < 3 && splashes.length < 400; k++) {
          splashes.push({ x, y: H - PUDDLE / 2, vx: rand(-70, 70), vy: rand(-220, -90), life: rand(0.4, 0.7) });
        }
      }
    },

    frame(ctx, dt, w, h) {
      if (storm) {
        // A darker sky over everything.
        ctx.fillStyle = 'rgb(15 20 35 / 0.12)';
        ctx.fillRect(0, 0, w, h);
      }

      // Falling drops, all in one stroke.
      ctx.strokeStyle = storm ? 'rgb(150 170 200 / 0.55)' : 'rgb(100 125 160 / 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const d of drops) {
        d.y += d.v * dt;
        d.x += d.v * wind * dt;
        // Each drop lands somewhere across the puddle's depth, not all on one line.
        const ground = h - rand(0, PUDDLE);
        if (d.y >= ground) {
          if (splashes.length < 400) {
            for (let k = 0; k < 2; k++) splashes.push({ x: d.x, y: ground, vx: rand(-50, 50), vy: rand(-140, -60), life: rand(0.25, 0.4) });
          }
          if (Math.random() < 0.25) ripple(d.x, rand(8, 18));
          Object.assign(d, spawn({ y: rand(-60, -10) }));
          continue;
        }
        if (d.x > w + 20) Object.assign(d, spawn({ y: rand(-60, -10) }));
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - wind * d.len, d.y - d.len);
      }
      ctx.stroke();

      // The puddle, and rings spreading across it.
      const g = ctx.createLinearGradient(0, h - PUDDLE * 2, 0, h);
      g.addColorStop(0, 'rgb(110 135 170 / 0)');
      g.addColorStop(1, 'rgb(110 135 170 / 0.22)');
      ctx.fillStyle = g;
      ctx.fillRect(0, h - PUDDLE * 2, w, PUDDLE * 2);
      ctx.lineWidth = 1;
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.r += (r.max - r.r) * 4 * dt + 4 * dt;
        r.life -= dt * 1.6;
        if (r.life <= 0) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = `rgb(90 115 150 / ${0.5 * r.life})`;
        ctx.beginPath();
        ctx.ellipse(r.x, h - PUDDLE / 2, r.r, r.r * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Spray from drops and sloshing.
      ctx.fillStyle = storm ? 'rgb(170 190 215 / 0.8)' : 'rgb(110 135 170 / 0.7)';
      for (let i = splashes.length - 1; i >= 0; i--) {
        const p = splashes[i];
        p.vy += 700 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt;
        if (p.life <= 0 || p.y > h) {
          splashes.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, p.life * 3);
        ctx.fillRect(p.x, p.y, 1.4, 1.4);
      }
      ctx.globalAlpha = 1;

      if (!storm) return;

      // Lightning: a bolt, the whole page lit up, and often a second flicker just after.
      nextStrike -= dt;
      if (nextStrike <= 0) {
        bolt = makeBolt(w, h);
        flash = 1;
        reflash = Math.random() < 0.6 ? rand(0.08, 0.16) : -1;
        nextStrike = rand(4, 10);
      }
      if (reflash > 0) {
        reflash -= dt;
        if (reflash <= 0) flash = Math.max(flash, 0.7);
      }
      if (flash > 0) {
        ctx.fillStyle = `rgb(235 240 255 / ${flash * 0.5})`;
        ctx.fillRect(0, 0, w, h);
        flash = Math.max(0, flash - dt * 4);
      }
      if (bolt) {
        bolt.life -= dt;
        if (bolt.life <= 0) bolt = null;
        else {
          ctx.strokeStyle = `rgb(255 255 255 / ${Math.min(1, bolt.life * 6)})`;
          ctx.shadowColor = '#b9cdff';
          ctx.shadowBlur = 14;
          bolt.lines.forEach((line, i) => {
            ctx.lineWidth = i ? 1.2 : 2.4;
            ctx.beginPath();
            line.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
            ctx.stroke();
          });
          ctx.shadowBlur = 0;
        }
      }
    },
  };
}

export const Rain = () => <FxCanvas scene={() => rainScene(false)} />;
export const Storm = () => <FxCanvas scene={() => rainScene(true)} />;
