import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { createKernelClient, type KernelClient } from '@rezics/client';
import { readWithin } from '../../../kernel/read-deadline';
import { searchReadTimeout } from '../../../search/search-read-timeout';
import { candidateContext } from '../candidate-context';
import { readPublicOverview } from '../public-overview';
import { comparisonSearch, type ComparisonSearch } from './address';
import { comparisonOverview, type ComparisonLabels } from './projection';
import { comparisonReading } from './reading';
import { comparisonLanguage } from './sdk-words';
import { comparisonText } from './text';

export type ComparisonSelection = ComparisonSearch & { left: string; right: string };
export type ComparisonReview = { prepared: string; digest: string };
export type ComparisonHost = {
  kernelOrigin: string;
  webOrigin: string;
  locale: string;
  signal?: AbortSignal;
  review?: ComparisonReview;
};
type Source = { id: string; revision: number };
export type ComparisonExport =
  | { status: 'ready'; text: string; sources: [Source, Source]; review: ComparisonReview }
  | { status: 'invalid' | 'unavailable' | 'cancelled' | 'changed' };

function origin(input: string) {
  if (typeof input !== 'string' || !URL.canParse(input)) return;
  const url = new URL(input);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (input === url.origin || input === url.origin + '/') return url.origin;
}

async function readEntry(
  client: KernelClient,
  id: string,
  locale: string,
  labels: ComparisonLabels,
  signal: AbortSignal,
) {
  const page = await readPublicOverview(client, id, locale, signal);
  if (!page) return;
  const current = comparisonOverview(page, id, { locale, context: candidateContext }, labels);
  if (!current || !Number.isSafeInteger(current.source.revision) || current.source.revision < 1) return;
  return current;
}

/** Reopen exactly two anonymous Global overviews. A reviewed export must reproduce the same bytes. */
export async function exportComparison(
  selection: ComparisonSelection,
  host: ComparisonHost,
): Promise<ComparisonExport> {
  if (!selection || !host) return { status: 'invalid' };
  const chosen = comparisonSearch(selection);
  const kernel = origin(host.kernelOrigin);
  const web = origin(host.webOrigin);
  const { locale, signal, review } = host;
  if (!kernel || !web || !chosen?.left || !chosen.right || chosen.story || chosen.left === chosen.right)
    return { status: 'invalid' };
  if (
    review !== undefined &&
    (!review ||
      typeof review.prepared !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(review.prepared) ||
      !Number.isFinite(Date.parse(review.prepared)) ||
      typeof review.digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(review.digest))
  )
    return { status: 'invalid' };

  const { left, right, view = 'all', needs } = chosen;
  const expected = review?.digest;
  const prepared = review && new Date(review.prepared);
  if (signal?.aborted) return { status: 'cancelled' };
  try {
    const language = await comparisonLanguage(locale);
    if (!language) return { status: 'invalid' };
    const { labels, words } = language;
    const client = createKernelClient(kernel);
    const [a, b] = await readWithin(
      (active) =>
        Promise.all([
          readEntry(client, left, locale, labels, active),
          readEntry(client, right, locale, labels, active),
        ]),
      signal,
      searchReadTimeout,
    );
    if (signal?.aborted) return { status: 'cancelled' };
    if (!a || !b) return { status: 'unavailable' };
    const reading = comparisonReading(
      words,
      { left: a.record, right: b.record },
      locale,
      view,
      candidateContext,
      undefined,
      needs,
    );
    const time = prepared ?? new Date();
    const text = comparisonText(reading, web, time);
    if (!text) return { status: 'unavailable' };
    const sources: [Source, Source] = [a.source, b.source];
    const digest = bytesToHex(sha256(utf8ToBytes(JSON.stringify([kernel, sources, a.release, b.release, text]))));
    if (expected && digest !== expected) return { status: 'changed' };
    return { status: 'ready', text, sources, review: { prepared: time.toISOString(), digest } };
  } catch {
    return { status: signal?.aborted ? 'cancelled' : 'unavailable' };
  }
}
