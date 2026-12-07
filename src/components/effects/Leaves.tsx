import { FxCanvas, pick, rand, type Scene } from './FxCanvas';

const COLOURS = ['#b5321f', '#cf4f1c', '#e07a1f', '#e9a92a', '#9a4a1e', '#7d5a2a', '#c2611d'];
/** Width of one column of the pile, in CSS pixels. */
const COL = 6;
/** As with snow, the pile can reach almost to the top of the window. */
const MAX_PILE = 0.95;
/** Leaves lying on the ground at once; past this, new ones fade away instead of landing. */
const MAX_LYING = 1600;

interface Leaf {
  x: number;
  y: number;
  s: number;
  colour: string;
  vx: number;
  vy: number;
  phase: number;
  rot: number;
  spin: number;
  flip: number;
  /** 'fall' on its way down, 'lie' on the pile, 'blow' carried off by a scroll. */
  state: 'fall' | 'lie' | 'blow';
  life: number;
}

/** A simple leaf with a stem and a vein down the middle, centred on the origin. */
function drawLeaf(ctx: CanvasRenderingContext2D, l: Leaf) {
  const s = l.s;
  ctx.save();
  ctx.translate(l.x, l.y);
  ctx.rotate(l.rot);
  // Turning, but never so far edge-on that the leaf thins to a sliver.
  ctx.scale(0.5 + 0.5 * Math.abs(Math.cos(l.flip)), 1);
  ctx.globalAlpha = Math.min(1, l.life);
  ctx.beginPath();
  ctx.moveTo(0, -s);
  ctx.quadraticCurveTo(s * 0.85, -s * 0.25, 0, s * 0.85);
  ctx.quadraticCurveTo(-s * 0.85, -s * 0.25, 0, -s);
  ctx.fillStyle = l.colour;
  ctx.fill();
  ctx.strokeStyle = 'rgb(70 35 15 / 0.55)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -s * 0.8);
  ctx.lineTo(0, s * 1.25);
  ctx.stroke();
  ctx.restore();
}

function leavesScene(): Scene {
  const leaves: Leaf[] = [];
  let pile = new Float32Array(0);
  let W = 0;
  let H = 0;
  let lying = 0;
  /** How many leaves are in the air at once, for the window's size. */
  let want = 18;
  /** Which way the wind blows the pile away; it turns now and then. */
  let windDir = 1;
  let windTimer = 0;

  const spawn = (l: Partial<Leaf> = {}): Leaf => ({
    x: rand(0, W),
    y: rand(-40, -15),
    s: rand(8, 13),
    colour: pick(COLOURS),
    vx: 0,
    vy: rand(45, 85),
    phase: rand(0, Math.PI * 2),
    rot: rand(0, Math.PI * 2),
    spin: rand(-2, 2),
    flip: rand(0, Math.PI * 2),
    state: 'fall',
    life: 1,
    ...l,
  });

  const colOf = (x: number) => Math.max(0, Math.min(pile.length - 1, Math.round(x / COL)));
  const settle = (x: number, amount: number) => {
    const i = colOf(x);
    for (let k = -1; k <= 1; k++) {
      const j = i + k;
      if (j >= 0 && j < pile.length) pile[j] = Math.max(0, Math.min(H * MAX_PILE, pile[j] + amount * (k ? 0.5 : 1)));
    }
  };

  return {
    resize(w, h) {
      W = w;
      H = h;
      const old = pile;
      pile = new Float32Array(Math.ceil(w / COL) + 1);
      for (let i = 0; i < pile.length && old.length; i++) pile[i] = old[Math.floor((i / pile.length) * old.length)];
      const falling = leaves.filter((l) => l.state === 'fall').length;
      want = Math.round(Math.min(45, Math.max(18, (w * h) / 26000)));
      for (let i = falling; i < want; i++) leaves.push(spawn({ y: rand(0, h) }));
    },

    scroll(down) {
      // Scrolling sends a gust along the ground: the top of the pile is picked up and carried off.
      let n = Math.ceil(down * 1.2);
      for (let i = leaves.length - 1; i >= 0 && n > 0; i--) {
        const l = leaves[i];
        if (l.state !== 'lie') continue;
        n--;
        l.state = 'blow';
        l.vx = windDir * rand(220, 520);
        l.vy = -rand(80, 320);
        l.spin = windDir * rand(6, 14);
        l.life = rand(1.2, 1.8);
        lying--;
        settle(l.x, -l.s * 0.35);
      }
    },

    frame(ctx, dt, w, h) {
      windTimer -= dt;
      if (windTimer <= 0) {
        windDir = Math.random() < 0.5 ? -1 : 1;
        windTimer = rand(2, 5);
      }

      let falling = 0;
      for (let i = leaves.length - 1; i >= 0; i--) {
        const l = leaves[i];
        if (l.state === 'fall') {
          falling++;
          l.phase += dt * 2.2;
          // A falling leaf rocks side to side, sliding a little each way.
          l.x += Math.sin(l.phase) * 38 * dt;
          l.y += l.vy * (0.75 + 0.25 * Math.abs(Math.cos(l.phase))) * dt;
          l.rot = Math.sin(l.phase) * 0.9 + l.spin * 0.2;
          l.flip += dt * 1.2;
          const ground = h - pile[colOf(l.x)];
          if (l.y >= ground - l.s * 0.3) {
            if (lying < MAX_LYING) {
              // It comes to rest lying flat-ish, at any angle, and the pile grows under it.
              l.state = 'lie';
              l.y = ground - l.s * 0.25;
              l.rot = rand(0, Math.PI * 2);
              l.flip = 0;
              lying++;
              settle(l.x, l.s * 0.35);
              falling--;
            } else {
              l.life -= dt * 2;
            }
          }
        } else if (l.state === 'blow') {
          l.vy += 260 * dt;
          l.vx *= 1 - 0.6 * dt;
          l.x += l.vx * dt;
          l.y += l.vy * dt;
          l.rot += l.spin * dt;
          l.flip += dt * 6;
          l.life -= dt * 0.7;
        }
        if (l.life <= 0 || l.x < -40 || l.x > w + 40 || l.y > h + 40) {
          leaves.splice(i, 1);
          continue;
        }
        drawLeaf(ctx, l);
      }
      // Keep the air full: every landed or lost leaf is replaced by a new one at the top.
      for (; falling < want; falling++) leaves.push(spawn());
    },
  };
}

export const Leaves = () => <FxCanvas scene={leavesScene} />;
