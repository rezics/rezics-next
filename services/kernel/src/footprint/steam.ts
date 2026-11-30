import { ProblemError } from '../http/problem-error.ts';

export function createSteamPlaytimeLookup(key: string, fetcher: typeof fetch = fetch) {
  return async (input: { steamId: string; appId: string }, deadline: number, signal: AbortSignal) => {
    const steamId = BigInt(input.steamId);
    const appId = Number(input.appId);
    if (steamId > 18_446_744_073_709_551_615n || appId > 4_294_967_295) throw new ProblemError('invalid_request');
    const url = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/');
    url.searchParams.set('key', key);
    url.searchParams.set(
      'input_json',
      JSON.stringify({
        steamid: input.steamId,
        appids_filter: [appId],
        include_played_free_games: true,
      }),
    );
    const remaining = Math.min(deadline - Date.now(), 5000);
    if (remaining <= 0) throw new ProblemError('deadline_exceeded');
    const unavailable = () => new ProblemError('dependency_unavailable');
    let payload: unknown;
    try {
      const response = await fetcher(url, {
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(remaining)]),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw unavailable();
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let bytes = 0;
      let body = '';
      try {
        for (;;) {
          const read = await reader.read();
          if (read.done) break;
          bytes += read.value.byteLength;
          if (bytes > 16_384) throw unavailable();
          body += decoder.decode(read.value, { stream: true });
        }
        payload = JSON.parse(body + decoder.decode());
      } finally {
        await reader.cancel().catch(() => {});
      }
    } catch {
      throw unavailable();
    }
    if (
      !payload ||
      typeof payload !== 'object' ||
      !('response' in payload) ||
      !payload.response ||
      typeof payload.response !== 'object'
    )
      throw unavailable();
    if (!('games' in payload.response)) throw new ProblemError('not_found');
    const games = payload.response.games;
    if (!Array.isArray(games)) throw unavailable();
    const game = games.find(
      (object: unknown) => object && typeof object === 'object' && 'appid' in object && object.appid === appId,
    );
    if (!game) throw new ProblemError('not_found');
    const minutes: unknown = game.playtime_forever;
    if (typeof minutes !== 'number' || !Number.isSafeInteger(minutes) || minutes < 0 || minutes > 525960000)
      throw unavailable();
    return minutes * 60;
  };
}

export type SteamPlaytimeLookup = ReturnType<typeof createSteamPlaytimeLookup>;
