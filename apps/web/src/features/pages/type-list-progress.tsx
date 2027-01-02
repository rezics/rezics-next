import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { hashKey, QueryClientContext } from '@tanstack/react-query';
import { useContext, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { SearchProgress, preparationDelay } from '../../search/search-window/progress';
import { rememberCursor, SEARCH_CURSOR_LIMIT, seenCursor, type CursorHistory } from '../../search/visited-pages';
import type { ListReaderSession } from './list-reader-admission';
import { sessionQuery } from '../../session/query';
import { pageRepresentation, type OverviewValue, type Section } from './overview-context';
import { pageDeadline, preparingPage } from './page-read-state';
import { isRecord } from './shared';
import { findTypeList, hasSelectedRealmTarget, type TypeListTarget } from './type-list-model';
import { nativeTypeListPage } from './type-list-page-admission';
import { typeListQuery, type TypeListQueryResult } from './type-list-query';

function definition(props: Record<string, unknown>) {
  return hashKey([
    props.id,
    props.types,
    props.sort,
    props.limit,
    props.paged,
    props.filter,
    props.geo,
    props.discovery,
  ]);
}

function acceptSlot(
  result: TypeListQueryResult,
  node: string,
  target: TypeListTarget,
  locale: string,
  config: string,
  context: string,
  reader: string | null,
  cursor: string | undefined,
): Section {
  const changed = { ok: false, status: 409 } as const;
  const address = result.admission.request;
  if (
    address.node !== node ||
    address.cursor !== cursor ||
    address.page !== JSON.stringify(target) ||
    address.locale !== locale
  )
    return changed;
  if (result.kind === 'unavailable')
    return { ok: false, status: result.status, code: result.code, retryAt: result.retryAt };
  if (result.kind !== 'ready' || result.node !== node || result.admission.reader !== reader) return changed;
  const page = result.page;
  const list = findTypeList(page.document, node);
  if (
    !list ||
    definition(list.props) !== config ||
    hashKey([pageRepresentation(page.context)]) !== context ||
    page.continuation?.cursor !== cursor ||
    (cursor && page.continuation?.node !== node)
  )
    return changed;
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    account: page.account ?? null,
    ...(page.context ? { context: page.context } : {}),
    ...(page.continuation ? { continuation: page.continuation } : {}),
  });
  const key = plan.nodes[node];
  if (!key) return changed;
  const read = plan.reads[key];
  const response = page.reads[key];
  if (!read || !response) return changed;
  if (response.status === 200 && isRecord(response.body)) return { ok: true, read, body: response.body };
  return {
    ok: false,
    status: response.status,
    code: isRecord(response.body) && typeof response.body.code === 'string' ? response.body.code : undefined,
    retryAfter: response.headers?.['retry-after'],
    retryAt: response.retryAt,
  };
}

type Followed = {
  source: object;
  cursor: string | undefined;
  history: CursorHistory | undefined;
  section: Section;
};

/** Replace a sparse slot in place. Its dedicated URL and the other page sections keep their own owners. */
export function useTypeListProgress(
  value: OverviewValue | undefined | null,
  props: Record<string, unknown>,
  target: TypeListTarget | undefined,
  initialCursor: string | undefined,
) {
  const node = String(props.id);
  const initial = value?.sections.get(node);
  const client = useContext(QueryClientContext);
  const instance = useId();
  const locale = value?.locale;
  const realm = hasSelectedRealmTarget(target);
  const reader = realm ? (value?.cacheReader ?? null) : null;
  const config = definition(props);
  const context = hashKey([pageRepresentation(value?.context)]);
  const key = hashKey([target, config, context, locale, reader, initialCursor, initial?.ok ? initial.read : initial]);
  const source = useMemo(() => ({}), [key, client, initial?.ok && initial.body]);
  const [latest, setLatest] = useState<Followed>();
  const followed = latest?.source === source ? latest : undefined;
  const receipt = followed ?? source;
  const cursor = followed ? followed.cursor : initialCursor;
  const section = followed?.section ?? initial;
  const page = section?.ok ? nativeTypeListPage(section.read, section.body, props) : undefined;
  const next = page?.next && !page.subjects.length ? page.next : undefined;
  const waiting = !!section && !section.ok && preparingPage(section);
  const retryAt = useMemo(() => (section && !section.ok ? pageDeadline(section) : undefined), [receipt]);
  const request = useRef<readonly unknown[] | null>(null);
  const cancel = () => {
    const queryKey = request.current;
    request.current = null;
    if (queryKey) void client?.cancelQueries({ queryKey, exact: true });
  };
  useLayoutEffect(() => cancel, [source]);

  const eligible = !!client && !!target && !!locale && (!!next || waiting);
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => {
    if (eligible) setMounted(true);
  }, [eligible]);

  const sameReader = () => {
    if (!realm) return true;
    const session = client?.getQueryData<ListReaderSession>(sessionQuery.queryKey);
    return reader ? session?.state === 'signed-in' && session.subject === reader : session?.state === 'signed-out';
  };
  const history = followed?.history ?? (initialCursor ? rememberCursor(undefined, initialCursor) : undefined);
  const cycle = !!target && !!next && (next.length > SEARCH_CURSOR_LIMIT || seenCursor(history, next));
  const progress =
    eligible && mounted && !cycle && sameReader() ? (
      <div className="space-y-2">
        <p role="status" className="text-sm text-muted-foreground">
          {m.public_read_preparing({}, { locale: locale as never })}
        </p>
        <SearchProgress
          key={key}
          receipt={receipt}
          locale={locale}
          limit={waiting ? 8 : 3}
          delay={waiting ? preparationDelay : 200}
          retryAt={retryAt}
          onStop={cancel}
          read={() => {
            if (request.current || !sameReader()) return;
            const attempted = next ?? cursor;
            const options = typeListQuery(
              locale,
              node,
              JSON.stringify(target),
              attempted,
              {
                incarnation: instance,
                state: realm ? (reader ? 'signed-in' : 'signed-out') : 'public',
                mode: realm ? 'current' : 'public',
                ...(realm ? { expectedReader: reader } : {}),
              },
              { isCurrent: sameReader },
            );
            const active = options.queryKey;
            request.current = active;
            void client
              .fetchQuery(options)
              .then((result) => acceptSlot(result, node, target, locale, config, context, reader, attempted))
              .catch((): Section => ({ ok: false }))
              .then((section) => {
                if (request.current !== active || !sameReader()) return;
                request.current = null;
                setLatest({
                  source,
                  cursor: attempted,
                  history: next ? rememberCursor(history, next) : history,
                  section,
                });
              });
          }}
        />
      </div>
    ) : null;
  if (cycle)
    return { section: { ok: false, status: 409 } as const, cursor: undefined, page: undefined, progress: null };
  return { section, page, progress, cursor: section && !section.ok && section.status === 409 ? undefined : cursor };
}
