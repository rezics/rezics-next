import { expect, test } from 'bun:test';
import { catalogueProfile, presets, readProfile, writeProfile } from '../src/features/asset-tools/particles/profile';
import { Simulation } from '../src/features/asset-tools/particles/simulation';

test('editing a saved profile preserves the seed and rejects unsupported payloads and simulation work', () => {
  const edited = { ...presets.lantern, seed: 45114, emissionRate: 17.5, maxParticles: 112 };
  const json = writeProfile(edited);
  expect(readProfile(json)).toEqual(edited);
  const file = JSON.parse(json);
  for (const patch of [
    { maxParticles: 3001 },
    { maxParticles: 0.2 },
    { particleLifetime: -1 },
    { emissionRate: '17' },
    { seed: undefined },
    { shape: 'image' },
    { endColor: 'url(image.png)' },
    { source: 'image.png' },
  ]) {
    expect(readProfile(JSON.stringify({ ...file, settings: { ...edited, ...patch } }))).toBeUndefined();
  }
  expect(readProfile(JSON.stringify({ ...file, version: 2 }))).toBeUndefined();
  expect(readProfile(json.padEnd(65537))).toBeUndefined();
  expect(readProfile('{')).toBeUndefined();
});

test('catalogue settings respect the local rendering budget without discarding valid fields', () => {
  const result = catalogueProfile({ maxParticles: 80000, emissionRate: 0, particleLifetime: 0.16 });
  expect(result.applied).toBe(true);
  expect(result.outside).toBe(true);
  expect(result.profile.maxParticles).toBe(presets.current.maxParticles);
  expect(result.profile.emissionRate).toBe(0);
  expect(result.profile.particleLifetime).toBe(0.16);
});

test('a sprite capture preserves live positions, seed and fractional births through the next 15 tiles', () => {
  const profile = { ...presets.blossom, emissionRate: 37.5 };
  const live = new Simulation(profile);
  live.advance(117);
  const original = structuredClone(live.particles);
  const capture = live.fork();
  for (let i = 0; i < 15; i++) capture.advance(6);
  expect(live.frame).toBe(117);
  expect(live.particles).toEqual(original);
  const uninterrupted = new Simulation(profile);
  uninterrupted.advance(207);
  expect(uninterrupted.particles.length).toBe(129);
  expect(capture.particles).toEqual(uninterrupted.particles);
  live.advance(90);
  expect(live.particles).toEqual(uninterrupted.particles);
});

test('a full emitter expires old particles before admitting replacements, even with one live slot', () => {
  const simulation = new Simulation({ ...presets.rain, particleLifetime: 0.05, emissionRate: 1000, maxParticles: 1 });
  simulation.advance(3);
  expect(simulation.particles).toHaveLength(1);
  const original = simulation.particles[0]!;
  expect(original.age).toBe(2);
  simulation.advance(1);
  expect(simulation.particles).toHaveLength(1);
  expect(simulation.particles[0]).not.toBe(original);
  expect(simulation.particles[0]?.age).toBe(0);
});
