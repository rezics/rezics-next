// SPDX-License-Identifier: Apache-2.0
export const artworkRoles = ['avatar', 'cover', 'icon', 'logo', 'banner', 'background', 'gallery'] as const;
export type ArtworkRole = (typeof artworkRoles)[number];

type Artwork = {
  role: ArtworkRole;
  cover: { statement: string; aspectRatio?: number; width: number; height: number };
};

/** Use the statement's authored frame, otherwise the original file's dimensions. */
export function artworkAspectRatio(cover: Pick<Artwork['cover'], 'width' | 'height' | 'aspectRatio'>): number {
  return cover.aspectRatio ?? cover.width / cover.height;
}

/** Input is in editorial preference order. A pin selects one disclosed crop, even when files repeat. */
export function chooseArtwork<T extends Artwork>(
  choices: readonly T[],
  role: ArtworkRole,
  desiredRatio: number,
  statement?: string,
): T | undefined {
  let best: T | undefined;
  let distance = Infinity;
  for (const choice of choices) {
    if (choice.role !== role) continue;
    if (statement && choice.cover.statement === statement) return choice;
    // Reciprocal differences cost the same. The renderer decides when to show the entire crop.
    const actual = artworkAspectRatio(choice.cover);
    const score = Math.max(actual / desiredRatio, desiredRatio / actual);
    if (!best || score < distance) {
      best = choice;
      distance = score;
    }
  }
  return best;
}
