/** A reader's own bookmark. Never resolve a destination, truncate a query or read a document. */
export function ficSourceLink(value: string): string | undefined {
  if (value.length > 2048 || !/^https:\/\/[^/?#]+\/[^/?#]/i.test(value)) return;
  if (/[\s\\?#\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) return;
  if (/%(?![\da-f]{2})|%(?:0[\da-f]|1[\da-f]|23|25|2f|3f|5c|7f)/i.test(value)) return;
  const parts = /^https:\/\/([a-z0-9.-]+)(\/.*)$/i.exec(value);
  if (!parts || parts[1]!.length > 253) return;
  const site = parts[1]!.toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,63}$/.test(site)) return;
  if (site.split('.').some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) return;
  if (/\.(?:local|localhost|internal|lan|home|onion|arpa)$/.test(site)) return;
  if (/(?:^|\.)(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|ow\.ly|is\.gd|buff\.ly|shorturl\.at)$/.test(site)) return;
  try {
    const path = decodeURIComponent(parts[2]!);
    if (
      /\/(?:\.{1,2}|redirect|redirector|oauth|authorize|login|signin|invite|reset-password|session|token)(?:\/|$)/i.test(
        path,
      )
    )
      return;
    if (/[\p{Cc}\p{Cf}]|https?:\/\//iu.test(path)) return;
    const url = new URL(value);
    if (url.hostname !== site || url.href.length > 2048) return;
    return url.href;
  } catch {
    return;
  }
}

export function isFicSource(value: string): boolean {
  return ficSourceLink(value) === value;
}

/** Connect transfers one reviewed address, without a page title, login, tab identifier or reader. */
export function ficLinkFile(source: string): { format: 'rezics-fic-link-v1'; source: string } | undefined {
  if (isFicSource(source)) return { format: 'rezics-fic-link-v1', source };
}

/** Public author notices are separate from readers' private bookmarks. Each edition needs its own review. */
export type FicSourceNotice = {
  source: string;
  authorId: string;
  postId: string;
  threadId: string;
  revisionId: string;
};
const routed = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** A small, operator-reviewed pilot. A bad binding cannot silently approve a prefix or part of a batch.
 * Dropping a row suspends that edition. Removing a host stops every destination on it. */
export function reviewedFicSources(raw: unknown): readonly FicSourceNotice[] {
  if (typeof raw !== 'string' || !raw || raw.length > 32768) return [];
  try {
    const data: unknown = JSON.parse(raw);
    if (
      !data ||
      typeof data !== 'object' ||
      Object.keys(data).length !== 2 ||
      !('hosts' in data) ||
      !('notices' in data)
    )
      return [];
    if (
      !Array.isArray(data.hosts) ||
      !Array.isArray(data.notices) ||
      data.hosts.length > 32 ||
      data.notices.length > 64
    )
      return [];
    const hosts = new Set<string>();
    for (const host of data.hosts) {
      if (
        typeof host !== 'string' ||
        hosts.has(host) ||
        !isFicSource('https://' + host + '/work') ||
        new URL('https://' + host).hostname !== host
      )
        return [];
      hosts.add(host);
    }
    const known = new Set<string>();
    const notices: FicSourceNotice[] = [];
    for (const item of data.notices) {
      if (
        !item ||
        typeof item !== 'object' ||
        Object.keys(item).length !== 5 ||
        typeof item.source !== 'string' ||
        !isFicSource(item.source) ||
        known.has(item.source) ||
        ![item.authorId, item.threadId, item.postId, item.revisionId].every(
          (id) => typeof id === 'string' && routed.test(id),
        )
      )
        return [];
      known.add(item.source);
      if (hosts.has(new URL(item.source).hostname)) notices.push(item);
    }
    return notices;
  } catch {
    return [];
  }
}

/** Admission alone never establishes access to a notice or its current revision. */
export function ficSourceNotice(link: string, binding: unknown): FicSourceNotice | undefined {
  if (isFicSource(link)) return reviewedFicSources(binding).find(({ source }) => source === link);
}
