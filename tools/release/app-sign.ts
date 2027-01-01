import { sign } from 'node:crypto';
import { readFileSync, lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { signingHome } from './operator.ts';
import {
  canReplace,
  day,
  maxBytes,
  verifyIndex,
  type ApplicationRelease,
  type Envelope,
  type Index,
  type Product,
  type Track,
} from '../../packages/updater/src/index.ts';

export function signed(product: Product, payload: string): Envelope {
  try {
    return signPayload(product, payload);
  } catch {
    throw Error('Application signing failed. Check the selected signing key and its ownership.');
  }
}

function signPayload(product: Product, payload: string): Envelope {
  const file = resolve(signingHome(), product + '.pem');
  const key = lstatSync(file);
  if (!key.isFile() || key.uid !== process.getuid!() || key.mode & 0o077)
    throw Error('Restrict the application key to its owner');
  return { payload, signature: sign(null, Buffer.from(payload), readFileSync(file)).toString('base64') };
}

export async function issue(
  product: Product,
  channel: Track,
  prior: Index | null,
  release: ApplicationRelease | null,
): Promise<Envelope> {
  if (!prior && release) throw Error('Initialize a new channel with an empty index');
  if (channel === 'stable' && release?.preview) throw Error('A testing preview cannot be signed for stable');
  const issued = Date.now();
  const index: Index = {
    schema: 1,
    product,
    channel,
    revision: (prior?.revision ?? 0) + 1,
    issued,
    expires: issued + (channel === 'nightly' && release ? 7 : 90) * day,
    highest: release?.version ?? prior?.highest ?? null,
    release,
  };
  if (prior && !canReplace(prior, index)) throw Error('A new release must advance the highest version');
  const envelope = signed(product, JSON.stringify(index));
  await verifyIndex(envelope, product, channel);
  if (Buffer.byteLength(JSON.stringify(envelope)) >= maxBytes) throw Error('Index exceeds the publishing limit');
  return envelope;
}
