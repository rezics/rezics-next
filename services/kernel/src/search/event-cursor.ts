import { createHash, createHmac, randomBytes } from 'node:crypto';
import canonicalize from 'canonicalize';
import { EVENT_LIMITS } from '@rezics/filter';
import { routeOf } from '../route/contract.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { decodeSearchCursor, encodeSearchCursor, type SearchCursorBinding } from './cursor.ts';
import { invalid } from './request.ts';
import { restart } from './event-selections.ts';

export type EventPosition =
  | { mode: 'stream'; watermark: string; tuple: [string | null, string]; pending: string[] }
  | { mode: 'direct'; watermark: string; after: string }
  | { mode: 'prepare'; nonce: string; episode: string; step: number }
  | { mode: 'page'; nonce: string; episode: string; after: string; count: number; delivered: number };

function id(value: unknown): value is string {
  return typeof value === 'string' && routeOf(value) !== null;
}
function position(value: unknown): value is EventPosition {
  if (!value || typeof value !== 'object' || !('mode' in value)) return false;
  if (value.mode === 'stream' || value.mode === 'direct') {
    if (
      !('watermark' in value) ||
      typeof value.watermark !== 'string' ||
      !/^[0-9a-f]{64}\.[1-9][0-9]{0,18}$/.test(value.watermark)
    )
      return false;
    if (value.mode === 'direct') return 'after' in value && id(value.after);
    if (!('tuple' in value) || !Array.isArray(value.tuple) || value.tuple.length !== 2 || !id(value.tuple[1]))
      return false;
    const key = value.tuple[0];
    return (
      (key === null || (typeof key === 'string' && /^[0-9dpz-]{1,32}$/.test(key))) &&
      'pending' in value &&
      Array.isArray(value.pending) &&
      value.pending.length <= EVENT_LIMITS.page &&
      value.pending.every(id) &&
      new Set(value.pending).size === value.pending.length
    );
  }
  if (
    !('nonce' in value) ||
    typeof value.nonce !== 'string' ||
    !/^[0-9a-f]{64}$/.test(value.nonce) ||
    !('episode' in value) ||
    !id(value.episode)
  )
    return false;
  if (value.mode === 'prepare')
    return 'step' in value && typeof value.step === 'number' && Number.isSafeInteger(value.step) && value.step > 0;
  return (
    value.mode === 'page' &&
    'after' in value &&
    id(value.after) &&
    'count' in value &&
    typeof value.count === 'number' &&
    Number.isSafeInteger(value.count) &&
    'delivered' in value &&
    typeof value.delivered === 'number' &&
    Number.isSafeInteger(value.delivered) &&
    value.delivered > 0 &&
    value.delivered < value.count
  );
}

export type EventIndex = { generation: number; indexUuid: string };

/** The encrypted cursor pins the query and reader independently of mutable source observations.
 * A changed input is an invalid cursor. A changed native observation requires a fresh first page. */
export async function openEventCursor(
  ring: KeyRing,
  binding: SearchCursorBinding,
  index: EventIndex | undefined,
  observation: unknown,
  now: number,
  cursor?: string,
) {
  const generation = index?.generation ?? 1;
  const basis = createHash('sha256').update(canonicalize(observation)!).digest('hex');
  let current: EventPosition | undefined;
  if (cursor !== undefined) {
    const decoded = await decodeSearchCursor(ring, binding, cursor, now);
    if (!decoded.ok) {
      if (decoded.reason === 'expired') restart();
      invalid('/cursor', 'invalid_format');
    }
    if (decoded.generation !== generation || decoded.indexUuid !== index?.indexUuid || decoded.after[0] !== basis)
      restart();
    const raw = decoded.after[1];
    if (decoded.after.length !== 2 || typeof raw !== 'string') invalid('/cursor', 'invalid_format');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      invalid('/cursor', 'invalid_format');
    }
    if (!position(parsed)) invalid('/cursor', 'invalid_format');
    current = parsed;
  }
  return {
    current,
    next(next: EventPosition) {
      return encodeSearchCursor(
        ring,
        binding,
        {
          generation,
          ...(index && { indexUuid: index.indexUuid }),
          after: [basis, JSON.stringify(next)],
        },
        now,
      );
    },
    order() {
      if (current && current.mode !== 'prepare' && current.mode !== 'page') restart();
      const nonce = current?.nonce ?? randomBytes(32).toString('hex');
      const key = ring.keys.get(ring.current);
      if (!key || key.length < 32) throw new TypeError('Missing Event commitment key');
      const commitment = createHmac('sha256', key)
        .update(canonicalize(['search.events.order.v1', binding, index ?? null, basis, nonce])!)
        .digest();
      return { nonce, commitment, resume: current };
    },
  };
}

export type EventCursor = Awaited<ReturnType<typeof openEventCursor>>;
