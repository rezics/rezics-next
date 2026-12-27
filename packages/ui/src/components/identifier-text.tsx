/** Compare only what a person can see together. Hidden IDs, revisions and private facts cannot break a tie. */
export function identityPeers<T>(
  items: readonly T[],
  id: (item: T) => string,
  visible: (item: T, index: number) => readonly (string | number | boolean | null | undefined)[],
) {
  const groups = new Map<string, Set<string>>();
  const peers = new Map<string, readonly string[]>();
  for (const [index, item] of items.entries()) {
    const key = JSON.stringify(
      visible(item, index).map((value) =>
        typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase() : value,
      ),
    );
    const group = groups.get(key);
    if (group) group.add(id(item));
    else groups.set(key, new Set([id(item)]));
  }
  for (const group of groups.values()) {
    if (group.size < 2) continue;
    const ids = [...group];
    for (const value of ids) {
      const earlier = peers.get(value);
      peers.set(value, earlier ? [...new Set([...earlier, ...ids])] : ids);
    }
  }
  return peers;
}

function characters(value: string) {
  if (/^\p{ASCII}+$/u.test(value) || typeof Intl.Segmenter !== 'function') return Array.from(value);
  return Array.from(new Intl.Segmenter().segment(value), (part) => part.segment);
}

const taggedDigest = /^sha256:[a-f0-9]{64}$/i;

/** Keep readable slugs intact. Only compare identities already disclosed together. */
export function shortenIdentifier(value: string, peers: readonly string[] = [], prefixLength?: number): string {
  // Prefix lookups need a contiguous, searchable value in the choice and its confirmation.
  if (prefixLength && prefixLength > 0 && Number.isInteger(prefixLength)) {
    let length = prefixLength;
    for (const peer of peers) {
      if (peer === value || !peer.startsWith(value.slice(0, length))) continue;
      while (length < value.length && peer[length] === value[length]) length++;
      if (length < value.length) length++;
    }
    return value.slice(0, length);
  }
  if (value.length <= 16) return value;
  // In an all-digest comparison the scheme consumes the entire prefix and identifies no release.
  if (
    taggedDigest.test(value) &&
    peers.every((peer) => taggedDigest.test(peer) && peer.startsWith(value.slice(0, 7)))
  ) {
    return shortenIdentifier(
      value.slice(7),
      peers.map((peer) => peer.slice(7)),
    );
  }
  const units = characters(value);
  if (units.length <= 16 || (units.length <= 32 && /[-_.:]/.test(value) && !/^[a-f\d-]+$/i.test(value))) return value;

  const start = units.slice(0, 4).join('');
  const end = units.slice(-6).join('');
  const limit = units.length - 6;
  const differences = new Set<number>();
  let countOmitted = false;
  // Each pair sharing both ends needs only its first differing character. Two
  // such differences can be hundreds of characters apart on imported keys.
  for (const peer of peers) {
    if (peer === value || !peer.startsWith(start) || !peer.endsWith(end)) continue;
    const other = characters(peer);
    const stop = Math.min(limit, other.length - 6);
    let index = 4;
    while (index < stop && other[index] === units[index]) index++;
    if (index < stop) differences.add(index);
    else if (units.length !== other.length) countOmitted = true;
  }
  // A run of repeated characters can differ only in length. Keep its omission explicit.
  const gap = (size: number) => (size === 0 ? '' : countOmitted ? `…(+${size})…` : '…');
  let next = 4;
  let text = start;
  for (const index of [...differences].sort((a, b) => a - b)) {
    text += gap(index - next) + units[index];
    next = index + 1;
  }
  text += gap(limit - next) + end;
  return text.length >= value.length || peers.includes(text) ? value : text;
}

/** Keep a selected abbreviation after the other rows leave the reader's observation. */
export function identifierPreview(value: string, peers: readonly string[]) {
  return { value, text: shortenIdentifier(value, peers) } as const;
}
