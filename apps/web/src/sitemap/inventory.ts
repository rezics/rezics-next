import type { SitemapStore } from './export.ts';
import { indexFooter, indexHeader, maxBytes, maxIndexEntries } from './pack.ts';
import { assertOrigin, utcLastmod } from './xml.ts';

export const groupSize = 100;
const windowBytes = 24_576;

export type IndexPosition = { offset: number; count: number };

// Read only the flat ASCII format emitted by sitemapIndexXml. Seek to the first unconsumed
// entry, so a split tag needs no parser state and a retry can repeat the same exact range.
export async function readIndexPage(
  store: SitemapStore,
  key: string,
  etag: string,
  position: IndexPosition = { offset: 0, count: 0 },
): Promise<{ keys: string[]; next: IndexPosition | null }> {
  const { offset, count } = position;
  const invalid = () => new Error(`Invalid sitemap inventory ${key} at byte ${offset}`);
  if (
    !etag ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= maxBytes ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    count > maxIndexEntries ||
    (offset === 0) !== (count === 0)
  )
    throw invalid();
  // One byte of lookahead distinguishes a complete closing tag at the boundary from trailing data.
  const bytes = await store.get(key, { etag, maxBytes, range: { offset, length: windowBytes + 1 } });
  if (!bytes?.length || bytes.length > windowBytes + 1 || bytes.some((byte) => byte > 127)) throw invalid();
  const text = new TextDecoder().decode(bytes);
  if (offset === 0 && !text.startsWith(indexHeader)) throw invalid();
  let consumed = offset === 0 ? indexHeader.length : 0;
  const entry =
    /<sitemap><loc>(https:\/\/[^/<]+)\/sitemap-([a-z]+)-([0-9a-f]{24})\.xml\.gz<\/loc><lastmod>([^<]+)<\/lastmod><\/sitemap>/y;
  const keys: string[] = [];
  while (keys.length < groupSize) {
    entry.lastIndex = consumed;
    const match = entry.exec(text);
    if (!match) break;
    assertOrigin(match[1]!);
    if (utcLastmod(match[4]!) !== match[4] || count + keys.length >= maxIndexEntries) throw invalid();
    keys.push(`shards/${match[2]}-${match[3]}.xml.gz`);
    consumed = entry.lastIndex;
  }
  if (bytes.length <= windowBytes && text.slice(consumed) === indexFooter && count + keys.length > 0)
    return { keys, next: null };
  if (keys.length === 0 || (keys.length < groupSize && bytes.length <= windowBytes)) throw invalid();
  return { keys, next: { offset: offset + consumed, count: count + keys.length } };
}
