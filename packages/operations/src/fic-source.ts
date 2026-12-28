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

/** Public author notices are separate from readers' private bookmarks. Each edition needs its own review. */
export type FicSourceNotice = { source: string; postId: string; threadId: string; revisionId: string };
const notices: readonly FicSourceNotice[] = [];

export function ficSourceNotice(link: string): FicSourceNotice | undefined {
  if (isFicSource(link)) return notices.find(({ source }) => source === link);
}

/** Admission alone never establishes access to a notice or its current revision. */
export function isSharedFicSource(value: string): boolean {
  return ficSourceNotice(value) !== undefined;
}
