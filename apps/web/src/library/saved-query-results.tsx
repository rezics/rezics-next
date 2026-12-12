import { buttonVariants } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ArrowLeftIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { collectionPageAddress } from './collection-presentation';
import { mineCollectionsCursorLimit } from './mine-collections-address';
import { savedQueryReturnTo, savedQueryReturnToLimit } from './saved-query-management/return-to';
import type { ResultsWindowView } from './saved-query-results-windows';

export { savedQueryReturnTo as savedQueryDirectoryReturn } from './saved-query-management/return-to';

const localOrigin = 'https://rezics.invalid';

/** Dynamic results retain their own address; ordinary Collection display owns its separate helper. */
export function savedQueryResultsAddress(
  locale: string,
  id: string,
  cursor: string | undefined,
  search: Record<string, string | string[]> = {},
  context: { layout?: 'grid' | 'list' | undefined; returnTo?: string | undefined } = {},
): string {
  const address = new URL(collectionPageAddress(locale, id, cursor ?? '', search), localOrigin);
  if (cursor === undefined) address.searchParams.delete('cursor');
  if (context.layout) address.searchParams.set('layout', context.layout);
  if (context.returnTo) address.searchParams.set('returnTo', savedQueryReturnTo(context.returnTo, locale));
  return address.pathname + address.search;
}

/** The fragment is local to the directory. It never becomes a cursor, rule or Subject return operand. */
export function savedQueryRowFragment(id: string) {
  return `#saved-query-row-${encodeURIComponent(id)}`;
}

export function SavedQueryReference({ id }: { id: string }) {
  return (
    <details className="min-w-0 max-w-full text-sm">
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9">
        {m.library_saved_query_management_collection_id()}
      </NativeDisclosureSummary>
      <code className="block max-w-full select-all pb-2 text-xs text-foreground [overflow-wrap:anywhere]">{id}</code>
    </details>
  );
}

/** Rendered only for the signed-in owner after the Collection reader admits the saved definition. */
export function SavedQueryResultsContext({
  id,
  revision,
  cursor,
  layout,
  search,
  returnTo,
  unavailable,
  failedWindow,
}: {
  id: string;
  revision: number | undefined;
  cursor: string | undefined;
  layout: 'grid' | 'list' | undefined;
  search: Record<string, string | string[]> | undefined;
  returnTo: string | undefined;
  unavailable: boolean;
  failedWindow: ResultsWindowView | undefined;
}) {
  const locale = getLocale();
  const directory = savedQueryReturnTo(returnTo, locale);
  const destination = directory + (returnTo === directory ? savedQueryRowFragment(id) : '#saved-query-directory-heading');
  const previous =
    failedWindow?.pendingTarget && failedWindow.failedTarget && failedWindow.current !== cursor
      ? savedQueryResultsAddress(locale, id, failedWindow.current, search, { layout, returnTo })
      : null;
  const recovery =
    previous ??
    (unavailable && cursor !== undefined
      ? savedQueryResultsAddress(locale, id, undefined, search, { layout, returnTo })
      : null);
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere]">
      <a
        href={destination}
        className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring sm:min-h-9"
      >
        <ArrowLeftIcon className="size-4 shrink-0 rtl:rotate-180" aria-hidden="true" />
        {m.rwsavedrun_directory()}
      </a>
      <span className="text-muted-foreground">
        {cursor === undefined ? m.rwsavedrun_first() : m.rwsavedrun_continued()}
      </span>
      {revision !== undefined && (
        <span className="text-muted-foreground tabular-nums">
          {m.library_rule_collection_revision()} {revision}
        </span>
      )}
      <SavedQueryReference id={id} />
      {recovery && (
        <a
          className={buttonVariants({
            variant: 'outline',
            className: 'h-auto min-h-11 max-w-full whitespace-normal sm:min-h-9',
          })}
          href={recovery}
        >
          {previous ? m.rwsavedrun_last() : m.library_dynamic_page_reader_first_page()}
        </a>
      )}
    </div>
  );
}

/** The rule return nests an encoded directory address beside its own cursor and existing filter budget. */
export function savedQueryRuleReturnLimit(locale: string): number {
  return 16_384 + mineCollectionsCursorLimit * 9 + savedQueryReturnToLimit(locale) * 3;
}

/** Navigation operands convey no rule, credential or authority. Only this saved identity may be returned to. */
export function savedQueryRuleReturn(value: string | undefined, id: string, locale: string, afterSave = false): string {
  const fallback = savedQueryResultsAddress(locale, id, undefined);
  if (!value?.startsWith('/') || value.startsWith('//') || value.length > savedQueryRuleReturnLimit(locale))
    return fallback;
  try {
    const destination = new URL(value, localOrigin);
    if (destination.origin !== localOrigin || destination.pathname !== fallback || destination.hash) return fallback;
    const params = destination.searchParams;
    for (const singleton of ['cursor', 'layout', 'returnTo']) if (params.getAll(singleton).length > 1) return fallback;
    const cursor = params.get('cursor') ?? undefined;
    if (cursor !== undefined && (!cursor || cursor.length > 4096)) return fallback;
    const layout = params.get('layout');
    if (layout !== null && layout !== 'grid' && layout !== 'list') return fallback;
    const search: Record<string, string[]> = {};
    for (const [key, entry] of params) {
      if (key !== 'type' && !/^[frl]\.[a-zA-Z0-9:_.-]{1,128}$/.test(key)) continue;
      (search[key] ??= []).push(entry);
    }
    return savedQueryResultsAddress(locale, id, afterSave ? undefined : cursor, search, {
      ...(layout ? { layout } : {}),
      ...(params.get('returnTo') ? { returnTo: savedQueryReturnTo(params.get('returnTo')!, locale) } : {}),
    });
  } catch {
    return fallback;
  }
}

/** Ordinary saved identities omit builtinKind; built-ins keep their kind and never offer a rule editor. */
export function isOrdinarySavedQuery(collection: { builtinKind?: string | null | undefined }): boolean {
  return !collection.builtinKind;
}

/** Navigation hint for the current owner. The private GET still authorizes the definition. */
export function RuleEditLink({
  collection,
  viewerId,
  allowed,
  resultsHref,
  className = buttonVariants({
    variant: 'outline',
    className: 'h-auto min-h-7 max-w-full whitespace-normal break-words',
  }),
}: {
  collection: { id: string; curatorAccountId?: string | null; membershipKind?: string; builtinKind?: string };
  viewerId: string | null;
  allowed: boolean;
  resultsHref?: string | undefined;
  className?: string;
}) {
  if (
    !allowed ||
    !viewerId ||
    collection.curatorAccountId !== viewerId ||
    collection.membershipKind !== 'dynamic' ||
    !isOrdinarySavedQuery(collection)
  )
    return null;
  const path = `/${getLocale()}/collections/${encodeURIComponent(collection.id)}/rule`;
  const href = resultsHref
    ? `${path}?${new URLSearchParams({ returnTo: savedQueryRuleReturn(resultsHref, collection.id, getLocale()) })}`
    : path;
  return (
    <a href={href} className={className}>
      {m.library_rule_edit()}
    </a>
  );
}
