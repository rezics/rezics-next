import { steamResponse } from './steam-response.ts';
import { expect, test } from 'bun:test';
import { createSteamPlaytimeLookup } from '../../src/footprint/steam.ts';

const lookup = { steamId: '76561198000000000', appId: '123' };
const signal = new AbortController().signal;

test('Steam preview accepts only the selected title and preserves exact known zero', async () => {
  const found = createSteamPlaytimeLookup(
    'fixture-key',
    steamResponse(async (input, init) => {
      const url = new URL(String(input));
      expect(url.origin).toBe('https://api.steampowered.com');
      expect(JSON.parse(url.searchParams.get('input_json')!)).toMatchObject({
        steamid: lookup.steamId,
        appids_filter: [123],
      });
      expect(init?.redirect).toBe('error');
      return Response.json({
        response: {
          games: [
            { appid: 456, playtime_forever: 99 },
            { appid: 123, playtime_forever: 0 },
          ],
        },
      });
    }),
  );
  expect(await found(lookup, Date.now() + 1000, signal)).toBe(0);
  const hidden = createSteamPlaytimeLookup(
    'fixture-key',
    steamResponse(async () => Response.json({ response: {} })),
  );
  await expect(hidden(lookup, Date.now() + 1000, signal)).rejects.toMatchObject({ code: 'not_found' });
  const unavailable = createSteamPlaytimeLookup(
    'fixture-key',
    steamResponse(async () => new Response('', { status: 503 })),
  );
  await expect(unavailable(lookup, Date.now() + 1000, signal)).rejects.toMatchObject({
    code: 'dependency_unavailable',
  });
});
