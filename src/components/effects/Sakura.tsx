import { FxCanvas, rand, type Scene } from './FxCanvas';

interface Petal {
  x: number;
  y: number;
  s: number;
  vy: number;
  vx: number;
  phase: number;
  rot: number;
  spin: number;
  /** Turning over in the air: the petal's width is cos(flip). */
  flip: number;
  flipSpeed: number;
}

/** One cherry petal, pointed at the stem and notched at the tip, centred on the origin. */
function petalPath(ctx: CanvasRenderingContext2D, s: number) {
  ctx.beginPath();
  ctx.moveTo(0, s);
  ctx.bezierCurveTo(-s * 0.9, s * 0.3, -s * 0.75, -s * 0.85, -s * 0.2, -s);
  ctx.lineTo(0, -s * 0.78);
  ctx.lineTo(s * 0.2, -s);
  ctx.bezierCurveTo(s * 0.75, -s * 0.85, s * 0.9, s * 0.3, 0, s);
  ctx.closePath();
}

function sakuraScene(): Scene {
  const petals: Petal[] = [];
  let W = 0;
  /** A gust from scrolling, pushing every petal sideways for a moment. */
  let gust = 0;

  const spawn = (p: Partial<Petal> = {}): Petal => ({
    x: rand(-200, W),
    y: rand(-40, -10),
    s: rand(4.5, 8),
    vy: rand(28, 55),
    vx: rand(14, 34),
    phase: rand(0, Math.PI * 2),
    rot: rand(0, Math.PI * 2),
    spin: rand(-1.4, 1.4),
    flip: rand(0, Math.PI * 2),
    flipSpeed: rand(1.5, 3.5),
    ...p,
  });

  return {
    resize(w, h) {
      W = w;
      const want = Math.round(Math.min(70, Math.max(24, (w * h) / 22000)));
      while (petals.length < want) petals.push(spawn({ y: rand(0, h), x: rand(0, w) }));
      petals.length = want;
    },
    scroll(down) {
      gust = Math.min(260, gust + down * 1.5);
    },
    frame(ctx, dt, w, h) {
      gust *= 1 - 2.2 * dt;
      for (const p of petals) {
        p.phase += dt * 1.6;
        p.y += (p.vy + gust * 0.15) * dt;
        p.x += (p.vx + Math.sin(p.phase) * 22 + gust) * dt;
        p.rot += (p.spin + gust * 0.01) * dt;
        p.flip += (p.flipSpeed + gust * 0.02) * dt;
        if (p.y > h + 20 || p.x > w + 30) Object.assign(p, spawn());

        const turn = Math.cos(p.flip);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        // Never quite edge-on, so a petal doesn't vanish mid-turn.
        ctx.scale(Math.max(0.15, Math.abs(turn)), 1);
        petalPath(ctx, p.s);
        // The underside is paler than the face.
        ctx.fillStyle = turn > 0 ? '#f4a7bd' : '#fbd3df';
        ctx.shadowColor = 'rgb(160 60 90 / 0.25)';
        ctx.shadowBlur = 2;
        ctx.fill();
        ctx.restore();
      }
    },
  };
}

export const Sakura = () => <FxCanvas scene={sakuraScene} />;
