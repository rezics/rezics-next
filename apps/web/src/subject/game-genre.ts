import type { KernelClient } from '@rezics/client';
import { pickText } from '@rezics/composition';

const genreSubjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export type GameGenre = { id: string; labels: Record<string, string> };

/** A shortcut needs one disclosed, reviewed concept. A name or URL cannot supply the target. */
export async function readVisualNovelGenre(client: KernelClient): Promise<GameGenre | null> {
  try {
    const response = await client.subjects['game-genres'].get({ query: {}, fetch: { cache: 'no-store' } });
    if (response.status !== 200 || !response.data) return null;
    const matches = response.data.items.filter((item) => item.member === 'visual-novel');
    const genre = matches[0];
    if (
      matches.length !== 1 ||
      !genre ||
      typeof genre.id !== 'string' ||
      !genreSubjectId.test(genre.id) ||
      !pickText(genre.labels, 'en').text.trim()
    )
      return null;
    return { id: genre.id, labels: genre.labels };
  } catch {
    return null;
  }
}
