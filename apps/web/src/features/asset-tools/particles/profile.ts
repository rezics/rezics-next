/** Particle coordinates use a 960 × 600 logical stage. Units are independent of the output image. */
export const bounds = {
  emissionRate: [0, 1000, 1],
  particleLifetime: [0.05, 12, 0.05],
  maxParticles: [1, 3000, 1],
  x: [0, 100, 1],
  y: [0, 100, 1],
  radius: [0, 720, 1],
  speed: [0, 900, 1],
  direction: [-180, 180, 1],
  spread: [0, 360, 1],
  gravity: [-900, 900, 1],
  wind: [-600, 600, 1],
  drag: [0, 6, 0.05],
  curl: [-10, 10, 0.1],
  turbulence: [0, 500, 1],
  size: [1, 60, 1],
  endScale: [0, 4, 0.05],
  opacity: [0, 1, 0.01],
  seed: [1, 999999, 1],
} as const;

export type Parameter = keyof typeof bounds;
export type CatalogueSettings = { [K in 'emissionRate' | 'particleLifetime' | 'maxParticles']?: number | undefined };

export const choices = {
  emitter: ['point', 'disc', 'ring', 'line'],
  shape: ['comet', 'petal', 'glow', 'star', 'mist'],
  blend: ['normal', 'add'],
} as const;
export const colors = ['startColor', 'endColor', 'background'] as const;
export type Profile = Record<Parameter, number> &
  Record<(typeof colors)[number], string> & {
    [K in keyof typeof choices]: (typeof choices)[K][number];
  };

const current: Profile = {
  emitter: 'ring',
  shape: 'comet',
  blend: 'add',
  emissionRate: 212,
  particleLifetime: 2.5,
  maxParticles: 1100,
  x: 50,
  y: 50,
  radius: 64,
  speed: 243,
  direction: 20,
  spread: 30,
  gravity: 0,
  wind: 0,
  drag: 0.36,
  curl: 1.66,
  turbulence: 32,
  size: 13,
  endScale: 0.26,
  opacity: 0.86,
  seed: 751,
  startColor: '#43fbdc',
  endColor: '#7561fc',
  background: '#050c20',
};

export const presets = {
  current,
  blossom: {
    ...current,
    emitter: 'line',
    shape: 'petal',
    blend: 'normal',
    emissionRate: 40,
    particleLifetime: 7,
    x: 35,
    y: 2,
    radius: 650,
    speed: 92,
    direction: 135,
    spread: 100,
    gravity: 100,
    wind: 66,
    drag: 0.9,
    curl: 0,
    turbulence: 115,
    size: 22,
    endScale: 0.53,
    startColor: '#ffe3c7',
    endColor: '#ff6798',
    background: '#26213d',
    seed: 482,
  },
  lantern: {
    ...current,
    emitter: 'disc',
    shape: 'glow',
    emissionRate: 109,
    particleLifetime: 3.8,
    y: 86,
    radius: 50,
    speed: 110,
    direction: 0,
    spread: 40,
    gravity: -210,
    wind: 24,
    drag: 0.92,
    curl: -0.2,
    turbulence: 131,
    size: 27,
    endScale: 0.2,
    startColor: '#ff9932',
    endColor: '#cb1930',
    background: '#130b19',
    seed: 1853,
  },
  rain: {
    ...current,
    emitter: 'line',
    shape: 'comet',
    emissionRate: 396,
    particleLifetime: 1.4,
    x: 61,
    y: 0,
    radius: 620,
    speed: 475,
    direction: -159,
    spread: 7,
    gravity: 292,
    wind: -70,
    drag: 0.36,
    curl: 0,
    turbulence: 11,
    size: 15,
    endScale: 1.34,
    opacity: 0.7,
    startColor: '#95afea',
    endColor: '#41d0de',
    background: '#081229',
    seed: 172,
  },
  stardust: {
    ...current,
    emitter: 'point',
    shape: 'star',
    emissionRate: 70,
    particleLifetime: 2.8,
    y: 59,
    radius: 0,
    speed: 420,
    direction: 0,
    spread: 255,
    gravity: 184,
    wind: 11,
    drag: 0.83,
    curl: 0.2,
    turbulence: 46,
    size: 25,
    endScale: 0.1,
    startColor: '#fffaad',
    endColor: '#b1f191',
    background: '#03272a',
    seed: 916,
  },
  haze: {
    ...current,
    emitter: 'line',
    shape: 'mist',
    emissionRate: 66,
    particleLifetime: 5,
    y: 84,
    radius: 252,
    speed: 116,
    direction: 0,
    spread: 42,
    gravity: -90,
    wind: 4,
    drag: 1.28,
    curl: -0.24,
    turbulence: 107,
    size: 60,
    endScale: 3.2,
    opacity: 0.2,
    startColor: '#74b7ea',
    endColor: '#c047ac',
    background: '#100c20',
    seed: 531,
  },
} satisfies Record<string, Profile>;

export type Preset = keyof typeof presets;

export function validNumber(key: Parameter, value: unknown): value is number {
  const [min, max] = bounds[key];
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= min &&
    value <= max &&
    ((key !== 'seed' && key !== 'maxParticles') || Number.isInteger(value))
  );
}

export function catalogueProfile(settings?: CatalogueSettings) {
  const profile = { ...current };
  let applied = false;
  let outside = false;
  for (const key of ['emissionRate', 'particleLifetime', 'maxParticles'] as const) {
    const value = settings?.[key];
    if (value === undefined) continue;
    if (!validNumber(key, value)) {
      outside = true;
      continue;
    }
    profile[key] = value;
    applied = true;
  }
  return { profile, applied, outside };
}

const format = 'rezics-particles';
export const fileLimit = 64 * 1024;

export function writeProfile(profile: Profile) {
  return JSON.stringify({ format, version: 1, settings: profile }, null, 2);
}

function exactKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

export function readProfile(json: string): Profile | undefined {
  if (json.length > fileLimit || new TextEncoder().encode(json).byteLength > fileLimit) return;
  let file: unknown;
  try {
    file = JSON.parse(json);
  } catch {
    return;
  }
  if (!exactKeys(file, ['format', 'version', 'settings']) || file.format !== format || file.version !== 1) return;
  const body = file.settings;
  if (!exactKeys(body, Object.keys(current))) return;
  for (const key of Object.keys(bounds) as Parameter[]) if (!validNumber(key, body[key])) return;
  for (const key of colors) {
    const color = body[key];
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/iu.test(color)) return;
  }
  for (const [key, options] of Object.entries(choices)) if (!options.some((value) => value === body[key])) return;
  return body as Profile;
}
