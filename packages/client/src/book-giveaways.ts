import type { KernelClient } from './index.ts';

type API = KernelClient['bookGiveaways'];
export type BookGiveawayPage = NonNullable<Awaited<ReturnType<API['get']>>['data']>;
export type BookGiveaway = BookGiveawayPage['items'][number];
export type BookGiveawayCommand = {
  [K in 'enter' | 'withdraw' | 'publish' | 'draw' | 'claim']: { kind: K; key: string } & NonNullable<
    Parameters<API[K]['post']>[0]
  >;
}['enter' | 'withdraw' | 'publish' | 'draw' | 'claim'];
export type BookGiveawayDownload = { kind: 'download' } & NonNullable<Parameters<API['download']['post']>[0]>;

/** Intersect own-account suggestions with both gates and Book disclosure scope.
 * No additional discovery reads on installations without the optional mount. */
export async function bookGiveawayAccess(
  client: Pick<KernelClient, 'openapi.json'>,
  operations: ReadonlySet<string>,
  signal?: AbortSignal,
  directory?: 'browse' | 'stock',
) {
  const has = (name: string) => operations.has('book_giveaways.' + name);
  async function visible(name: 'browse' | 'stock') {
    if (!has(name)) return false;
    const operationId = 'book_giveaways.' + name;
    const result = await client['openapi.json'].get({
      query: { operationId, view: 'index' },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    if (result.error || !result.data) throw new Error('Giveaway discovery unavailable');
    return (
      result.data.paths[name === 'stock' ? '/v1/bookGiveaways/stock' : '/v1/bookGiveaways']?.get?.operationId ===
      operationId
    );
  }
  const [reader, publisher] = await Promise.allSettled([visible('browse'), visible('stock')]);
  const browse = reader.status === 'fulfilled' && reader.value;
  const stock = publisher.status === 'fulfilled' && publisher.value;
  // A missing publisher response should not interrupt an admitted reader and vice versa.
  if (reader.status === 'rejected' && directory === 'browse') throw reader.reason;
  if (publisher.status === 'rejected' && (directory === 'stock' || (!browse && directory === 'browse')))
    throw publisher.reason;
  if (!directory && !browse && !stock && (reader.status === 'rejected' || publisher.status === 'rejected'))
    throw new Error('Giveaway discovery unavailable');
  if (!browse && !stock) return null;
  return {
    browse,
    stock,
    enter: browse && has('enter'),
    withdraw: browse && has('withdraw'),
    claim: browse && has('claim'),
    download: browse && has('download'),
    publish: stock && has('publish'),
    draw: stock && has('draw'),
  };
}

export function sendBookGiveaway(
  client: Pick<KernelClient, 'bookGiveaways'>,
  command: BookGiveawayCommand,
  signal?: AbortSignal,
) {
  const fetch = { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) } as const;
  const options = { headers: { 'idempotency-key': JSON.stringify(command.key) }, fetch };
  const route = client.bookGiveaways;
  const { id, review, confirm } = command;
  switch (command.kind) {
    case 'publish': {
      const { startsAt, endsAt, copies, terms } = command;
      return route.publish.post({ id, review, confirm, startsAt, endsAt, copies, terms }, options);
    }
    case 'enter':
      return route.enter.post({ id, review, confirm }, options);
    case 'withdraw':
      return route.withdraw.post({ id, review, confirm, ticket: command.ticket }, options);
    case 'draw':
      return route.draw.post({ id, review, confirm }, options);
    case 'claim':
      return route.claim.post({ id, review, confirm, ticket: command.ticket }, options);
  }
}
