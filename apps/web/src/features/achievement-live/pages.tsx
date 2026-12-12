import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AchievementOperatorPage, AchievementsPage } from '../achievements';
import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session';
import {
  compareAchievementVersions,
  previewAchievementVersion,
  readAchievementMemberPage,
  readAchievementOperatorPage,
  writeAchievementDefinition,
  writeAchievementVisibility,
  type AchievementPage,
} from './actions';
import { AchievementReadError, useAchievementViewer, type AchievementViewer } from './viewer';
import type { AchievementReadResult } from './transport.server';

function PageState({
  title,
  error,
  retry,
  navigation,
}: {
  title: string;
  error?: unknown;
  retry?: (() => void) | undefined;
  navigation?: ReactNode;
}) {
  const denied = error instanceof AchievementReadError && error.state === 'denied';
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-3xl gap-4 px-4 py-8 sm:px-6">
      <h1 tabIndex={-1} className="text-3xl font-semibold tracking-tight">
        {title}
      </h1>
      <p role="status">
        {denied
          ? 'This private trial is unavailable for your account.'
          : error
            ? 'Couldn’t load achievements.'
            : 'Loading achievements…'}
      </p>
      {retry && !denied && (
        <Button className="ui-control justify-self-start" variant="outline" onClick={retry}>
          {m.sources_retry()}
        </Button>
      )}
      {!denied && navigation}
    </section>
  );
}

type PageReader<Row> = (input: {
  data: string;
  signal: AbortSignal;
}) => Promise<AchievementReadResult<AchievementPage<Row>>>;

const retainedAchievementAddresses = 9;

function useAchievementPages<Row>(viewer: AchievementViewer, kind: 'member' | 'operator', read: PageReader<Row>) {
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors.at(-1)!;
  const query = useQuery({
    queryKey: [...viewer.prefix, kind, cursor],
    queryFn: ({ signal }) => viewer.read(() => read({ data: cursor, signal })),
    placeholderData: keepPreviousData,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const navigationRef = useRef<HTMLElement>(null);
  const focusAfterMove = useRef(false);
  useEffect(() => {
    if (!focusAfterMove.current || query.isPending || query.isPlaceholderData) return;
    focusAfterMove.current = false;
    navigationRef.current?.closest('section')?.querySelector('h1')?.focus();
  }, [cursor, query.isPending, query.isPlaceholderData]);
  const next = query.data?.next;
  const hasPrevious = cursors.length > 1;
  const moving = query.isPending || query.isPlaceholderData;
  const navigation =
    cursor || next ? (
      <nav aria-label="Achievement pages" aria-busy={moving} className="mt-4 flex flex-wrap gap-2" ref={navigationRef}>
        {cursors[0] !== '' && (
          <Button
            className="ui-control"
            disabled={moving}
            variant="outline"
            onClick={() => {
              focusAfterMove.current = true;
              setCursors(['']);
            }}
          >
            First page
          </Button>
        )}
        {hasPrevious && (
          <Button
            className="ui-control"
            disabled={moving}
            variant="outline"
            onClick={() => {
              focusAfterMove.current = true;
              setCursors(cursors.slice(0, -1));
            }}
          >
            Previous page
          </Button>
        )}
        {next && (
          <Button
            className="ui-control"
            disabled={moving}
            variant="outline"
            onClick={() => {
              focusAfterMove.current = true;
              setCursors([...cursors, next].slice(-retainedAchievementAddresses));
            }}
          >
            Next page
          </Button>
        )}
      </nav>
    ) : null;
  return { query, rows: query.data?.rows, navigation };
}

function denied(error: unknown): boolean {
  return error instanceof AchievementReadError && error.state === 'denied';
}

function MemberPage({ viewer }: { viewer: AchievementViewer }) {
  const { query, rows, navigation } = useAchievementPages(viewer, 'member', readAchievementMemberPage);
  if (!rows || denied(query.error))
    return (
      <PageState
        title={m.rwearned_title()}
        error={query.error}
        retry={query.error ? () => void query.refetch() : undefined}
        navigation={navigation}
      />
    );

  return (
    <AchievementsPage
      rows={rows}
      onSetVisibility={async (data) => {
        const headers = viewer.csrfHeader();
        await viewer.read(() => writeAchievementVisibility({ data, headers }));
        await viewer.refresh();
      }}
      navigation={navigation}
    />
  );
}

function OperatorPage({ viewer }: { viewer: AchievementViewer }) {
  const { query, rows, navigation } = useAchievementPages(viewer, 'operator', readAchievementOperatorPage);
  if (!rows || denied(query.error))
    return (
      <PageState
        title="Manage achievements"
        error={query.error}
        retry={query.error ? () => void query.refetch() : undefined}
        navigation={navigation}
      />
    );

  const write = async (data: Parameters<typeof writeAchievementDefinition>[0]['data']) => {
    const headers = viewer.csrfHeader();
    await viewer.read(() => writeAchievementDefinition({ data, headers }));
    await viewer.refresh();
  };
  return (
    <AchievementOperatorPage
      definitions={rows}
      onCompare={(data, signal) => viewer.read(() => compareAchievementVersions({ data, signal }))}
      onPreview={(data) => {
        const headers = viewer.csrfHeader();
        return viewer.read(() => previewAchievementVersion({ data, headers }));
      }}
      onCreateDraft={(input) => write({ operation: 'draft', input })}
      onPublish={(input) => write({ operation: 'publish', input })}
      onRetire={(input) => write({ operation: 'retire', input })}
      onCorrect={(input) => write({ operation: 'correct', input })}
      navigation={navigation}
    />
  );
}

export function LiveAchievementsPage({ operator = false }: { operator?: boolean }) {
  const session = useSession();
  const viewer = useAchievementViewer();
  if (viewer && session.state === 'signed-in') {
    return operator ? <OperatorPage key={viewer.id} viewer={viewer} /> : <MemberPage key={viewer.id} viewer={viewer} />;
  }
  const error =
    session.state === 'signed-out' || session.state === 'unavailable'
      ? new AchievementReadError(session.state === 'signed-out' ? 'denied' : 'unavailable')
      : undefined;
  return <PageState title={operator ? 'Manage achievements' : m.rwearned_title()} error={error} />;
}
