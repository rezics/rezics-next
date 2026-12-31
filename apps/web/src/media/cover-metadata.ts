import type { coverImagePreload, CoverSummary } from '@rezics/ui/cover';
import { coverSrc, variantPath } from './cover-src';
import { publicCover } from './public-card';

export type PublicCardImage = { url: string; width: number; height: number; alt: string };

/** The largest supplied public variant, preferring WebP at equal widths for sharing clients. */
function cardImage(visible: CoverSummary, alt: string): PublicCardImage {
  const variant = visible.variants.reduce((current, next) =>
    next.width > current.width || (next.width === current.width && next.format === 'webp') ? next : current,
  );
  return {
    // Share metadata always resolves at the public site, even when a preview loads a hosted example.
    url: variantPath(visible.media, variant.format, variant.width),
    width: variant.width,
    height: Math.max(1, Math.round((visible.height * variant.width) / visible.width)),
    alt,
  };
}

/** A generated share card replaces the direct image, but the page still preloads its own public cover. */
export function projectCoverMetadata(
  cover: CoverSummary | null | undefined,
  options: { alt: string; preload?: typeof coverImagePreload } | { preload: typeof coverImagePreload },
) {
  const visible = publicCover(cover);
  if (!visible) return;
  return {
    image: 'alt' in options ? cardImage(visible, options.alt) : undefined,
    preload: options.preload?.(visible, coverSrc),
  };
}
