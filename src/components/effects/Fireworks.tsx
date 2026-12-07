import { FxCanvas, pick, rand, type Scene } from './FxCanvas';

const COLOURS = ['#ff4d4d', '#ffcc33', '#33ccff', '#b45cff', '#3ddc84', '#ff8c1a', '#ff4dc4'];
const GRAVITY = 300;

interface Rocket {
  x: number;
  y: number;
  vx: number;
  vy: number;
  colour: string;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  colour: string;
  life: number;
  max: number;
}

function fireworksScene(): Scene {
  const rockets: Rocket[] = [];
  const sparks: Spark[] = [];
  let W = 0;
  let H = 0;
  let next = 0.3;
  /** Scrolling adds up to extra launches. */
  let scrolled = 0;

  const launch = () => {
    const x = rand(W * 0.12, W * 0.88);
    const peak = rand(H * 0.12, H * 0.45);
    // Fast enough to coast up to its peak and burst there.
    rockets.push({ x, y: H + 5, vx: rand(-30, 30), vy: -Math.sqrt(2 * GRAVITY * (H - peak)), colour: pick(COLOURS) });
  };

  const burst = (r: Rocket) => {
    const second = Math.random() < 0.35 ? pick(COLOURS) : r.colour;
    const n = Math.round(rand(80, 120));
    const power = rand(190, 300);
    for (let i = 0; i < n && sparks.length < 1500; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
      // The square root spreads sparks through the sphere rather than all on its edge.
      const v = power * Math.sqrt(rand(0.15, 1));
      const max = rand(1.1, 1.8);
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * v + r.vx, vy: Math.sin(a) * v + r.vy * 0.2, colour: i % 3 ? r.colour : second, life: max, max });
    }
  };

  return {
    resize(w, h) {
      W = w;
      H = h;
    },
    scroll(down) {
      scrolled += down;
      while (scrolled > 250 && rockets.length < 8) {
        scrolled -= 250;
        launch();
      }
    },
    frame(ctx, dt) {
      next -= dt;
      if (next <= 0) {
        launch();
        if (Math.random() < 0.25) launch();
        next = rand(0.7, 1.9);
      }

      ctx.lineCap = 'round';
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        r.vy += GRAVITY * dt;
        r.x += r.vx * dt;
        r.y += r.vy * dt;
        if (r.vy >= -15) {
          burst(r);
          rockets.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = 'rgb(255 220 160 / 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x - r.vx * 0.05, r.y - r.vy * 0.05);
        ctx.stroke();
      }

      ctx.shadowBlur = 10;
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.vx *= 1 - 1.4 * dt;
        s.vy = s.vy * (1 - 1.4 * dt) + GRAVITY * 0.35 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        const t = s.life / s.max;
        // Sparks twinkle out as they fade.
        if (t < 0.3 && Math.random() < 0.3) continue;
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.strokeStyle = s.colour;
        ctx.shadowColor = s.colour;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        // A short streak behind each spark, longer while it's still fast.
        ctx.lineTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07);
        ctx.stroke();
      }
    },
  };
}

export const Fireworks = () => <FxCanvas scene={fireworksScene} />;
