import { useInfiniteQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { AchievementOperatorPage, AchievementsPage } from '../achievements';
import { useSession } from '../../session';
import {
  previewAchievementVersion,
  readAchievementMemberPage,
  readAchievementOperatorPage,
  writeAchievementDefinition,
  writeAchievementVisibility,
  type AchievementPage,
} from './actions';
import { AchievementReadError, useAchievementViewer, type AchievementViewer } from './viewer';
import type { AchievementReadResult } from './transport.server';

function PageState({ title, error, retry }: { title: string; error?: unknown; retry?: (() => void) | undefined }) {
  const denied = error instanceof AchievementReadError && error.state === 'denied';
  return (
    <section className="mx-auto grid w-full min-w-0 max-w-3xl gap-4 px-4 py-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p role="status">
        {denied
          ? 'This private trial is unavailable for your account.'
          : error
            ? 'Couldn’t load achievements.'
            : 'Loading achievements…'}
      </p>
      {retry && !denied && (
        <Button className="justify-self-start" variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </section>
  );
}

type PageReader<Row> = (input: {
  data: string;
  signal: AbortSignal;
}) => Promise<AchievementReadResult<AchievementPage<Row>>>;

function useAchievementPages<Row>(viewer: AchievementViewer, kind: 'member' | 'operator', read: PageReader<Row>) {
  const query = useInfiniteQuery({
    queryKey: [...viewer.prefix, kind],
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => viewer.read(() => read({ data: pageParam, signal })),
    getNextPageParam: (last) => last.next ?? undefined,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  return {
    query,
    rows: query.data?.pages.flatMap(({ rows }) => rows),
    async next() {
      await query.fetchNextPage({ throwOnError: true });
    },
  };
}

function denied(error: unknown): boolean {
  return error instanceof AchievementReadError && error.state === 'denied';
}

function MemberPage({ viewer }: { viewer: AchievementViewer }) {
  const { query, rows, next } = useAchievementPages(viewer, 'member', readAchievementMemberPage);
  if (!rows || denied(query.error))
    return (
      <PageState
        title="Achievements"
        error={query.error}
        retry={query.error ? () => void query.refetch() : undefined}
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
      {...(query.hasNextPage ? { onLoadMore: next } : {})}
    />
  );
}

function OperatorPage({ viewer }: { viewer: AchievementViewer }) {
  const { query, rows, next } = useAchievementPages(viewer, 'operator', readAchievementOperatorPage);
  if (!rows || denied(query.error))
    return (
      <PageState
        title="Manage achievements"
        error={query.error}
        retry={query.error ? () => void query.refetch() : undefined}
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
      onPreview={(data) => {
        const headers = viewer.csrfHeader();
        return viewer.read(() => previewAchievementVersion({ data, headers }));
      }}
      onCreateDraft={(input) => write({ operation: 'draft', input })}
      onPublish={(input) => write({ operation: 'publish', input })}
      onRetire={(input) => write({ operation: 'retire', input })}
      onCorrect={(input) => write({ operation: 'correct', input })}
      {...(query.hasNextPage ? { onLoadMore: next } : {})}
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
  return <PageState title={operator ? 'Manage achievements' : 'Achievements'} error={error} />;
}
