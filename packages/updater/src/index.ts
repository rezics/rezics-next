import keys from './keys.json';

export const origin = 'https://updates.rezics.com';
export const repository = 'rezics/releases';
export type Product = keyof typeof keys;
export const products = Object.keys(keys) as Product[];
export const channels = ['stable', 'beta', 'nightly'] as const;
export type Track = (typeof channels)[number];
export const maxBytes = 65536;
export type Asset = { name: string; platform: string; bytes: number; sha256: string };
export type ApplicationRelease = {
  version: string;
  source: string;
  preview?: true;
  summary?: string;
  chromium?: string;
  assets: Asset[];
};
export type Index = {
  schema: 1;
  product: Product;
  channel: Track;
  revision: number;
  issued: number;
  expires: number;
  // Withdrawing a build must not reset the highest version offered.
  highest: string | null;
  release: ApplicationRelease | null;
};
export type Envelope = { payload: string; signature: string };
export const path = (product: Product, channel: Track) => '/v1/' + product + '/' + channel + '.json';
export const tag = (product: Product, version: string) => product + '-v' + version;
export const releasePage = (product: Product, version: string) =>
  'https://github.com/' + repository + '/releases/tag/' + tag(product, version);
export const day = 86400000;

function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid or expired application release index');
}

export function compare(a: string, b: string) {
  const parts = (v: string) => {
    requireValid(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(v));
    return v.split('.').map(Number);
  };
  const left = parts(a),
    right = parts(b);
  for (let i = 0; i < 3; i++) {
    const delta = left[i]! - right[i]!;
    if (delta) return Math.sign(delta);
  }
  return 0;
}

export function validateRelease(product: Product, r: ApplicationRelease) {
  if (r.summary !== undefined)
    requireValid(typeof r.summary === 'string' && r.summary.length <= 240 && Boolean(r.summary.trim()));
  requireValid(
    typeof r.version === 'string' &&
      compare(r.version, r.version) === 0 &&
      typeof r.source === 'string' &&
      /^[a-f0-9]{40}$/.test(r.source),
  );
  if (product === 'browser') requireValid(typeof r.chromium === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(r.chromium));
  requireValid(Array.isArray(r.assets) && r.assets.length > 0 && r.assets.length <= 128);
  const seen = new Set<string>();
  for (const item of r.assets) {
    requireValid(
      typeof item.name === 'string' &&
        /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,175}$/.test(item.name) &&
        !seen.has(item.name.toLowerCase()) &&
        Number.isSafeInteger(item.bytes) &&
        item.bytes > 0 &&
        item.bytes < 2 ** 31 &&
        typeof item.sha256 === 'string' &&
        /^[a-f0-9]{64}$/.test(item.sha256) &&
        typeof item.platform === 'string' &&
        /^(?:(?:windows|linux|macos|android)-(?:x64|arm64)|support)$/.test(item.platform),
    );
    seen.add(item.name.toLowerCase());
  }
  requireValid(r.assets.some((a) => a.platform !== 'support'));
}

function bytes(base64: string) {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

export async function verifyIndex(input: unknown, product: Product, channel: Track, now = Date.now()): Promise<Index> {
  const envelope = input as Envelope;
  requireValid(
    products.includes(product) &&
      channels.includes(channel) &&
      typeof envelope?.payload === 'string' &&
      envelope.payload.length <= maxBytes &&
      typeof envelope.signature === 'string' &&
      envelope.signature.length === 88,
  );
  const key = await crypto.subtle.importKey('spki', bytes(keys[product]), 'Ed25519', false, ['verify']);
  requireValid(
    await crypto.subtle.verify('Ed25519', key, bytes(envelope.signature), new TextEncoder().encode(envelope.payload)),
  );
  const x: Index = JSON.parse(envelope.payload);
  requireValid(
    x.schema === 1 &&
      x.product === product &&
      x.channel === channel &&
      Number.isSafeInteger(x.revision) &&
      x.revision > 0 &&
      Number.isSafeInteger(x.issued) &&
      Number.isSafeInteger(x.expires) &&
      x.issued <= now + 300000 &&
      x.expires > now &&
      x.expires > x.issued &&
      x.expires - x.issued <= 90 * day,
  );
  if (x.highest !== null) requireValid(typeof x.highest === 'string' && compare(x.highest, x.highest) === 0);
  if (x.release !== null) {
    validateRelease(product, x.release);
    requireValid(x.highest === x.release.version);
  }
  return x;
}

// An exact retry is safe. A conflicting retry, replay, or downgrade must fail.
export function canReplace(prior: Index, next: Index) {
  if (next.revision !== prior.revision + 1 || prior.product !== next.product || prior.channel !== next.channel)
    return false;
  if (next.release === null) return prior.highest === next.highest;
  if (prior.highest === null) return true;
  return (
    compare(next.release.version, prior.highest) > 0 || JSON.stringify(prior.release) === JSON.stringify(next.release)
  );
}
