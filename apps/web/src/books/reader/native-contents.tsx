import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useId, useState, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { browserSessionOwner } from '../../session/browser-state';
import { rememberCursor, seenCursor, type CursorHistory } from '../../search/visited-pages';
import type { SubjectPageData } from '../../features/pages/page-model';
import { subjectPageRealm } from '../../features/pages/subject-page-summary';
import { profileRelationWindows, type ProfileRelationWindow } from '../../features/pages/profile-relation-windows';
import { m } from '../../paraglide/messages.js';
import { ContentsDisclosure, contentsPreviewSize } from './contents-disclosure';

export const NativeContentsActive = createContext(true);
export const NativeContentsContext = createContext<SubjectPageData | undefined>(undefined);

async function nextWindow(
  client: QueryClient,
  source: SubjectPageData,
  locale: string,
  current: ProfileRelationWindow,
  cursor: string,
  signal: AbortSignal,
) {
  if (!source.subject) return;
  const { subjectViewPagesQuery } = await import('../../features/pages/subject-queries');
  signal.throwIfAborted();
  const result = await client.fetchQuery({
    ...subjectViewPagesQuery(
      source.subject,
      locale,
      'contents',
      cursor,
      subjectPageRealm(source),
      current.node,
      source.requestedReader ?? null,
      source.requestedBoard,
    ),
    gcTime: 0,
  });
  if (result.kind !== 'page') return;
  const { page } = result;
  if (
    page.subject !== source.subject ||
    page.context?.id !== source.context?.id ||
    page.profile !== source.profile ||
    page.catalogue?.digest !== source.catalogue?.digest ||
    (page.requestedReader ?? null) !== (source.requestedReader ?? null) ||
    page.requestedBoard !== source.requestedBoard ||
    page.continuation?.node !== current.node ||
    page.continuation.cursor !== cursor
  )
    return;
  const next = profileRelationWindows(page, { includeAliases: true }).find(
    (item) => item.node === current.node && item.direction === current.direction && item.property === current.property,
  );
  if (!next?.valid || next.status !== 200 || next.cursor !== cursor || (!next.complete && !next.next)) return;
  if (
    source.catalogue?.directions?.length &&
    !page.catalogue?.directions?.some(
      (item) =>
        item.state === 'admitted' &&
        item.property === current.property &&
        item.direction === current.direction &&
        item.release === source.catalogue?.digest,
    )
  )
    return;
  return next;
}

type Expansion = {
  source: SubjectPageData['reads'] | undefined;
  scope: string;
  extra: ProfileRelationWindow[];
  requestedLimit?: number | undefined;
  skipped?: string | null | undefined;
  history?: CursorHistory | undefined;
  remaining: number;
  limit: number;
  status: 'idle' | 'pending' | 'failed';
};

