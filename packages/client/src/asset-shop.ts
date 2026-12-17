import type { KernelClient } from './index.ts';

type Shop = KernelClient['assetShop'];
export type ShopPage = NonNullable<Awaited<ReturnType<Shop['get']>>['data']>;
export type ShopQuote = NonNullable<Awaited<ReturnType<Shop['quote']['post']>>['data']>;
export type ShopChunk = NonNullable<Awaited<ReturnType<Shop['file']['post']>>['data']>;

const maxBytes = 32 * 1024 ** 2;

// Never join a new quote to licences or files from a different listing revision.
export function reviewedLines(page: ShopPage, quote: ShopQuote, selected: string[]) {
  if (page.assetId !== quote.assetId || !selected.length) return null;
  const expected = new Set(selected);
  for (const id of expected) {
    const offer = page.offers.find((item) => item.id === id);
    if (!offer) return null;
    for (const required of offer.requires) expected.add(required);
  }
  const lines = [];
  const quoted = new Set(quote.lines.map((line) => line.id));
  if (quoted.size !== quote.lines.length || quoted.size !== expected.size) return null;
  let total = 0n;
  for (const line of quote.lines) {
    const offer = page.offers.find((item) => item.id === line.id);
    if (
      !offer ||
      !expected.has(line.id) ||
      offer.stamp !== line.stamp ||
      line.owned !== offer.owned ||
      (!line.owned && !offer.active) ||
      line.units !== (line.owned ? '0' : offer.price)
    )
      return null;
    total += BigInt(line.units);
    lines.push({ offer, units: line.units, required: !selected.includes(offer.id) });
  }
  return total.toString() === quote.total ? lines : null;
}

export async function verifiedShopFile(
  file: Pick<ShopChunk, 'size' | 'sha256'>,
  read: (offset: number) => Promise<ShopChunk>,
) {
  if (!/^[0-9a-f]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxBytes)
    throw new Error('Invalid file size');
  const bytes = new Uint8Array(file.size);
  for (let offset = 0; offset < bytes.length;) {
    const chunk = await read(offset);
    if (
      chunk.offset !== offset ||
      chunk.size !== file.size ||
      chunk.sha256 !== file.sha256 ||
      typeof chunk.data !== 'string' ||
      chunk.data.length > 350000
    )
      throw new Error('Unexpected file chunk');
    const decoded = atob(chunk.data);
    if (decoded.length !== Math.min(256 * 1024, bytes.length - offset) || btoa(decoded) !== chunk.data)
      throw new Error('Invalid chunk size');
    for (let i = 0; i < decoded.length; i++) bytes[offset++] = decoded.charCodeAt(i);
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') !== file.sha256)
    throw new Error('File integrity check failed');
  return new Blob([bytes], { type: 'application/octet-stream' });
}
