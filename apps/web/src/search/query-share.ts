import * as v from 'valibot';
import { parseDiscoveryFilter, walkDiscoveryFilter } from '@rezics/filter';
import { locales } from '../paraglide/runtime.js';
import { parseSearch } from '../router-search';
import { parseCharacterPersonSearch } from './character-person';
import { searchRequiresCurrentReader } from './scoped-search-lifetime';
import { searchUrlIntake } from './search-input/intake';
import type { SearchLoaderDeps } from './search-params';

export const queryShareSchema = v.object({
  viewer: v.optional(v.picklist(['anonymous', 'signed-in']), 'anonymous'),
  action: v.picklist(['allowed', 'disabled', 'unavailable']),
  reason: v.picklist(['ready', 'private_context', 'unsupported', 'oversized', 'unavailable']),
  document: v.nullable(
    v.object({
      text: v.pipe(v.string(), v.maxLength(512)),
      syntax: v.exactOptional(v.literal('advanced')),
      filter: v.nullable(v.string()),
      languages: v.pipe(v.array(v.pipe(v.string(), v.maxLength(35))), v.maxLength(8)),
      sort: v.nullable(v.string()),
      textField: v.optional(v.literal('credited_creator')),
      creditQualifiers: v.optional(
        v.pipe(
          v.array(
            v.object({
              property: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
              value: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
            }),
          ),
          v.maxLength(4),
        ),
      ),
      spoilerThreshold: v.optional(v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(2))),
    }),
  ),
  parameters: v.nullable(v.pipe(v.string(), v.maxLength(8192))),
  selections: v.pipe(
    v.array(
      v.object({
        value: v.pipe(v.string(), v.maxLength(256)),
        language: v.pipe(v.string(), v.maxLength(35)),
      }),
    ),
    v.maxLength(128),
  ),
});
export type QueryShare = v.InferOutput<typeof queryShareSchema>;
export const shareUnavailable = (): QueryShare => ({
  viewer: 'anonymous',
  action: 'unavailable',
  reason: 'unavailable',
  document: null,
  parameters: null,
  selections: [],
});
export function parseQueryShare(value: unknown): QueryShare {
  const parsed = v.safeParse(queryShareSchema, value);
  if (!parsed.success || new TextEncoder().encode(JSON.stringify(parsed.output)).length > 65536)
    return shareUnavailable();
  return parsed.output;
}

/** Public discovery cannot represent reader-bound conditions such as a Realm rating population. */
export function queryShareRestriction(state: SearchLoaderDeps): QueryShare | undefined {
  if (searchRequiresCurrentReader(state))
    return { ...shareUnavailable(), action: 'disabled', reason: 'private_context' };
  return undefined;
}

type ShareDocument = NonNullable<QueryShare['document']>;
type ShareLink = { url: string | null; reason: QueryShare['reason'] };

function sameValues(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

/** The native projection may split one top-level kind leaf out of the Boolean document. */
function matchesDocument(document: ShareDocument, parameters: string, locale: string) {
  const params = new URLSearchParams(parameters);
  if (params.toString() !== parameters || !document.languages.length) return false;
  const raw = parseSearch(parameters);
  if (raw.syntax !== document.syntax || !sameValues(params.getAll('language'), document.languages)) return false;
  const filter = document.filter === null ? undefined : parseDiscoveryFilter(JSON.parse(document.filter));
  if (filter) {
    if (JSON.stringify(filter) !== document.filter) return false;
    for (const node of walkDiscoveryFilter(filter))
      if ('owner' in node || 'saved' in node || 'realm' in node) return false;
  }
  const clauses = filter ? ('and' in filter ? filter.and : [filter]) : [];
  const kinds = clauses.filter((node) => 'kind' in node);
  const conditions = clauses.filter((node) => !('kind' in node));
  const matchesKinds = kinds.length <= 1 && sameValues(params.getAll('kinds'), kinds[0]?.kind.in ?? []);
  const common = ['syntax', 'language', 'kinds', 'sort'];
  if (document.textField === 'credited_creator') {
    const allowed = [...common, 'mode', 'name', 'role', 'threshold'];
    if (Object.keys(raw).some((key) => !allowed.includes(key)) || conditions.length || !matchesKinds) return false;
    const { search, error } = parseCharacterPersonSearch(raw, locale);
    const roles = document.creditQualifiers ?? [];
    return (
      !error &&
      raw.mode === 'works' &&
      raw.name === document.text &&
      raw.sort === (document.sort ?? 'name') &&
      raw.threshold === String(document.spoilerThreshold ?? 0) &&
      roles.length <= 1 &&
      (!roles.length || roles[0]?.property === 'wdt:P3831') &&
      raw.role === roles[0]?.value &&
      sameValues(search.languages, document.languages)
    );
  }
  const allowed = [...common, 'q', 'filter', 'condition'];
  const defaultOrder =
    document.sort === null || document.sort === 'relevance' || (document.sort === 'name' && !document.text);
  if (
    Object.keys(raw).some((key) => !allowed.includes(key)) ||
    document.creditQualifiers !== undefined ||
    document.spoilerThreshold !== undefined ||
    raw.q !== (document.text || undefined) ||
    (!defaultOrder && document.sort !== 'rating') ||
    raw.sort !== (document.sort === 'rating' ? 'rating' : undefined) ||
    searchUrlIntake(raw, parameters).kind !== 'ready'
  )
    return false;
  if (raw.filter !== undefined)
    return raw.filter === document.filter && raw.condition === undefined && raw.kinds === undefined;
  const condition = conditions.length > 1 ? { and: conditions } : conditions[0];
  return matchesKinds && raw.condition === JSON.stringify(condition);
}

/** Reject the whole link on disagreement. Dropping a field could broaden the recipient's search. */
export function queryShareLink(origin: string, locale: string, share: QueryShare): ShareLink {
  const unavailable = { url: null, reason: 'unavailable' } as const;
  if (share.action !== 'allowed') return { url: null, reason: share.reason };
  if (share.reason !== 'ready' || !share.parameters || !share.document || !locales.some((tag) => tag === locale))
    return unavailable;
  try {
    const base = new URL(origin);
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return unavailable;
    const path = share.document.textField === 'credited_creator' ? 'search/characters' : 'search';
    const url = new URL(`/${locale}/${path}`, base.origin);
    url.search = share.parameters;
    if (new TextEncoder().encode(url.href).length > 8192) return { url: null, reason: 'oversized' };
    if (!matchesDocument(share.document, share.parameters, locale)) return unavailable;
    return { url: url.href, reason: 'ready' };
  } catch {
    return unavailable;
  }
}

export function queryShareUrl(origin: string, locale: string, share: QueryShare): string | null {
  return queryShareLink(origin, locale, share).url;
}
