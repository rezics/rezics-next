import * as v from 'valibot';
import { isWithinGlobalSearchQueryLimit } from '../../../search/query-text-limit';
import { SEARCH_CURSOR_LIMIT, type PageTrail } from '../../../search/visited-pages';
import { languageName } from '../../../subject/language';
import { referenceId } from '../../../subject/pasted-reference';
import type { EditionSelection } from '../edition-filters';
import { literaryVisitLocation } from '../literary-visit/navigation';

export const comparisonLimit = 3;
export type EditionPick = { id: string; type: string; membership: string; returnTo: string };
export const editionFields = {
  language: 'schema:inLanguage',
  publisher: 'schema:publisher',
  format: 'wdt:P437',
  year: 'schema:datePublished',
} as const;
export type EditionField = keyof typeof editionFields;
export type EditionFilters = Partial<Record<EditionField, string>>;
export type EditionSearch = EditionFilters & {
  query?: string;
  cursor?: string;
  trail?: PageTrail;
};
export type EditionChoices = {
  selection?: EditionSelection | undefined;
  picks: EditionPick[];
  search?: EditionSearch | undefined;
};

const id = v.pipe(v.string(), v.regex(referenceId));
const membership = v.pipe(v.string(), v.regex(/^[A-Za-z0-9:._~-]{1,256}$/u));
const type = v.pipe(v.string(), v.maxLength(128), v.regex(/^[a-zA-Z][\w-]*:[\w.-]+$/u));
const language = v.pipe(
  v.string(),
  v.maxLength(16),
  v.check((code) => !!languageName(code, 'en')),
);
const cursor = (limit: number) =>
  v.pipe(v.string(), v.minLength(1), v.maxLength(limit), v.regex(/^[^\u0000-\u001f\u007f]+$/u));
const searchCursor = cursor(SEARCH_CURSOR_LIMIT);
const local = v.strictObject({
  title: v.pipe(v.string(), v.maxLength(256)),
  filters: v.strictObject({
    'schema:inLanguage': v.exactOptional(v.union([language, v.literal('')])),
    'schema:datePublished': v.exactOptional(v.pipe(v.string(), v.regex(/^(?:\d{1,4})?$/u))),
    'schema:publisher': v.exactOptional(v.union([id, v.literal('')])),
    'wdt:P437': v.exactOptional(v.union([id, v.literal('')])),
    'schema:gamePlatform': v.exactOptional(v.union([id, v.literal('')])),
  }),
});
const search = v.strictObject({
  query: v.exactOptional(v.pipe(v.string(), v.minLength(1), v.check(isWithinGlobalSearchQueryLimit))),
  language: v.exactOptional(language),
  publisher: v.exactOptional(id),
  format: v.exactOptional(id),
  year: v.exactOptional(v.pipe(v.string(), v.regex(/^[1-9]\d{0,3}$/u))),
  cursor: v.exactOptional(searchCursor),
  trail: v.exactOptional(
    v.strictObject({
      page: v.pipe(v.number(), v.safeInteger(), v.minValue(1)),
      prior: v.pipe(v.array(v.nullable(searchCursor)), v.maxLength(8)),
    }),
  ),
});
const pick = v.strictObject({
  id,
  type,
  membership,
  statement: v.boolean(),
  cursor: v.nullable(cursor(8192)),
  history: v.nullable(v.pipe(v.string(), v.maxLength(32768))),
});
const opener = v.union([v.literal('more'), v.strictObject({ id, type, statement: v.nullable(membership) })]);
export type EditionOpener = v.InferOutput<typeof opener>;
const bookmark = v.strictObject({
  owner: v.string(),
  selection: v.exactOptional(local),
  search,
  picks: v.pipe(v.array(pick), v.maxLength(comparisonLimit)),
  opener,
  top: v.exactOptional(v.pipe(v.number(), v.finite())),
});
// Three native addresses, the current route and at most eight Search predecessors.
const maxLength = 256 * 1024;

// Persist filter input and visited coordinates, never returned labels, next cursors or destinations.
export function editionBookmark(
  owner: string,
  { selection, search, picks }: EditionChoices,
  opener: EditionOpener,
  top: number | undefined,
) {
  const raw = JSON.stringify({
    owner,
    selection,
    search: search ?? {},
    picks: picks.map(({ id, type, membership, returnTo }) => {
      const params = new URL(returnTo, 'https://rezics.invalid').searchParams;
      return {
        id,
        type,
        membership,
        statement: params.has('focus'),
        cursor: params.get('cursor'),
        history: params.get('history'),
      };
    }),
    opener,
    top,
  });
  return raw.length <= maxLength ? raw : undefined;
}

/** Browser state is untrusted. Rebuild each pick from the currently admitted Work and stream. */
export function readEditionBookmark(
  raw: unknown,
  owner: string,
  {
    work,
    node,
    address,
    facets,
  }: { work: string; node: string; address: string; facets: readonly string[] | undefined },
) {
  if (typeof raw !== 'string' || raw.length > maxLength) return;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return;
  }
  const result = v.safeParse(bookmark, value, { abortEarly: true });
  if (!result.success || result.output.owner !== owner) return;
  const { search, selection, opener, top } = result.output;
  if (typeof opener !== 'string' && opener.id === work) return;
  const { cursor, trail, ...fields } = search;
  const filtered = Object.keys(fields).length > 0;
  if ((selection && (filtered || opener === 'more')) || (filtered && !facets?.includes('schema:exampleOfWork'))) return;
  for (const field of Object.keys(editionFields) as EditionField[])
    if (fields[field] && !facets?.includes(editionFields[field])) return;
  if (cursor && (!filtered || !trail)) return;
  if (typeof opener !== 'string' && (opener.statement === null) !== filtered) return;
  if (trail) {
    const { page, prior } = trail;
    if (
      !filtered ||
      (page === 1) !== !cursor ||
      prior.length >= page ||
      new Set(prior).size !== prior.length ||
      prior.some((token, index) => (token === null) !== (page - prior.length + index === 1) || token === cursor)
    )
      return;
  }
  const picks: EditionPick[] = [];
  for (const item of result.output.picks) {
    if (item.id === work || picks.some(({ id }) => id === item.id)) return;
    const url = new URL(address, 'https://rezics.invalid');
    const params = url.searchParams;
    params.set('node', node);
    params.delete('cursor');
    params.delete('focus');
    params.delete('history');
    if (item.cursor) params.set('cursor', item.cursor);
    if (item.statement) params.set('focus', node + ':' + item.membership);
    if (item.history !== null) params.set('history', item.history);
    const returnTo = url.pathname + url.search + url.hash;
    if (returnTo.length > 32768 || literaryVisitLocation(url.search).invalid) return;
    picks.push({ id: item.id, type: item.type, membership: item.membership, returnTo });
  }
  const restored: EditionSearch = {
    ...fields,
    ...(cursor && { cursor }),
    ...(trail && { trail: { page: trail.page, prior: trail.prior.map((token) => token ?? undefined) } }),
  };
  return { picks, selection, search: restored, opener, top };
}