/** Preserve each row's source cursor, even when one eight-row reveal crosses a native page boundary. */
export function useNativeContents<Row>({
  native,
  rows,
  locale,
  project,
  revealIndex = -1,
}: {
  native: ProfileRelationWindow | undefined;
  locale: string;
  rows: readonly Row[];
  project(next: ProfileRelationWindow): readonly Row[] | undefined;
  revealIndex?: number | undefined;
}) {
  const listId = useId();
  const source = useContext(NativeContentsContext);
  const client = useContext(QueryClientContext);
  const visible = useContext(NativeContentsActive);
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const scope = JSON.stringify([
    owner.revision,
    source?.subject,
    source?.context?.id,
    source?.catalogue?.digest,
    source?.requestedReader,
    source?.requestedBoard,
    locale,
    native?.node,
    native?.property,
    native?.direction,
    native?.cursor,
  ]);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(
    () => () => {
      active.current?.abort();
      active.current = null;
    },
    [scope, source?.reads, client],
  );
  const [expanded, setExpanded] = useState<Expansion>();
  const state: Expansion =
    expanded && expanded.source === source?.reads && expanded.scope === scope
      ? expanded
      : {
          source: source?.reads,
          scope,
          extra: [],
          remaining: !native?.cursor && native?.caughtUp !== false ? 3 : 0,
          limit: Math.max(contentsPreviewSize, revealIndex + 1),
          status: 'idle',
        };
  const inline = !!(source && native && client);
  const entries = rows.map((row) => ({ row, cursor: native?.cursor }));
  let last = native;
  for (const window of state.extra) {
    const batch = project(window);
    if (!batch) break;
    entries.push(...batch.map((row) => ({ row, cursor: window.cursor })));
    last = window;
  }
  const offered = state.skipped === undefined ? last?.next : state.skipped;
  const cursor =
    inline &&
    last?.status === 200 &&
    last.valid &&
    offered &&
    offered !== native?.cursor &&
    !seenCursor(state.history, offered)
      ? offered
      : undefined;
  async function more(automatic = false) {
    if (active.current || !visible || owner !== browserSessionOwner.getSnapshot()) return;
    const limit = state.requestedLimit ?? Math.min(state.limit, entries.length) + contentsPreviewSize;
    if (limit <= entries.length || !source || !client || !last || !cursor) {
      setExpanded({ ...state, limit, remaining: 0, requestedLimit: undefined });
      return;
    }
    const controller = new AbortController();
    active.current = controller;
    const pending = {
      ...state,
      requestedLimit: limit,
      status: 'pending' as const,
    };
    setExpanded(pending);
    const next = await nextWindow(client, source, locale, last, cursor, controller.signal).catch(() => undefined);
    if (controller.signal.aborted || owner !== browserSessionOwner.getSnapshot()) return;
    active.current = null;
    const batch = next && project(next);
    if (!next || !batch) {
      setExpanded((current) => (current === pending ? { ...pending, status: 'failed', remaining: 0 } : current));
      return;
    }
    // Keep no empty response bodies. A failed read can retry the exact cursor,
    // and collapsing must not send a reader back to a skipped empty first page.
    setExpanded((current) =>
      current !== pending
        ? current
        : {
            ...state,
            limit: batch.length ? limit : Math.min(limit, entries.length),
            requestedLimit: batch.length ? undefined : limit,
            extra: batch.length ? [...state.extra, next] : state.extra,
            skipped: batch.length ? undefined : (next.next ?? null),
            history: rememberCursor(state.history, cursor),
            remaining: batch.length || next.caughtUp === false ? 0 : (automatic ? state.remaining : 4) - 1,
            status: 'idle',
          },
    );
  }
  const follow =
    visible &&
    cursor &&
    state.status === 'idle' &&
    state.remaining > 0 &&
    (state.skipped !== undefined || !entries.length);
  useVisibleRead(cursor, follow ? 0 : null, () => void more(true));
  return {
    inline,
    exhausted: inline && !entries.length && !cursor && state.skipped === null,
    listId,
    rows: native ? entries.slice(0, state.limit) : entries,
    footer: native && (
      <>
        {state.status === 'failed' && (
          <p role="status" className="text-center text-sm text-muted-foreground">
            {m.subject_section_failed({}, { locale: locale as never })}
          </p>
        )}
        <ContentsDisclosure
          slot="native-contents-disclosure"
          locale={locale}
          controls={entries.length ? listId : undefined}
          pending={!visible || state.status === 'pending'}
          onMore={state.limit < entries.length || cursor ? () => void more() : undefined}
          onLess={
            (state.limit > contentsPreviewSize && entries.length > contentsPreviewSize) ||
            state.extra.length > (rows.length ? 0 : 1)
              ? () =>
                  setExpanded({
                    ...state,
                    limit: contentsPreviewSize,
                    requestedLimit: undefined,
                    extra: rows.length ? [] : state.extra.slice(0, 1),
                    status: 'idle',
                    remaining: 0,
                    history: undefined,
                    skipped: undefined,
                  })
              : undefined
          }
        />
      </>
    ),
  };
}
