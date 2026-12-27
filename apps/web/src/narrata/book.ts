import type { HostedBookSearch } from '../books/reader/address';
import { stringifySearch } from '../router-search';
import type { Locale } from '../paraglide/runtime';

export function storySavesHref(locale: Locale) {
  return '/' + locale + '/library/continue#interactive-reading';
}

export function narrataPlayHref(catalogueId: string, release: string, locale: Locale, reading: HostedBookSearch = {}) {
  return `/${locale}/books/${encodeURIComponent(catalogueId)}/play${stringifySearch({ ...reading, release })}`;
}

export function narrataPlayLabel(locale: Locale) {
  return (
    {
      'zh-Hans': '互动阅读',
      'zh-Hant': '互動閱讀',
      en: 'Interactive reading',
      fr: 'Lecture interactive',
      de: 'Interaktives Lesen',
      es: 'Lectura interactiva',
      ja: 'インタラクティブ読書',
      ko: '인터랙티브 독서',
    }[locale] ?? 'Interactive reading'
  );
}
