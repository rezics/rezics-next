import * as v from 'valibot';
import { withManagedReadDeadline } from '../managed-read-deadline';
import { preferenceRetryDeadline, type SettingsAmbient } from '../ports/ambient';

const counter = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const version = { generation: counter, revision: counter };
const registration = v.strictObject({
  game: v.pipe(v.string(), v.nonEmpty()),
  name: v.pipe(v.string(), v.check((name) => !!name.trim())),
  origin: v.pipe(
    v.string(),
    v.url(),
    v.check((origin) => origin.startsWith('https://') && new URL(origin).origin === origin),
  ),
  retired: v.boolean(),
});
const registry = v.strictObject({
  games: v.pipe(
    v.array(registration),
    v.maxLength(64),
    v.check((games) => new Set(games.map(({ game }) => game)).size === games.length),
  ),
});
const listing = v.strictObject({
  ...version,
  writable: v.boolean(),
  slots: v.pipe(
    v.array(
      v.strictObject({
        name: v.pipe(v.string(), v.nonEmpty(), v.maxLength(48)),
        bytes: v.pipe(counter, v.maxValue(98_304)),
      }),
    ),
    v.maxLength(16),
    v.check((slots) => new Set(slots.map(({ name }) => name)).size === slots.length),
  ),
});

export type RegisteredGame = v.InferOutput<typeof registration>;
export type SaveListing = v.InferOutput<typeof listing>;
export type SaveRequest =
  | { op: 'games' }
  | { op: 'list'; target: RegisteredGame }
  | { op: 'clear'; target: RegisteredGame; reviewed: SaveListing };

export type SaveResult =
  | { state: 'games'; games: RegisteredGame[] }
  | { state: 'listed'; listing: SaveListing }
  | { state: 'cleared' }
  | { state: 'denied' | 'conflict' | 'failed' | 'uncertain'; retryAt: number };

export type SaveTransport = (path: string, init: RequestInit) => Promise<Response>;

function command(request: SaveRequest, ambient: SettingsAmbient) {
  if (request.op === 'games') return { op: request.op };
  const { game, origin } = request.target;
  if (request.op === 'list') return { op: request.op, game, origin };
  const { generation, revision } = request.reviewed;
  return { op: request.op, game, origin, generation, revision, key: ambient.id().toLowerCase() };
}

/** The registry origin identifies the reviewed game. It never becomes a fetch destination. */
export async function requestGameSaves(
  request: SaveRequest,
  token: string,
  ambient: SettingsAmbient,
  signal: AbortSignal,
  transport: SaveTransport = fetch,
): Promise<SaveResult> {
  let retryAt = 0;
  try {
    return await withManagedReadDeadline<SaveResult>(
      async (signal) => {
        const response = await transport('/api/game-saves', {
          method: 'POST',
          mode: 'same-origin',
          credentials: 'same-origin',
          cache: 'no-store',
          redirect: 'error',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
          body: JSON.stringify(command(request, ambient)),
          signal,
        });
        retryAt = preferenceRetryDeadline(response.headers.get('Retry-After') ?? undefined, ambient.now());
        if ([401, 403, 404].includes(response.status)) return { state: 'denied', retryAt };
        if (request.op === 'clear' && [409, 422].includes(response.status)) return { state: 'conflict', retryAt };
        if (response.status >= 400 && response.status < 500) return { state: 'failed', retryAt };
        if (response.status !== 200) throw new Error('Game saves unavailable');
        const data: unknown = await response.json();
        if (request.op === 'games') return { state: 'games', games: v.parse(registry, data).games };
        if (request.op === 'list') return { state: 'listed', listing: v.parse(listing, data) };
        const receipt = v.parse(v.strictObject(version), data);
        if (receipt.generation !== request.reviewed.generation || receipt.revision !== request.reviewed.revision + 1)
          return { state: 'uncertain', retryAt };
        return { state: 'cleared' };
      },
      signal,
      ambient.timer,
    );
  } catch {
    return { state: request.op === 'clear' ? 'uncertain' : 'failed', retryAt };
  }
}
