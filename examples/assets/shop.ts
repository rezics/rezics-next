import { gamePackCandidate } from '@rezics/launcher-contract';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { downloadShopFile, uploadShopFile } from './shop-transfer.ts';
import { parseArgs } from 'node:util';
import {
  createKernelClient,
  reviewedLines,
  sellerSummary,
  type ShopProposal,
  type ShopSubmissionPage,
} from '@rezics/client';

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
      issue: text,
      diagnostic: text,
      revision: text,
      accept: { type: 'boolean' },
      stamp: text,
      price: text,
      active: text,
      units: text,
      sha256: text,
      size: text,
      output: text,
      resume: { type: 'boolean' },
      code: text,
      starts: text,
      ends: text,
      bps: text,
      clear: { type: 'boolean' },
      submission: text,
      replaces: text,
      subscription: text,
      review: text,
      renewal: text,
      proposal: text,
      input: text,
      fee: text,
      asset: text,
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
  const draft = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
  const promotion = () =>
    values.code === undefined ? {} : { code: required(values.code, /^[A-Z0-9][A-Z0-9_-]{2,31}$/, 'code') };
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
      commands: [
        'browse',
        'subscriptions',
        'subscribe',
        'cancel',
        'renew',
        'claim',
        'benefit',
        'orders',
        'sales',
        'quote',
        'checkout',
        'download',
        'pack',
        'settle',
        'refund',
        'support',
        'listing',
        'credit',
        'submit',
        'submissions',
        'upload',
        'consent',
        'withdraw',
      ],
      usage,
    };
  const shop = client();
  switch (action) {
    case 'subscriptions': {
      only('before');
      const query = values.before === undefined ? {} : { before: required(values.before, uuid, 'before') };
      return result(await shop.subscriptions.get({ query }));
    }
    case 'subscribe': {
      only('id', 'key', 'review', 'renewal', 'accept');
      const [planId, ...rest] = offers();
      if (!planId || rest.length || values.accept !== true)
        throw new ShopError('Review one plan and accept its terms.');
      const review = required(values.review, digest, 'review');
      const allowRenewal = required(values.renewal, /^(true|false)$/, 'renewal') === 'true';
      return result(
        await shop.subscriptions.post(
          { kind: 'subscribe', planId, review, allowRenewal, acceptTerms: true },
          command(),
        ),
      );
    }
    case 'claim':
    case 'cancel':
    case 'renew': {
      only('subscription', 'revision', 'key', 'accept', ...(action === 'claim' ? (['id'] as const) : []));
      if (values.accept !== true) throw new ShopError('Review the current subscription before using --accept.');
      const subscriptionId = required(values.subscription, uuid, 'subscription');
      const revision = Number(required(values.revision, /^[1-9][0-9]{0,9}$/, 'revision'));
      if (revision > 2147483647) throw new ShopError('Invalid --revision.');
      if (action === 'claim') {
        const [offerId, ...rest] = offers();
        if (!offerId || rest.length) throw new ShopError('Choose one included release.');
        return result(
          await shop.subscriptions.post(
            { kind: 'claim', subscriptionId, revision, offerId, acceptTerms: true },
            command(),
          ),
        );
      }
      return result(await shop.subscriptions.post({ kind: action, subscriptionId, revision }, command()));
    }
    case 'browse':
    case 'orders':
    case 'sales': {
      if (action === 'orders' && values.order !== undefined) {
        only('order');
        const page = result(await shop.get({ query: { orderId: required(values.order, uuid, 'order') } }));
        return { assetId: page.assetId, orders: page.orders, next: page.next };
      }
      only('before');
      const query = values.before === undefined ? {} : { before: required(values.before, uuid, 'before') };
      if (action === 'sales') {
        const page = result(await shop.sales.get({ query }));
        return { ...page, pageSummary: sellerSummary(page) };
      }
      const page = result(await shop.get({ query }));
      if (action === 'browse') return page;
      return { assetId: page.assetId, orders: page.orders, next: page.next };
    }
    case 'quote': {
      only('id', 'code');
      const ids = offers();
      const quote = result(await shop.quote.post({ ids, ...promotion() }));
      const page = result(await shop.get({ query: {} }));
      const review = reviewedLines(page, quote, ids);
      if (!review) throw new ShopError('Offer details changed. Request and review a new quote.');
      return { ids, ...quote, feeBps: page.feeBps, review };
    }
    case 'checkout': {
      only('id', 'quote', 'accept', 'key', 'code');
      if (values.accept !== true) throw new ShopError('Review every line and license before using --accept.');
      const quote = required(values.quote, digest, 'quote');
      // Re-send the exact reviewed intent even after an uncertain commit. Never quote again on retry.
      return result(await shop.checkout.post({ ids: offers(), quote, acceptTerms: true, ...promotion() }, command()));
    }
    case 'support': {
      only('order', 'revision', 'key', 'issue', 'diagnostic');
      const orderId = required(values.order, uuid, 'order');
      const revision = Number(required(values.revision, /^[1-9][0-9]{0,9}$/, 'revision'));
      const issue = values.issue;
      const diagnostic = values.diagnostic ?? 'none';
      if (
        revision > 2147483647 ||
        (issue !== 'file' && issue !== 'launch' && issue !== 'refund') ||
        (diagnostic !== 'none' && diagnostic !== 'web' && diagnostic !== 'cli' && diagnostic !== 'launcher')
      )
        throw new ShopError('Choose an order issue and an optional delivery method.');
      return result(await shop.orders.post({ kind: 'support', orderId, revision, issue, diagnostic }, command()));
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
      only('id', 'stamp', 'price', 'active', 'key', 'bps', 'starts', 'ends', 'clear');
      const ids = offers();
      if (ids.length !== 1) throw new ShopError('Select one --id for listing.');
      const stamp = required(values.stamp, digest, 'stamp');
      const price = required(values.price, amount, 'price');
      const active = required(values.active, /^(true|false)$/, 'active') === 'true';
      const scheduled = values.bps !== undefined || values.starts !== undefined || values.ends !== undefined;
      if (scheduled && values.clear) throw new ShopError('Choose a sale or --clear.');
      const timestamp = /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$/;
      const change = scheduled
        ? {
            sale: {
              bps: Number(required(values.bps, /^[1-9][0-9]{0,3}$/, 'bps')),
              startsAt: required(values.starts, timestamp, 'starts'),
              endsAt: required(values.ends, timestamp, 'ends'),
            },
          }
        : values.clear
          ? { sale: null }
          : {};
      return result(await shop.listing.post({ id: ids[0]!, stamp, price, active, ...change }, command()));
    }
    case 'pack': {
      only('id', 'stamp', 'sha256', 'order', 'subscription', 'output', 'resume');
      const ids = offers();
      const stamp = required(values.stamp, digest, 'stamp');
      const sha256 = required(values.sha256, digest, 'sha256');
      const page = result(await shop.get({ query: {} }));
      const offer = page.offers.find((row) => row.id === ids[0] && row.stamp === stamp);
      const file = offer?.files.find((row) => row.sha256 === sha256);
      const source = offer?.delivery;
      if (ids.length !== 1 || !offer || !file || !gamePackCandidate(file) || !source)
        throw new ShopError('Review the exact licence, delivery source and ZIP file up to 128 MiB in browse.');
      if (
        source.kind === 'order'
          ? values.order !== source.orderId || values.subscription !== undefined
          : values.subscription !== source.subscriptionId || values.order !== undefined
      )
        throw new ShopError('Choose only the exact order or subscription shown by this offer.');
      const { id, productId, targetId, version, license, title, requires } = offer;
      const receipt = { id, productId, targetId, version, license, title, requires, stamp, file, source };
      if (values.output === undefined && !values.resume) return { review: receipt };
      if (!values.output?.toLowerCase().endsWith('.zip')) throw new ShopError('Choose --output ending in .zip.');
      await downloadShopFile(file, values.output, values.resume === true, async (offset) =>
        source.kind === 'order'
          ? result(await shop.file.post({ orderId: source.orderId, sha256, offset }))
          : result(await shop.benefit.post({ subscriptionId: source.subscriptionId, offerId: id, sha256, offset })),
      ).catch((error) => {
        if (error instanceof ShopError) throw error;
        throw new ShopError('Review delivery and the destination. Use --resume for partial downloads.');
      });
      return { receipt };
    }
    case 'benefit':
    case 'download': {
      only(
        'sha256',
        'size',
        'output',
        'resume',
        ...(action === 'download' ? (['order'] as const) : (['subscription', 'id'] as const)),
      );
      const orderId = action === 'download' ? required(values.order, uuid, 'order') : undefined;
      const subscriptionId = action === 'benefit' ? required(values.subscription, uuid, 'subscription') : undefined;
      const ids = action === 'benefit' ? offers() : [];
      if (ids.length > 1) throw new ShopError('Choose one included release.');
      const sha256 = required(values.sha256, digest, 'sha256');
      const size = Number(required(values.size, /^[1-9][0-9]{0,9}$/, 'size'));
      const output = values.output;
      if (!output?.trim()) throw new ShopError('Choose a new --output file.');
      await downloadShopFile({ sha256, size }, output, values.resume === true, async (offset) =>
        orderId
          ? result(await shop.file.post({ orderId, sha256, offset }))
          : result(await shop.benefit.post({ subscriptionId: subscriptionId!, offerId: ids[0]!, sha256, offset })),
      ).catch((error) => {
        if (error instanceof ShopError) throw error;
        throw new ShopError(
          'Check the destination and file pins. Retry a partial file with --resume or use a fresh path.',
        );
      });
      return { orderId, subscriptionId, offerId: ids[0], sha256, size, output };
    }
    case 'submissions': {
      only('before');
      const query = values.before ? { before: required(values.before, draft, 'before') } : {};
      return result(await shop.submissions.get({ query }));
    }
    case 'submit': {
      only('submission', 'proposal', 'accept', 'fee', 'asset', 'replaces');
      if (!values.accept || !values.proposal)
        throw new ShopError('Review the proposal and creator agreement before using --accept.');
      const submissionId = required(values.submission, draft, 'submission');
      const expectedAssetId = required(values.asset, /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/, 'asset');
      const expectedFeeBps = Number(required(values.fee, /^(0|[1-9][0-9]{0,4})$/, 'fee'));
      const file = await open(values.proposal, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size > 65536) throw new ShopError('Choose a proposal JSON file up to 64 KiB.');
        const proposal: ShopProposal = JSON.parse(await file.readFile('utf8'));
        return result(
          await shop.submissions.post({
            kind: 'submit',
            proposal,
            submissionId,
            expectedAssetId,
            expectedFeeBps,
            ...(values.replaces ? { replaces: required(values.replaces, draft, 'replaces') } : {}),
          }),
        );
      } finally {
        await file.close();
      }
    }
    case 'consent':
    case 'withdraw': {
      only('submission', 'stamp', 'accept');
      if (!values.accept) throw new ShopError('Review the draft before using --accept.');
      const submissionId = required(values.submission, draft, 'submission');
      const stamp = required(values.stamp, digest, 'stamp');
      return result(await shop.submissions.post({ kind: action, submissionId, stamp }));
    }
    case 'upload': {
      only('submission', 'stamp', 'sha256', 'input');
      if (!values.input) throw new ShopError('Select a local --input file.');
      const submissionId = required(values.submission, draft, 'submission');
      const stamp = required(values.stamp, digest, 'stamp');
      const sha256 = required(values.sha256, digest, 'sha256');
      let before: string | null = null;
      for (let i = 0; i < 128; i++) {
        const page: ShopSubmissionPage = result(await shop.submissions.get({ query: before ? { before } : {} }));
        const current = page.submissions.find((row) => row.submissionId === submissionId && row.stamp === stamp);
        const file = current?.proposal.files.find((row) => row.sha256 === sha256);
        const part = current?.files.find((row) => row.sha256 === sha256);
        if (current && file && part) {
          let receipt = current;
          await uploadShopFile(file, values.input, Number(part.received), async (offset, data) => {
            receipt = result(
              await shop.submissions.post({ kind: 'upload', submissionId, stamp, sha256, offset, data }),
            );
          });
          return receipt;
        }
        before = page.next;
        if (!before) break;
      }
      throw new ShopError('Review the submission and file pins again.');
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
