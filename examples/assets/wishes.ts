import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { createKernelClient, wishlistPrices, priceDrops } from '@rezics/client';

async function main() {
  const { values } = parseArgs({ options: { watch: { type: 'string' } } });
  const seconds = values.watch === undefined ? 0 : Number(values.watch);
  if (values.watch !== undefined && (!Number.isSafeInteger(seconds) || seconds < 60 || seconds > 86400))
    throw new Error('Choose 60 to 86400 seconds.');
  const origin = process.env.REZICS_ASSET_SHOP_ORIGIN,
    token = process.env.REZICS_ASSET_SHOP_TOKEN;
  if (!origin || !URL.canParse(origin) || !token || /\s/.test(token))
    throw new Error('Supply the trusted shop host and a scoped Library reader token.');
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Supply a bare HTTPS or local loopback origin.');
  const client = createKernelClient(origin, {
    headers: { authorization: 'Bearer ' + token },
    fetch: ((request, init) => {
      const target = new URL(request instanceof Request ? request.url : String(request));
      if (
        target.origin !== origin ||
        !/^\/v1\/(libraryLabels|libraryLabelAssignments|assetShop)\/?$/.test(target.pathname) ||
        (init?.method ?? 'GET').toUpperCase() !== 'GET'
      )
        throw new Error('Unexpected wishlist destination.');
      return fetch(request, {
        ...init,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
    }) as typeof fetch,
  });
  let previous: Awaited<ReturnType<typeof wishlistPrices>> | undefined;
  do {
    const next = await wishlistPrices(client);
    const observedAt = new Date().toISOString();
    if (!previous || previous.labelId !== next.labelId) {
      console.log(JSON.stringify({ observedAt, prices: next.prices.map(({ identity, ...row }) => row) }));
    } else {
      for (const drop of priceDrops(previous.prices, next.prices)) console.log(JSON.stringify({ observedAt, drop }));
    }
    previous = next;
    if (seconds) await delay(seconds * 1000);
  } while (seconds);
}
try {
  await main();
} catch {
  console.error('Cannot observe wishlist prices. Check the origin, access, interval and 20-page limit.');
  process.exitCode = 1;
}
