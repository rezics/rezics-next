import * as v from 'valibot';
import { gitHubRateLimitMessage } from './github-rate-limit.ts';

const topic = 'rezics-launcher-extension';
const pageSize = 20;
const maxBytes = 1024 * 1024;
const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const result = v.object({
  total_count: count,
  incomplete_results: v.boolean(),
  items: v.pipe(v.array(v.unknown()), v.maxLength(pageSize)),
});
const repository = v.object({
  id: v.pipe(count, v.minValue(1)),
  full_name: v.pipe(v.string(), v.regex(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u)),
  private: v.literal(false),
  archived: v.literal(false),
  disabled: v.literal(false),
  // GitHub can omit topic metadata on the repository search projection.
  topics: v.optional(v.pipe(v.array(v.string()), v.includes(topic))),
  description: v.nullable(v.string()),
});

class DiscoveryError extends Error {}

async function read(response: Response) {
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
    await response.body?.cancel();
    const limited = gitHubRateLimitMessage(response, 'searches');
    if (limited) throw new DiscoveryError(limited);
    if (response.status === 403) throw new DiscoveryError('GitHub denied this search (HTTP 403).');
    if (response.status !== 200)
      throw new DiscoveryError('GitHub search is unavailable (HTTP ' + response.status + ').');
    throw new DiscoveryError('GitHub returned an empty or oversized search response.');
  }
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  for await (const chunk of response.body) {
    if (chunk.byteLength > maxBytes - size) throw new DiscoveryError('The GitHub search response is too large.');
    bytes.set(chunk, size);
    size += chunk.byteLength;
  }
  try {
    return v.parse(result, JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))));
  } catch {
    throw new DiscoveryError('GitHub returned an invalid search response.');
  }
}

/** Discovery fetches public repository metadata. Release review is a separate explicit request. */
export async function searchMarketplace(
  query: string,
  page: number,
  options: { fetch?: typeof fetch; signal?: AbortSignal } = {},
) {
  if (typeof query !== 'string' || query.length > 80 || !/^[\p{Letter}\p{Mark}\p{Number} ._-]*$/u.test(query))
    throw new Error('Search GitHub with up to 80 letters, numbers, spaces, dots, dashes or underscores.');
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000 / pageSize) throw new Error('Invalid GitHub search page.');
  const terms = query.trim().split(/ +/u).filter(Boolean);
  if (terms.some((word) => /^(?:AND|OR|NOT)$|^-/u.test(word)))
    throw new Error('Use plain search words without GitHub search operators.');
  const url = new URL('https://api.github.com/search/repositories');
  url.searchParams.set('q', [...terms, 'topic:' + topic, 'archived:false', 'is:public'].join(' '));
  url.searchParams.set('per_page', String(pageSize));
  url.searchParams.set('page', String(page));
  if (!terms.length) url.searchParams.set('sort', 'updated');

  const timeout = AbortSignal.timeout(15_000);
  const signal = options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
  try {
    signal.throwIfAborted();
    const response = await (options.fetch ?? fetch)(url.href, {
      headers: {
        accept: 'application/vnd.github+json',
        'user-agent': 'REZICS-Launcher',
        'x-github-api-version': '2026-03-10',
      },
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      signal,
    });
    const data = await read(response);
    signal.throwIfAborted();
    const items = [];
    const seen = new Set<number>();
    for (const raw of data.items) {
      const parsed = v.safeParse(repository, raw);
      if (!parsed.success || seen.has(parsed.output.id)) continue;
      const { id, full_name, description } = parsed.output;
      seen.add(id);
      items.push({
        id,
        repository: full_name,
        description: (description ?? '')
          .replace(/[\p{Cc}\p{Bidi_Control}]/gu, ' ')
          .trim()
          .slice(0, 300),
      });
    }
    return {
      items,
      incomplete: data.incomplete_results || data.items.length !== items.length,
      more: page * pageSize < Math.min(1000, data.total_count),
    };
  } catch (error) {
    options.signal?.throwIfAborted();
    if (timeout.aborted) throw new Error('GitHub search timed out. Check your connection and retry.');
    if (error instanceof DiscoveryError) throw error;
    throw new Error('GitHub search failed. Check your connection and retry.');
  }
}
