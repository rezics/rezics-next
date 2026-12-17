import type { KernelClient } from './index.ts';

type Shop = KernelClient['assetShop'];
export type ShopPage = NonNullable<Awaited<ReturnType<Shop['get']>>['data']>;
export type ShopQuote = NonNullable<Awaited<ReturnType<Shop['quote']['post']>>['data']>;
export type ShopChunk = NonNullable<Awaited<ReturnType<Shop['file']['post']>>['data']>;
export type ShopSubmissionPage = NonNullable<Awaited<ReturnType<Shop['submissions']['get']>>['data']>;
export type ShopSubmission = ShopSubmissionPage['submissions'][number];
export type ShopSubmissionCommand = NonNullable<Parameters<Shop['submissions']['post']>[0]>;
export type ShopProposal = ShopSubmission['proposal'];
export const SHOP_CHUNK_BYTES = 256 * 1024;
export const SHOP_FILE_BYTES = 2 * 1024 ** 3;

const maxBytes = 32 * 1024 ** 2;

// Never join a new quote to licences or files from a different listing revision.
export function reviewedLines(page: ShopPage, quote: ShopQuote, selected: string[]) {
  if (page.assetId !== quote.assetId || !selected.length || new Set(selected).size !== selected.length) return null;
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
  let discount = 0n;
  for (const line of quote.lines) {
    const offer = page.offers.find((item) => item.id === line.id);
    if (
      !offer ||
      !expected.has(line.id) ||
      offer.stamp !== line.stamp ||
      line.owned !== offer.owned ||
      (!line.owned && !offer.active) ||
      !/^(0|[1-9][0-9]{0,14})$/.test(line.discount) ||
      !/^(0|[1-9][0-9]{0,14})$/.test(line.units) ||
      (line.owned
        ? line.units !== '0' || line.discount !== '0'
        : line.units === '0' || String(BigInt(line.units) + BigInt(line.discount)) !== offer.price)
    )
      return null;
    total += BigInt(line.units);
    discount += BigInt(line.discount);
    lines.push({ offer, units: line.units, discount: line.discount, required: !selected.includes(offer.id) });
  }
  return total.toString() === quote.total &&
    String(discount) === quote.discount &&
    String(total + discount) === quote.subtotal &&
    discount > 0n === Boolean(quote.promotion)
    ? lines
    : null;
}

export function decodeShopChunk(file: Pick<ShopChunk, 'size' | 'sha256'>, offset: number, chunk: ShopChunk) {
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset >= file.size ||
    offset % SHOP_CHUNK_BYTES !== 0 ||
    chunk.offset !== offset ||
    chunk.size !== file.size ||
    chunk.sha256 !== file.sha256 ||
    typeof chunk.data !== 'string' ||
    chunk.data.length > 350000
  )
    throw new Error('Unexpected file chunk');
  const decoded = atob(chunk.data);
  if (decoded.length !== Math.min(SHOP_CHUNK_BYTES, file.size - offset) || btoa(decoded) !== chunk.data)
    throw new Error('Invalid chunk size');
  const bytes = new Uint8Array(decoded.length);
  for (let i = 0; i < decoded.length; i++) bytes[i] = decoded.charCodeAt(i);
  return bytes;
}

export async function verifiedShopFile(
  file: Pick<ShopChunk, 'size' | 'sha256'>,
  read: (offset: number) => Promise<ShopChunk>,
) {
  if (!/^[0-9a-f]{64}$/.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxBytes)
    throw new Error('Invalid file size');
  const bytes = new Uint8Array(file.size);
  for (let offset = 0; offset < bytes.length;) {
    const part = decodeShopChunk(file, offset, await read(offset));
    bytes.set(part, offset);
    offset += part.length;
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('') !== file.sha256)
    throw new Error('File integrity check failed');
  return new Blob([bytes], { type: 'application/octet-stream' });
}
