import { normalizeBookIsbn } from '../../books/catalogue/isbn-intake';

export const publicationUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function publicationEditorSearch(search: Record<string, unknown>) {
  const work = typeof search.work === 'string' && publicationUuid.test(search.work) ? search.work : '';
  const input =
    typeof search.isbn === 'string' || (typeof search.isbn === 'number' && Number.isSafeInteger(search.isbn))
      ? String(search.isbn)
      : '';
  const isbn = normalizeBookIsbn(input);
  return { work, isbn };
}

export function publicationEditorHref({
  locale,
  work,
  isbn,
}: {
  locale: string;
  work?: string | undefined;
  isbn?: string | undefined;
}) {
  const query = new URLSearchParams();
  if (work) query.set('work', work);
  if (isbn) query.set('isbn', isbn);
  const path = `/${locale}/catalogue/publication`;
  return query.size ? `${path}?${query}` : path;
}

/** Field help can return only to the exact work and optional ISBN from the editor's canonical link. */
export function publicationEditorReturn(locale: string, value: string, params: URLSearchParams) {
  const { work, isbn } = publicationEditorSearch(Object.fromEntries(params));
  if (!work) return;
  const canonical = publicationEditorHref({ locale, work, isbn });
  return canonical === value ? canonical : undefined;
}
