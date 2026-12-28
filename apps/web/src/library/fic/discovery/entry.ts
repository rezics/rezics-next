import type { Locale } from '../../../paraglide/runtime.js';
import { ficAddress } from '../address';

export type FicOrigin = { subject: string } | { character: string };

export const discoveryNames: Record<Locale, { find: string; year: string }> = {
  en: { find: 'Find fic', year: 'My year in fic' },
  'zh-Hans': { find: '找同人文', year: '我的同人阅读年报' },
  'zh-Hant': { find: '找同人文', year: '我的同人閱讀年報' },
  ja: { find: '二次創作を探す', year: '二次創作で振り返る一年' },
  ko: { find: '팬픽 찾기', year: '나의 팬픽 연말 결산' },
  de: { find: 'Fanfiction finden', year: 'Mein Jahr mit Fanfiction' },
  fr: { find: 'Trouver une fanfiction', year: 'Mon année en fanfictions' },
  es: { find: 'Buscar fanfics', year: 'Mi año de fanfics' },
};

/** A single public catalogue selector. Never forward comparison settings, labels or reader data. */
export function ficEntry(locale: Locale): string;
export function ficEntry(locale: Locale, origin: FicOrigin): string | undefined;
export function ficEntry(locale: Locale, origin?: FicOrigin) {
  const params = new URLSearchParams({ view: 'fic' });
  if (origin) {
    if (!ficAddress({ view: 'fic', ...origin })) return;
    if ('subject' in origin) params.set('subject', origin.subject);
    else params.set('character', origin.character);
  }
  return '/' + locale + '/collections?' + params;
}
