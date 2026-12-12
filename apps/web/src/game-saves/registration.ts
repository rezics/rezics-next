import * as v from 'valibot';

export const gameSlug = v.pipe(v.string(), v.regex(/^[a-z][a-z0-9-]{0,47}$/));
export const gameOrigin = v.pipe(
  v.string(),
  v.maxLength(255),
  v.check((value) => {
    try {
      const url = new URL(value);
      // Only a dedicated DNS origin can be enrolled. Operators verify ownership and exclusive control.
      return (
        url.protocol === 'https:' &&
        value === url.origin &&
        /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(url.hostname) &&
        !/(^|\.)(localhost|local|internal|rezics\.com|itch\.zone)$/.test(url.hostname)
      );
    } catch {
      return false;
    }
  }),
);
const registry = v.pipe(
  v.array(
    v.strictObject({
      game: gameSlug,
      name: v.pipe(
        v.string(),
        v.minLength(1),
        v.maxLength(100),
        v.check(
          (value) =>
            value === value.trim() && !/[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/.test(value),
        ),
      ),
      origin: gameOrigin,
      retired: v.optional(v.boolean(), false),
    }),
  ),
  v.maxLength(64),
);
export type GameRegistration = v.InferOutput<typeof registry>[number];

export function registeredGames(config: string | undefined, website: string): GameRegistration[] {
  if (!config) return [];
  if (config.length > 32768) throw new Error('Game registry is too large');
  const games = v.parse(registry, JSON.parse(config));
  const slugs = new Set<string>();
  const origins = new Set([website]);
  for (const { game, origin } of games) {
    if (slugs.has(game) || origins.has(origin)) throw new Error('Ambiguous game registration');
    slugs.add(game);
    origins.add(origin);
  }
  return games;
}

// Changing a display name preserves saves. An origin change cannot inherit the previous publisher's records.
export async function gameSaveKey({ game, origin }: Pick<GameRegistration, 'game' | 'origin'>): Promise<string> {
  const identity = JSON.stringify(['rezics.game-saves.v1', game, origin]);
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(identity)), 0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}
