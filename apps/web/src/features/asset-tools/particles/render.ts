import type { Profile } from './profile';
import { height, hz, type Simulation, width } from './simulation';

const steps = 32;
const cell = 64;

function tint(a: string, b: string, t: number) {
  const rgb = [1, 3, 5].map((i) => {
    const from = parseInt(a.slice(i, i + 2), 16);
    const to = parseInt(b.slice(i, i + 2), 16);
    return Math.round(from + (to - from) * t)
      .toString(16)
      .padStart(2, '0');
  });
  return '#' + rgb.join('');
}

/** Pre-render a strip of fading sprites once per shape and colour pair. */
function makeStrip(p: Profile) {
  const strip = document.createElement('canvas');
  strip.width = cell * steps;
  strip.height = cell;
  const ctx = strip.getContext('2d');
  if (!ctx) return;
  for (let i = 0; i < steps; i++) {
    const color = tint(p.startColor, p.endColor, i / (steps - 1));
    const half = cell / 2;
    ctx.setTransform(half, 0, 0, half, i * cell + half, half);
    if (p.shape === 'petal') {
      const fill = ctx.createLinearGradient(-0.7, -0.55, 0.7, 0.6);
      fill.addColorStop(0, 'white');
      fill.addColorStop(0.55, color);
      fill.addColorStop(1, tint(color, '#850441', 0.3));
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(-0.8, 0.35);
      ctx.bezierCurveTo(-0.65, -0.38, 0, -0.95, 0.63, -0.62);
      ctx.quadraticCurveTo(0.83, -0.52, 0.56, -0.31);
      ctx.bezierCurveTo(1, -0.36, 0.81, 0.05, 0.62, 0.22);
      ctx.quadraticCurveTo(0.06, 0.73, -0.8, 0.35);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.52)';
      ctx.lineWidth = 0.034;
      ctx.beginPath();
      ctx.moveTo(-0.76, 0.34);
      ctx.quadraticCurveTo(-0.12, 0.15, 0.45, -0.25);
      ctx.stroke();
    } else if (p.shape === 'comet') {
      const beam = ctx.createLinearGradient(-1, 0, 1, 0);
      beam.addColorStop(0, color + '00');
      beam.addColorStop(0.75, color);
      beam.addColorStop(1, 'white');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(-1, 0);
      ctx.lineTo(0.72, -0.2);
      ctx.arc(0.72, 0, 0.2, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    } else {
      const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      glow.addColorStop(0, p.shape === 'mist' ? color : 'white');
      glow.addColorStop(p.shape === 'mist' ? 0.02 : 0.17, color);
      glow.addColorStop(1, color + '00');
      ctx.fillStyle = glow;
      ctx.fillRect(-1, -1, 2, 2);
      if (p.shape === 'star') {
        ctx.beginPath();
        ctx.moveTo(0, -1);
        for (let arm = 0; arm < 4; arm++) {
          ctx.quadraticCurveTo(0.06, -0.09, 1, 0);
          ctx.rotate(Math.PI / 2);
        }
        ctx.fillStyle = 'white';
        ctx.fill();
      }
    }
  }
  return strip;
}

export function createRenderer() {
  let cache: { key: string; strip: HTMLCanvasElement } | undefined;
  return (target: HTMLCanvasElement, engine: Simulation, transparent = false) => {
    const p = engine.profile;
    const key = p.shape + p.startColor + p.endColor;
    const ctx = target.getContext('2d');
    if (!ctx) return false;
    if (!cache || cache.key !== key) {
      const strip = makeStrip(p);
      if (!strip) return false;
      cache = { key, strip };
    }
    const ratio = target.width / width;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    if (!transparent) {
      ctx.fillStyle = p.background;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.globalCompositeOperation = p.blend === 'add' ? 'lighter' : 'source-over';
    for (const item of engine.particles) {
      const t = item.age / (p.particleLifetime * hz);
      const phase = item.phase + (item.age / hz) * 2.4;
      let w = item.scale * p.size * (1 + (p.endScale - 1) * t);
      let h = w;
      let turn = 0;
      if (p.shape === 'comet') {
        turn = Math.atan2(item.vy, item.vx);
        w *= 1 + Math.min(Math.hypot(item.vx, item.vy) / 180, 5);
        h *= 0.65;
      }
      if (p.shape === 'petal') {
        turn = phase * 0.8;
        h *= 0.15 + 0.85 * Math.abs(Math.sin(phase));
      }
      if (p.shape === 'star') {
        turn = item.phase * 0.2;
        h *= 1.2 + 0.45 * Math.cos(phase * 2);
      }
      const margin = Math.max(w, h);
      if (item.x < -margin || item.x > width + margin || item.y < -margin || item.y > height + margin) continue;
      const c = Math.cos(turn) * ratio;
      const s = Math.sin(turn) * ratio;
      ctx.setTransform(c, s, -s, c, ratio * item.x, ratio * item.y);
      ctx.globalAlpha = p.opacity * Math.min(1, (item.age + 1) / 7, (1 - t) * 2) * (0.78 + 0.2 * Math.sin(phase * 1.4));
      ctx.drawImage(cache.strip, Math.floor(t * steps) * cell, 0, cell, cell, -w / 2, -h / 2, w, h);
    }
    return true;
  };
}
