const chapterHolders = new Set([
  'schema:Book',
  'bf:Instance',
  'schema:PublicationVolume',
  'schema:ComicSeries',
  'schema:BookSeries',
]);

/** A disclosed work appearance starts a search. It provides no evidence for an individual chapter. */
export function characterChaptersHref(
  workHref: string,
  type: string | undefined,
  character: string,
  realm?: string,
  intent: 'appearance' | 'recap' = 'appearance',
) {
  if (!type || !chapterHolders.has(type)) return;
  if (intent === 'recap' && type === 'schema:BookSeries') return;
  const url = new URL(workHref, 'https://rezics.invalid');
  url.pathname += '/contents';
  url.searchParams.set('focus', 'chapter:' + intent + ':' + character);
  if (realm) url.searchParams.set('realm', realm);
  return url.pathname + url.search + '#literary-reader';
}
