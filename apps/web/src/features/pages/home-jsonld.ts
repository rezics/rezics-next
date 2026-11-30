/** Describe the localized site home and its search entry point. */
export function homeJsonLd({ origin, locale }: { origin: string; locale: string }) {
  const site = origin.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'REZICS',
    alternateName: 'rezics.com',
    url: `${site}/${encodeURIComponent(locale)}`,
    inLanguage: locale,
    potentialAction: {
      '@type': 'SearchAction',
      target: `${site}/${encodeURIComponent(locale)}/search?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };
}

/** Escape HTML-sensitive characters while preserving the JSON value exactly. */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
