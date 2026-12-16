import type { Profile } from './profile';

export const width = 960;
export const height = 600;
export const hz = 60;
const dt = 1 / hz;
const radians = Math.PI / 180;

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  scale: number;
  age: number;
};

/** Seeded fixed ticks keep simulation time independent of display frame rate and device pixel ratio. */
export class Simulation {
  readonly particles: Particle[] = [];
  frame = 0;
  private carry = 0;
  private seed: number;
  constructor(readonly profile: Profile) {
    this.seed = profile.seed;
  }

  /** A capture advances its own copy, including fractional emission debt and random state. */
  fork() {
    const copy = new Simulation(this.profile);
    copy.frame = this.frame;
    copy.seed = this.seed;
    copy.carry = this.carry;
    for (const item of this.particles) copy.particles.push({ ...item });
    return copy;
  }

  private random() {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }

  private birth(): Particle {
    const p = this.profile;
    let x = (width * p.x) / 100;
    let y = (height * p.y) / 100;
    let angle = p.direction * radians;
    if (p.emitter === 'line') x += (2 * this.random() - 1) * p.radius;
    if (p.emitter === 'disc' || p.emitter === 'ring') {
      const theta = this.random() * Math.PI * 2;
      const radius = p.radius * (p.emitter === 'disc' ? Math.sqrt(this.random()) : 1);
      x += radius * Math.sin(theta);
      y -= radius * Math.cos(theta);
      if (p.emitter === 'ring') angle += theta;
    }
    angle += (this.random() - 0.5) * p.spread * radians;
    const speed = p.speed * (0.67 + 0.64 * this.random());
    return {
      x,
      y,
      vx: speed * Math.sin(angle),
      vy: -speed * Math.cos(angle),
      phase: this.random() * Math.PI * 2,
      scale: 0.44 + this.random() * 0.9,
      age: 0,
    };
  }

  advance(steps: number) {
    const p = this.profile;
    const damp = Math.exp(-p.drag * dt);
    const c = Math.cos(p.curl * dt) * damp;
    const s = Math.sin(p.curl * dt) * damp;
    const active = this.particles;
    for (let step = 0; step < steps; step++) {
      this.frame++;
      let retained = 0;
      for (const item of active) {
        item.age++;
        if (item.age >= p.particleLifetime * hz) continue;
        const phase = item.phase + item.age * dt * 2.4;
        const vx = item.vx + (p.wind + p.turbulence * Math.sin(phase)) * dt;
        const vy = item.vy + (p.gravity + p.turbulence * Math.cos(phase * 1.7)) * dt;
        // Rotate velocity without adding energy, then apply drag and integrate in stage units.
        item.vx = vx * c - vy * s;
        item.vy = vx * s + vy * c;
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        active[retained++] = item;
      }
      active.length = retained;
      this.carry += p.emissionRate;
      const due = Math.floor(this.carry / hz);
      this.carry -= due * hz;
      const births = Math.min(due, p.maxParticles - retained);
      for (let i = 0; i < births; i++) active.push(this.birth());
    }
  }
}
