import assert from 'node:assert/strict';
import { coverSrc } from '../apps/web/src/media/cover-src.ts';

export type WalkCharacterCover = {
  characterId: string;
  mediaId: string;
  format: 'avif' | 'webp';
  width: number;
};

export async function readWalkCharacterCover(web: string, cover: WalkCharacterCover) {
  const { characterId, mediaId, format, width } = cover;
  const response = await fetch(new URL(coverSrc(mediaId, format, width), web), {
    credentials: 'omit',
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  });
  try {
    assert.equal(response.status, 200, `Character cover returned HTTP ${response.status}`);
    const mediaType = response.headers.get('content-type');
    assert.equal(mediaType, `image/${format}`, 'Character cover returned an unexpected media type');
    const byteLength = (await response.arrayBuffer()).byteLength;
    assert.ok(byteLength > 0, 'Character cover has an empty body');
    return { characterId, mediaId, variant: `${format}-${width}`, status: response.status, mediaType, byteLength };
  } finally {
    if (!response.bodyUsed) await response.body?.cancel().catch(() => {});
  }
}
