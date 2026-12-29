import { catalogueWebUrl } from '@rezics/definitions/contract';
import { galleryVideoKey, parseGalleryVideo } from '@rezics/ui/gallery';

type Part = WatchEvidence & {
  property: { id: string; data_type?: string };
  value: { type: string; content?: unknown };
};
export type WatchDestinations = ReadonlySet<string> | undefined;
export type WatchEvidence = { watchDestination?: true };

/** Compare destinations without granting an embed, fetching a URL or following a redirect. */
function destinationKey(value: unknown) {
  const url = catalogueWebUrl(value);
  if (!url) return;
  url.hash = '';
  const source = parseGalleryVideo(url);
  if (source?.provider === 'youtube') return galleryVideoKey(source);
  // A citation can name the equivalent embed or a non-HTTPS provider address. Use the
  // player's own host and video ID checks even for these non-playable spellings.
  if (!url.port && (url.protocol === 'http:' || url.pathname.startsWith('/embed/') || url.pathname.endsWith('/'))) {
    const candidate = new URL(url);
    candidate.protocol = 'https:';
    candidate.pathname = candidate.pathname.replace(/\/$/, '');
    if (candidate.pathname.startsWith('/embed/')) {
      if (candidate.hostname === 'www.youtube-nocookie.com' || candidate.hostname === 'youtube-nocookie.com')
        candidate.hostname = 'www.youtube.com';
      candidate.pathname = candidate.pathname.replace(/^\/embed\//, '/shorts/');
    }
    const provider = parseGalleryVideo(candidate);
    if (provider?.provider === 'youtube') return galleryVideoKey(provider);
  }
  return source ? galleryVideoKey(source) : url.href;
}

/** Build once per reading, before selecting fields. A citation can be shared by several assertions. */
export function watchDestinations(rows: readonly Part[] | undefined): WatchDestinations {
  if (!rows?.length) return;
  const keys = new Set<string>();
  for (const { property, value } of rows) {
    if (
      property.id !== 'rezics:watchUrl' ||
      (property.data_type !== undefined && property.data_type !== 'url') ||
      value.type !== 'value'
    )
      continue;
    const key = destinationKey(value.content);
    if (key) keys.add(key);
  }
  return keys.size ? keys : undefined;
}

export function isWatchDestination(keys: WatchDestinations, value: unknown) {
  if (!keys) return false;
  const key = destinationKey(value);
  return key !== undefined && keys.has(key);
}

/** Carry only the display decision through bounded evidence projections. Never send other watch addresses. */
export function watchEvidence<T extends Part>(part: T, keys: WatchDestinations): T & WatchEvidence {
  if (part.property.data_type === 'url' && part.value.type === 'value' && isWatchDestination(keys, part.value.content))
    return { ...part, watchDestination: true };
  return part;
}

/** Keep the selected assertion's id and all citation groups intact in value and proposal readers. */
export function statementEvidence<T extends Part & { qualifiers: Part[]; references: { parts: Part[] }[] }>(
  statement: T,
  keys: WatchDestinations,
): T {
  if (!keys) return statement;
  return {
    ...watchEvidence(statement, keys),
    qualifiers: statement.qualifiers.map((part) => watchEvidence(part, keys)),
    references: statement.references.map((reference) => ({
      ...reference,
      parts: reference.parts.map((part) => watchEvidence(part, keys)),
    })),
  };
}
