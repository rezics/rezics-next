import { useContext, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowUpRight } from 'lucide-react';
import { SubjectFavoriteVisibility } from '../../favorites/subject-visibility';
import { ReadingMatches, ReadingMatchChoices } from '../../features/pages/reading-matches';
import { subjectOwnRatingQuery } from '../../features/pages/subject-queries';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { LikeAction } from '../../threads/like-action';
import { OwnRatingReviews } from '../../threads/own-rating-reviews';
import { useHistoryAddress, useHistoryCurrentOrigin } from '../activity/history-current-origin';
import { Exposure } from '../application';
import { entryTargetScope } from '../entry-title';
import { FollowVisibility } from '../follow-visibility';
import { ReadingFeedbackAction } from '../reading-signals/action';
import { audienceLabel } from '../record-audience';
import { recordHref } from '../record-links';
import type { SubjectReference } from '../subject-ref';
import { BookPrivacyRatingContext } from './rating';

type Props = {
  subject: SubjectReference;
  locale: string;
  allowLike: boolean;
  publicCollections: ReactNode;
  current: () => boolean;
  close: () => void;
};

const voteRead = ['rating.vote_get'] as const;

/** The standard question applies to works. A missing answer says nothing about edition or community votes. */
function WorkRating({ subject, locale, current }: Pick<Props, 'subject' | 'locale' | 'current'>) {
  const address = useHistoryAddress(null, undefined, locale);
  const origin = useHistoryCurrentOrigin(JSON.stringify([address.key, subject.id]), voteRead);
  const active = () => current() && address.isCurrent() && origin.current(0);
  const read = useQuery(
    {
      ...subjectOwnRatingQuery(subject.id, locale, {
        reader: origin.subject,
        admission: origin.epoch(0) ?? 0,
        view: origin.readKey(0),
        cacheEpoch: 0,
        isCurrent: active,
      }),
      enabled: !!origin.subject && origin.allowed[0] === true && address.isCurrent(),
      gcTime: 0,
    },
    origin.client,
  );
  const answer = read.isSuccess && origin.allowed[0] && read.data.kind === 'ready' ? read.data : null;
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
      {m.reading_privacy_work_rating()}
      {read.isFetching ? (
        <span role="status">{m.subject_rating_control_reading()}</span>
      ) : answer?.units === null ? (
        <span className="text-muted-foreground">{m.reading_privacy_no_rating()}</span>
      ) : answer?.audience ? (
        <span className="font-medium">{audienceLabel(answer.audience)}</span>
      ) : (
        <>
          <span role="status">{m.subject_rating_control_unavailable()}</span>
          <Button
            className="ui-control"
            variant="outline"
            type="button"
            onClick={() => active() && void read.refetch()}
          >
            {m.status_retry()}
          </Button>
        </>
      )}
    </div>
  );
}

/** Leave the status draft in place while inspecting another record's own editor. */
function OwnerLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-description={m.books_catalogue_new_tab()}
      className="inline-flex min-h-11 max-w-full items-center gap-1 font-medium text-primary underline underline-offset-4"
    >
      {label}
      <ArrowUpRight className="size-4 shrink-0" aria-hidden />
    </a>
  );
}

export function BookPrivacy({ subject, locale, allowLike, publicCollections, current, close }: Props) {
  const rating = useContext(BookPrivacyRatingContext);
  const work = subject.type === 'schema:Book';
  if (!work && subject.type !== 'bf:Instance') return null;
  const editor =
    rating?.subjectId === subject.id && rating.subjectType === subject.type && rating.locale === locale
      ? rating.editor
      : null;
  const title = [entryTargetScope({ id: subject.id, type: subject.type }), subject.label].join(' · ');
  return (
    <section className="grid min-w-0 gap-2 border-t pt-4 text-sm wrap-anywhere">
      <h3 className="font-semibold">{m.reading_privacy_heading()}</h3>
      <p>{m.reading_privacy_scope()}</p>
      <div className="grid min-w-0 divide-y">
        {allowLike && (
          <LikeAction
            target={{ kind: 'subject', id: subject.id }}
            current={current}
            savePanel={{ open: true, render: (row) => row }}
          />
        )}
        <Exposure operation="follow.get">
          <FollowVisibility
            targetId={subject.id}
            compactTitle={subject.label}
            locale={locale as Locale}
            isCurrent={current}
            allowPublic
            showDirectory={false}
            remove={null}
            close={close}
          />
        </Exposure>
        <SubjectFavoriteVisibility subjectId={subject.id} title={title} current={current} />
        <Exposure operation="rating.vote_get">
          {editor ? (
            <div className="grid min-w-0 gap-2 py-2">
              {work && (
                <p className="flex flex-wrap justify-between gap-2">
                  {m.reading_privacy_work_rating()}
                  {rating?.audience && <span className="font-medium">{audienceLabel(rating.audience)}</span>}
                </p>
              )}
              {editor}
            </div>
          ) : work ? (
            <WorkRating subject={subject} locale={locale} current={current} />
          ) : null}
        </Exposure>
      </div>
      <p>
        {m.reading_privacy_votes()} {m.work_rating_anonymous()}
      </p>
      <div className="flex flex-wrap items-center gap-x-4">
        <Exposure operation="rating.own_votes_page">
          <OwnerLink
            href={recordHref(locale, { kind: 'ratings', audience: 'public' })}
            label={m.reading_privacy_public_ratings()}
          />
        </Exposure>
        {!allowLike && (
          <OwnerLink href={recordHref(locale, { kind: 'likes', audience: 'all' })} label={m.library_manage_likes()} />
        )}
        <Exposure operation="content_favorite.list">
          <OwnerLink href={recordHref(locale, { kind: 'favorites', audience: 'all' })} label={m.favorites_heading()} />
        </Exposure>
      </div>
      <div className="grid min-w-0 gap-2 border-t py-3">
        <p>{m.reading_privacy_feedback()}</p>
        <ReadingFeedbackAction subjectId={subject.id} title={title} />
      </div>
      {work && (
        <div className="grid min-w-0 gap-2 border-t py-3">
          <p>{m.reading_privacy_partners()}</p>
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <ReadingMatches subjectId={subject.id} title={subject.label} locale={locale} />
            <ReadingMatchChoices locale={locale} />
          </div>
        </div>
      )}
      <p className="border-t pt-3">{m.reading_privacy_publications()}</p>
      {publicCollections}
      <div className="flex flex-wrap items-center gap-x-4">
        <Exposure operation="account.collections">
          <OwnerLink href={`/${locale}/settings#privacy`} label={m.reading_privacy_collections()} />
        </Exposure>
        <Exposure operation="published_log.list">
          <OwnerLink href={`/${locale}/library/logs`} label={m.library_my_logs_heading()} />
        </Exposure>
        <OwnRatingReviews subjectId={subject.id} locale={locale} />
      </div>
    </section>
  );
}
