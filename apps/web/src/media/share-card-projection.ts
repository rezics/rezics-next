import type { CoverSummary } from '@rezics/ui/cover';
import type { Locale } from '../paraglide/runtime.js';

export const shareCardSize = { width: 1200, height: 630 } as const;
export const bookPosterSize = { width: 1080, height: 1350 } as const;
export const shareCardId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type ShareCardTarget = { id: string; locale: Locale };
export type ShareCardFormat = 'link' | 'poster';
/** A projection of one current anonymous page, never a request's display text. */
export type ShareCardPage = ShareCardTarget & {
  title: string;
  types: readonly string[];
  cover?: CoverSummary;
  /** Editions use the Book layout for link previews. Portrait posters are for Works. */
  book?: { href: string; author?: string; detail?: string; edition?: true };
};
export type ShareCardProjection =
  | { kind: 'ready'; page: ShareCardPage }
  | { kind: 'missing' }
  | { kind: 'unavailable' };

export function shareCardPath({ id, locale }: ShareCardTarget, format: ShareCardFormat = 'link'): string {
  return `/${locale}/cards/${id}${format === 'poster' ? '.poster' : ''}.png`;
}
