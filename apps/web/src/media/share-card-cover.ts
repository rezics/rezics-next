import { encode } from 'fast-png';
import type { CoverSummary } from '@rezics/ui/cover';
import type { KernelClient } from '@rezics/client';
import { authorizeDownload } from './kernel';
import type { MediaStorage } from './storage';

const byteLimit = 2 * 1024 * 1024;
const pixelLimit = 1024 * 1024;

export type BookCardArt = { src: string; width: number; height: number };

export async function readBookCardArt(
  client: KernelClient,
  storage: Pick<MediaStorage, 'get'>,
  cover: CoverSummary,
  decode: (buffer: ArrayBuffer) => Promise<ImageData>,
): Promise<BookCardArt | undefined> {
  // Content publishes a WebP sibling for every AVIF width. Bound decode work before fetching.
  const variant = cover.variants.reduce((width, candidate) => {
    const size = candidate.width;
    return candidate.format === 'webp' && size <= 640 && size ** 2 * (cover.height / cover.width) <= pixelLimit
      ? Math.max(width, size)
      : width;
  }, 0);
  if (!variant) return;
  try {
    const decision = await authorizeDownload(client, cover.media, `webp-${variant}`, null);
    if (!decision.allowed || decision.mediaType !== 'image/webp') return;
    const object = await storage.get(decision.key, {});
    if (!object) return;
    if (!Number.isSafeInteger(object.size) || object.size <= 0 || object.size > byteLimit) {
      await object.body.cancel();
      return;
    }
    const bytes = new Uint8Array(object.size);
    const stream = object.body.getReader();
    let offset = 0;
    try {
      for (;;) {
        const chunk = await stream.read();
        if (chunk.done) break;
        if (offset + chunk.value.byteLength > bytes.byteLength) return;
        bytes.set(chunk.value, offset);
        offset += chunk.value.byteLength;
      }
    } finally {
      await stream.cancel();
      stream.releaseLock();
    }
    if (offset !== bytes.byteLength) return;
    const { data, width, height } = await decode(bytes.buffer);
    if (width !== variant || height * width > pixelLimit) return;
    const png = encode({
      width,
      height,
      channels: 4,
      data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
    });
    return { src: `data:image/png;base64,${png.toBase64()}`, width, height };
  } catch {
    // A changed or unavailable cover leaves a current typographic card.
    return;
  }
}
