import { FxCanvas, rand, type Scene } from './FxCanvas';

interface Fly {
  x: number;
  y: number;
  heading: number;
  speed: number;
  pulse: number;
  pulseSpeed: number;
}

function firefliesScene(): Scene {
  const flies: Fly[] = [];
  /** Scrolling stirs them up: they fly faster for a moment. */
  let stir = 0;

  return {
    resize(w, h) {
      const want = Math.round(Math.min(40, Math.max(14, (w * h) / 40000)));
      while (flies.length < want) {
        flies.push({ x: rand(0, w), y: rand(0, h), heading: rand(0, Math.PI * 2), speed: rand(10, 26), pulse: rand(0, Math.PI * 2), pulseSpeed: rand(0.8, 1.8) });
      }
      flies.length = want;
    },
    scroll(down) {
      stir = Math.min(3, stir + down / 150);
    },
    frame(ctx, dt, w, h) {
      stir = Math.max(0, stir - dt * 1.5);
      for (const f of flies) {
        // A slow wander: the heading drifts a little every frame.
        f.heading += rand(-1, 1) * 2.5 * dt;
        const v = f.speed * (1 + stir);
        f.x += Math.cos(f.heading) * v * dt;
        f.y += Math.sin(f.heading) * v * dt;
        if (f.x < -20) f.x = w + 20;
        if (f.x > w + 20) f.x = -20;
        if (f.y < -20) f.y = h + 20;
        if (f.y > h + 20) f.y = -20;

        f.pulse += f.pulseSpeed * dt;
        // Mostly dim, with a slow swell up to a bright glow.
        const glow = Math.max(0, Math.sin(f.pulse)) ** 3;
        const halo = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 16);
        halo.addColorStop(0, `rgb(200 235 70 / ${0.55 * glow})`);
        halo.addColorStop(1, 'rgb(200 235 70 / 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(f.x - 16, f.y - 16, 32, 32);
        ctx.fillStyle = `rgb(150 185 30 / ${0.35 + 0.65 * glow})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  };
}

export const Fireflies = () => <FxCanvas scene={firefliesScene} />;
