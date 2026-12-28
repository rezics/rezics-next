import { QueryClientContext, type QueryClient } from '@tanstack/react-query';
import { createContext, useContext, useId, useState } from 'react';
import type { SubjectPageData } from '../../features/pages/page-model';
import { subjectPageRealm } from '../../features/pages/subject-page-summary';
import { profileRelationWindows, type ProfileRelationWindow } from '../../features/pages/profile-relation-windows';
import { m } from '../../paraglide/messages.js';
import { ContentsDisclosure, contentsPreviewSize } from './contents-disclosure';

export const NativeContentsContext = createContext<SubjectPageData | undefined>(undefined);

async function nextWindow(
  client: QueryClient,
  source: SubjectPageData,
  locale: string,
  current: ProfileRelationWindow,
  cursor: string,
) {
  if (!source.subject) return;
  const { subjectViewPagesQuery } = await import('../../features/pages/subject-queries');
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
  const scope = JSON.stringify([locale, native?.node, native?.property, native?.direction, native?.cursor]);
  const [expanded, setExpanded] = useState<Expansion>();
  const state: Expansion =
    expanded && expanded.source === source?.reads && expanded.scope === scope
      ? expanded
      : {
          source: source?.reads,
          scope,
          extra: [],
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
  const cursor = inline && last?.status === 200 && last.valid ? last.next : undefined;
  const more = async () => {
    const limit = Math.min(state.limit, entries.length) + contentsPreviewSize;
    if (limit <= entries.length || !source || !client || !last || !cursor) {
      setExpanded({ ...state, limit });
      return;
    }
    const pending = { ...state, status: 'pending' as const };
    setExpanded(pending);
    const next = await nextWindow(client, source, locale, last, cursor).catch(() => undefined);
    const visited = [native, ...state.extra];
    if (
      !next ||
      (next.next && (next.next === cursor || visited.some((page) => page?.cursor === next.next))) ||
      !project(next)
    ) {
      setExpanded((current) => (current === pending ? { ...state, status: 'failed' } : current));
      return;
    }
    setExpanded((current) =>
      current === pending ? { ...state, limit, extra: [...state.extra, next], status: 'idle' } : current,
    );
  };
  return {
    inline,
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
          pending={state.status === 'pending'}
          onMore={state.limit < entries.length || cursor ? more : undefined}
          onLess={
            state.limit > contentsPreviewSize || state.extra.length
              ? () => setExpanded({ ...state, limit: contentsPreviewSize, extra: [], status: 'idle' })
              : undefined
          }
        />
      </>
    ),
  };
}
