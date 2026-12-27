import { useOperation } from '../session/reader';
import { voteReferences, VoteReference } from './vote-references';
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import { Button } from '@rezics/ui/shadcn/button';
import type { RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { accountHref, subjectHref } from '../subject/subject-href';
import { voteDisplayNumber } from './question-contract';
import { executeOwnVoteIntent, voteReadbackForIntent } from './own-votes/actions';
import { useOwnVotesCurrentOrigin } from './own-votes/current-origin';
import type { OwnVotesDepartureControl } from './own-votes/departure';
import { ownVotesCursor } from './own-votes/inventory';
import { OwnVotesWorkspace } from './own-votes/page';

type RecordsProps = { accountId?: string | undefined; audience: 'all' | RecordAudience };

export function RatingRecords({ accountId, audience }: RecordsProps) {
  return accountId === undefined ? <OwnerRecords audience={audience} /> : <PublicRecords accountId={accountId} />;
}

function OwnerRecords({ audience }: Pick<RecordsProps, 'audience'>) {
  const [cursor, setCursor] = useState<string | null>(null);
  const personal = useOperation('rating.personal_directory');
  const filter = audience === 'all' ? undefined : audience;
  const origin = useOwnVotesCurrentOrigin(null, cursor, false, false, 0, filter);
  const departure = useRef<OwnVotesDepartureControl | null>(null);
  return (
    <OwnVotesWorkspace
      embedded
      personal={personal && !!origin.subject}
      key={origin.viewKey}
      audience={filter}
      state={origin.state}
      page={origin.page}
      cursor={cursor}
      locale={origin.locale}
      headingRef={null}
      isCurrent={origin.isCurrent}
      onRefresh={origin.refresh}
      onUpdatePage={origin.updatePage}
      confirmMovement={departure}
      onNavigate={async (move) => {
        if (!origin.isCurrent() || (await departure.current?.confirm())) setCursor(move.cursor);
      }}
      execute={executeOwnVoteIntent}
      review={({ data }) => voteReadbackForIntent(data.intent, data.after)}
    />
  );
}

// Match the public profile's anonymous disclosure, including when its owner opens the profile.
const readPublicRatings = createServerFn({ method: 'GET' })
  .validator((data: { accountId: string; cursor: string | null }) => {
    if (
      typeof data?.accountId !== 'string' ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(data.accountId) ||
      !ownVotesCursor(data.cursor).valid
    )
      throw new Error('Invalid public ratings address');
    return data;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const { kernelClient } = await import('../kernel/client');
    const result = await kernelClient()
      .accounts({ accountId: data.accountId })
      ['rating-votes'].get({
        query: data.cursor === null ? {} : { cursor: data.cursor },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
    if (result.status !== 200 || !result.data || result.data.account.accountId !== data.accountId) return null;
    return result.data;
  });

function PublicRecords({ accountId }: { accountId: string }) {
  const locale = getLocale();
  const [cursor, setCursor] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ['public-ratings', accountId, cursor, locale],
    queryFn: ({ signal }) => readPublicRatings({ data: { accountId, cursor }, signal }),
    gcTime: 0,
    retry: false,
  });
  const page = query.data;
  if (query.isPending) return <p role="status">{m.rating_public_loading()}</p>;
  if (!page || query.isError)
    return (
      <div className="space-y-2">
        <p role="alert">{m.rating_public_unavailable()}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {m.library_my_ratings_retry_page()}
        </Button>
        {cursor && (
          <Button variant="outline" onClick={() => setCursor(null)}>
            {m.library_my_ratings_first()}
          </Button>
        )}
      </div>
    );
  const byRow = voteReferences(
    page.votes.map(({ subject, question }) => ({
      subjectId: subject.id,
      title: subject.label?.value || m.subject_value_unlabelled(),
      questionId: question.id,
      caption: question.label,
    })),
  );
  return (
    <section className="min-w-0 space-y-4">
      <a className="font-medium hover:underline" href={accountHref(locale, page.account.handle)}>
        @{page.account.handle}
      </a>
      {page.votes.length === 0 && (
        <p role="status">{page.next ? m.library_my_ratings_sparse() : m.library_my_ratings_empty()}</p>
      )}
      <ol className="divide-y">
        {page.votes.map(({ subject, question, units }, index) => {
          const references = byRow[index]!;
          const label = subject.label?.value || m.subject_value_unlabelled();
          const destination = subjectHref({ id: subject.id, label }, locale);
          const display = voteDisplayNumber(locale, question);
          return (
            <li key={question.id + subject.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
              <div className="min-w-0 flex-1 wrap-anywhere">
                <Link className="font-medium hover:underline" to={destination.to} params={destination.params}>
                  {label}
                </Link>
                <VoteReference references={references} subject={subject.id} locale={locale} />
                <p className="text-sm text-muted-foreground">
                  {question.label}
                  <VoteReference references={references} question={question.id} locale={locale} />
                </p>
              </div>
              <span className="font-semibold tabular-nums">
                {display.value(units)} / {display.max}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        {cursor && (
          <Button variant="outline" onClick={() => setCursor(null)}>
            {m.library_my_ratings_first()}
          </Button>
        )}
        {page.next && <Button onClick={() => setCursor(page.next)}>{m.library_my_ratings_continue()}</Button>}
      </div>
    </section>
  );
}
