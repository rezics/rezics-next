import type { VideoChapter } from '@rezics/definitions/video';

/** Walk only the moov/udta/chpl path, skipping mdat even when the movie header is last. */
async function child(parent: Blob, type: string) {
  for (let offset = 0, i = 0; offset + 8 <= parent.size && i < 128; i++) {
    const head = new DataView(await parent.slice(offset, offset + 16).arrayBuffer());
    const size = head.getUint32(0);
    const header = size === 1 ? 16 : 8;
    if (head.byteLength < header) break;
    const length = size === 1 ? Number(head.getBigUint64(8)) : size || parent.size - offset;
    if (length < header || length > parent.size - offset) break;
    if (new TextDecoder().decode(new Uint8Array(head.buffer, 4, 4)) === type) {
      return parent.slice(offset + header, offset + length);
    }
    offset += length;
  }
}

export async function readChapters(file: Blob, durationMs: number): Promise<VideoChapter[]> {
  const movie = await child(file, 'moov');
  const metadata = movie && (await child(movie, 'udta'));
  const list = metadata && (await child(metadata, 'chpl'));
  if (!list || list.size < 5 || list.size > 64 * 1024) return [];
  const body = new DataView(await list.arrayBuffer());
  const version = body.getUint8(0);
  let offset = version === 1 ? 8 : 4;
  if (version > 1 || offset >= list.size) return [];
  const count = body.getUint8(offset++);
  if (count > 128) return [];
  const chapters: VideoChapter[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: true });
  for (let i = 0; i < count; i++) {
    if (offset + 9 > list.size) return [];
    // Nero chapter timestamps count 100 ns units on the movie timeline.
    const startMs = Math.round(Number(body.getBigUint64(offset)) / 10_000);
    const length = body.getUint8(offset + 8);
    offset += 9;
    if (offset + length > list.size || startMs <= (chapters.at(-1)?.startMs ?? -1) || startMs >= durationMs) return [];
    let title: string;
    try {
      title = decoder.decode(new Uint8Array(body.buffer, offset, length)).trim();
    } catch {
      return [];
    }
    if (!title || title.length > 160 || /\p{C}/u.test(title)) return [];
    chapters.push({ startMs, title });
    offset += length;
  }
  return chapters;
}
