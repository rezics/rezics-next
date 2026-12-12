export type PurchaseChannel = Readonly<{
  platform: string;
  url: string;
  itemId?: string;
  market?: string;
  language?: string;
}>;

/** A catalogue assertion is an untrusted outbound link. Always display the parsed host. */
export function purchaseDestination(value: string): URL | null {
  if (
    !/^https:\/\/[^/?#@]+(?:[/?#]|$)/iu.test(value) ||
    /[\\\s\p{Cc}\p{Bidi_Control}]/u.test(value)
  )
    return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
  const host = url.hostname.replace(/\.$/, '');
  if (!host.includes('.') || /(?:\.localhost|\.local|\.\d+)$/i.test(host)) return null;
  return url;
}
