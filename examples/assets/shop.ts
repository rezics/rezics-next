import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { createKernelClient, reviewedLines, verifiedShopFile } from '@rezics/client';

class ShopError extends Error {}

function client() {
  // The operator supplies a trusted pair. Neither argv nor product metadata can choose a host.
  const origin = process.env.REZICS_ASSET_SHOP_ORIGIN;
  const token = process.env.REZICS_ASSET_SHOP_TOKEN;
  const url = origin && URL.canParse(origin) ? new URL(origin) : null;
  if (
    !url ||
    url.origin !== origin ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))
  ) {
    throw new ShopError(
      'Set REZICS_ASSET_SHOP_ORIGIN to a bare HTTPS or loopback HTTP origin without a trailing slash.',
    );
  }
  if (!token || /\s/.test(token)) throw new ShopError('Supply a test account access token in REZICS_ASSET_SHOP_TOKEN.');
  return createKernelClient(origin, {
    headers: { authorization: 'Bearer ' + token },
    fetch: ((input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      if (target.origin !== origin || !/^\/v1\/assetShop(?:\/|$)/.test(target.pathname))
        throw new ShopError('Unexpected shop destination.');
      return fetch(input, {
        ...init,
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15_000),
      });
    }) as typeof fetch,
  }).assetShop;
}

function result<T>({ status, data }: { status: number; data: T }): NonNullable<T> {
  if (status !== 200) throw new ShopError(`Shop request failed (HTTP ${status}).`);
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new ShopError('Unexpected reply. Retry writes only with the original arguments and key.');
  return data;
}

const text = { type: 'string' } as const;
const digest = /^[a-f0-9]{64}$/;
const amount = /^[1-9][0-9]{0,14}$/;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const usage = 'See examples/assets/SHOP.md for commands and required arguments.';

async function run() {
  const [action, ...args] = process.argv.slice(2);
  const { values, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      id: { ...text, multiple: true },
      before: text,
      quote: text,
      key: text,
      order: text,
      revision: text,
      accept: { type: 'boolean' },
      stamp: text,
      price: text,
      active: text,
      units: text,
      sha256: text,
      size: text,
      output: text,
    },
  });
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option' || (token.name !== 'id' && seen.has(token.name))) throw new ShopError(usage);
    seen.add(token.name);
  }
  function only(...allowed: (keyof typeof values)[]) {
    if (Object.keys(values).some((key) => !allowed.includes(key as keyof typeof values))) throw new ShopError(usage);
  }
  function required(value: string | undefined, pattern: RegExp, name: string) {
    if (!value || !pattern.test(value)) throw new ShopError(`Missing or invalid --${name}.`);
    return value;
  }
  function command() {
    const key = required(values.key, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'key');
    return { headers: { 'idempotency-key': JSON.stringify(key) } };
  }
  function offers() {
    const ids = values.id ?? [];
    if (
      !ids.length ||
      ids.length > 8 ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => !/^[a-z0-9][a-z0-9._-]{0,63}$/.test(id))
    )
      throw new ShopError('Supply one to eight distinct --id values.');
    return ids;
  }

  if (!action || action === 'help' || action === '--help')
    return {
      commands: ['browse', 'orders', 'sales', 'quote', 'checkout', 'download', 'settle', 'refund', 'listing', 'credit'],
      usage,
    };
  const shop = client();
  switch (action) {
    case 'browse':
    case 'orders':
    case 'sales': {
      only('before');
      const query = values.before === undefined ? {} : { before: required(values.before, uuid, 'before') };
      if (action === 'sales') return result(await shop.sales.get({ query }));
      const page = result(await shop.get({ query }));
      if (action === 'browse') return page;
      return { assetId: page.assetId, orders: page.orders, next: page.next };
    }
    case 'quote': {
      only('id');
      const ids = offers();
      const quote = result(await shop.quote.post({ ids }));
      const page = result(await shop.get({ query: {} }));
      const review = reviewedLines(page, quote, ids);
      if (!review) throw new ShopError('Offer details changed. Request and review a new quote.');
      return { ids, ...quote, feeBps: page.feeBps, review };
    }
    case 'checkout': {
      only('id', 'quote', 'accept', 'key');
      if (values.accept !== true) throw new ShopError('Review every line and license before using --accept.');
      const quote = required(values.quote, digest, 'quote');
      // Re-send the exact reviewed intent even after an uncertain commit. Never quote again on retry.
      return result(await shop.checkout.post({ ids: offers(), quote, acceptTerms: true }, command()));
    }
    case 'settle':
    case 'refund':
    case 'credit': {
      only('order', 'revision', 'key', ...(action === 'credit' ? (['units'] as const) : []));
      const orderId = required(values.order, uuid, 'order');
      const revision = Number(required(values.revision, /^[1-9][0-9]{0,9}$/, 'revision'));
      if (revision > 2147483647) throw new ShopError('Invalid --revision.');
      if (action === 'credit')
        return result(
          await shop.credit.post(
            { kind: action, orderId, revision, units: required(values.units, amount, 'units') },
            command(),
          ),
        );
      return result(await shop.orders.post({ kind: action, orderId, revision }, command()));
    }
    case 'listing': {
      only('id', 'stamp', 'price', 'active', 'key');
      const ids = offers();
      if (ids.length !== 1) throw new ShopError('Select one --id for listing.');
      const stamp = required(values.stamp, digest, 'stamp');
      const price = required(values.price, amount, 'price');
      const active = required(values.active, /^(true|false)$/, 'active') === 'true';
      return result(await shop.listing.post({ id: ids[0]!, stamp, price, active }, command()));
    }
    case 'download': {
      only('order', 'sha256', 'size', 'output');
      const orderId = required(values.order, uuid, 'order');
      const sha256 = required(values.sha256, digest, 'sha256');
      const size = Number(required(values.size, /^[1-9][0-9]{0,7}$/, 'size'));
      const output = values.output;
      if (!output?.trim()) throw new ShopError('Choose a new --output file.');
      const file = await verifiedShopFile({ sha256, size }, async (offset) =>
        result(await shop.file.post({ orderId, sha256, offset })),
      ).catch((error) => {
        if (error instanceof ShopError) throw error;
        throw new ShopError('Delivery or integrity check failed. No file was written.');
      });
      await writeFile(output, new Uint8Array(await file.arrayBuffer()), { flag: 'wx', mode: 0o600 }).catch(() => {
        throw new ShopError('Cannot create the output file. Check the directory and choose a new filename.');
      });
      return { orderId, sha256, size, output };
    }
    default:
      throw new ShopError(usage);
  }
}

try {
  console.log(JSON.stringify(await run(), null, 2));
} catch (error) {
  // Do not echo argv, raw transport errors, response bodies or credentials.
  console.error(error instanceof ShopError ? error.message : 'Invalid arguments or transport failure. ' + usage);
  process.exitCode = 1;
}
