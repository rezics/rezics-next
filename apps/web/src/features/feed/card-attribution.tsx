import { cn } from '@rezics/ui/utils';
import { ResourceIdentifier } from '../../resource-identifier';
import { RecordedVote } from '../../threads/recorded-vote';
import { ActivityTime } from '@rezics/ui/relative-time';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { AccountPreview } from '../../accounts/preview/account-preview';
import { LanguageTag, SpoilerBlur } from '../pages/values';
import { accountLookupHref, subjectHref } from '../../subject/subject-href';
import { coverSrc } from '../../media/cover-src';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedItem } from '../pages/home-feed-read';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ReviewedSubjectLink, RecordedRating } from '../../threads/review-attribution';
import { feedCardKind, feedCardKindLabel, feedCardLinkClassName } from './card-presentation';

// Action labels and jump menus must still distinguish two posts in the same thread by the same author.
export function feedCardTime(
  value: string | null | undefined,
  locale: string,
  includeTime = false,
): { value: string; text: string } | null {
  if (!value) return null;
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) return null;
  return {
    value,
    text: includeTime
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: new Date(instant).getUTCSeconds() ? 'medium' : 'short',
          timeZone: 'UTC',
          hourCycle: 'h23',
        }).format(instant) + '\u00a0UTC'
      : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(instant),
  };
}

export function feedCardByline(item: FeedItem, locale: string) {
  const summary = item.summary;
  const author = 'author' in summary ? summary.author : undefined;
  const time =
    'createdAt' in summary ? feedCardTime(summary.createdAt, locale, item.destination.kind === 'post') : null;
  const options = { locale: locale as Locale };
  const name = author?.displayName || (author?.handle ? `@${author.handle}` : m.thread_author_unknown({}, options));
  const attribution =
    'publishedByDelegate' in summary && summary.publishedByDelegate === true
      ? m.publishing_byline({}, options)
      : undefined;
  return { name, time, author, attribution };
}

/** The thread headline is shared by every post. Keep the same byline on jumps, links and actions. */
export function feedPostByline(item: FeedItem, locale: string) {
  if (item.destination.kind !== 'post') return;
  const { name, time, attribution } = feedCardByline(item, locale);
  return [feedCardKindLabel(feedCardKind(item), locale), name, time?.text, attribution].filter(Boolean).join(' · ');
}

export function WorkByline({ item, locale }: { item: FeedItem; locale: string }) {
  if (!('label' in item.summary)) return null;
  const authors = item.summary.authors;
  const summaryName = item.summary.label?.value.trim();
  if (!authors?.length) return null;
  const parts = new Intl.ListFormat(locale, { type: 'conjunction', style: 'narrow' }).formatToParts(
    authors.map(({ label }) => label.value),
  );
  let next = 0;
  return (
    <span
      data-feed-work-authors
      className={cn(
        'min-w-0 truncate focus-within:overflow-visible focus-within:whitespace-normal',
        summaryName && 'shrink-[6] @max-[20rem]/content-item:hidden',
      )}
    >
      {summaryName && (
        <span aria-hidden className="me-2">
          ·
        </span>
      )}
      {parts.map((part) => {
        if (part.type === 'literal') return part.value;
        const { id, label } = authors[next++]!;
        return (
          <a
            key={id}
            className="rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            href={subjectHref({ id, label: label.value }, locale).href}
            lang={label.language}
          >
            <bdi>{label.value}</bdi>
          </a>
        );
      })}
    </span>
  );
}

export function FeedCardByline({ item, locale, now }: { item: FeedItem; locale: string; now?: string | undefined }) {
  const { name, time, author, attribution } = feedCardByline(item, locale);
  const href = accountLookupHref(locale, author?.handle);
  const authorAvatar = (author && 'avatar' in author ? author.avatar : null) as CoverSummary | null;
  const portrait =
    authorAvatar && !authorAvatar.withheld ? (
      <Cover
        subject={{ id: item.id, title: name, types: [] }}
        cover={{ ...authorAvatar, variants: [...authorAvatar.variants] }}
        ratio="1:1"
        size="fill"
        src={coverSrc}
        inline
        decorative
      />
    ) : null;
  const identity = (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 [overflow-wrap:anywhere]">
      {portrait && <span className="block w-8 shrink-0 overflow-hidden rounded-full">{portrait}</span>}
      <span className="min-w-0 truncate">
        <bdi className="text-[15px] font-semibold text-foreground">{name}</bdi>
        {author?.displayName && author.handle && author.displayName !== `@${author.handle}` ? (
          <>
            {' '}
            <bdi className="text-muted-foreground">@{author.handle}</bdi>
          </>
        ) : null}
      </span>
    </span>
  );
  return (
    <>
      <span className="inline-flex min-w-0 max-w-full shrink" data-feed-card-author>
        {href ? (
          <AccountPreview id={null} name={name} href={href} handle={author!.handle!} avatar={authorAvatar}>
            <a href={href} className={feedCardLinkClassName}>
              {identity}
            </a>
          </AccountPreview>
        ) : (
          identity
        )}
      </span>
      {attribution && <span>{attribution}</span>}
      {time ? (
        <ActivityTime data-feed-card-time="created" value={time.value} now={now} locale={locale} inspect />
      ) : null}
    </>
  );
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function id(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 128;
}

/** Shared admitted review context; labels never replace the native citation identity. */
export function PublicReviewDetails({ context: supplied, locale }: { context: unknown; locale: string }) {
  const context = record(supplied) ? supplied : undefined;
  if (!context) return null;
  const options = { locale: locale as Locale };
  const target = record(context.target) ? context.target : undefined;
  const targetSubject =
    target?.state === 'available' && record(target.subject) && id(target.subject.id) ? target.subject : undefined;
  const subjectId = targetSubject && id(targetSubject.id) ? targetSubject.id : undefined;
  const label = record(targetSubject?.label) ? targetSubject.label : undefined;
  const subjectLabel = typeof label?.value === 'string' ? label.value : m.subject_value_unlabelled({}, options);
  const subjectLanguage = typeof label?.language === 'string' ? label.language : undefined;
  const citation = record(context.citation) ? context.citation : undefined;
  const questionRecord = record(citation?.question) ? citation.question : undefined;
  const questionId = questionRecord && id(questionRecord.id) ? questionRecord.id : undefined;
  const questionLabel = typeof questionRecord?.label === 'string' ? questionRecord.label : undefined;
  const questionRevision = questionRecord?.revision;
  const citedUnits = citation?.units;
  const voteRevision =
    typeof citation?.voteRevision === 'number' && Number.isSafeInteger(citation.voteRevision)
      ? citation.voteRevision
      : undefined;
  const grain = questionRecord?.grain;
  const recordedGrain =
    grain === 'work' || grain === 'release' || grain === 'episode' || grain === 'character' ? grain : undefined;
  const scaleRecord = record(questionRecord?.scale) ? questionRecord.scale : undefined;
  const recordedScale =
    typeof scaleRecord?.min === 'number' &&
    Number.isFinite(scaleRecord.min) &&
    typeof scaleRecord.max === 'number' &&
    Number.isFinite(scaleRecord.max) &&
    typeof scaleRecord.displayStep === 'number' &&
    Number.isFinite(scaleRecord.displayStep)
      ? { min: scaleRecord.min, max: scaleRecord.max, displayStep: scaleRecord.displayStep }
      : undefined;
  const question =
    citation?.state === 'available' &&
    questionId &&
    questionLabel !== undefined &&
    typeof questionRevision === 'number' &&
    Number.isSafeInteger(questionRevision) &&
    typeof citedUnits === 'number' &&
    Number.isSafeInteger(citedUnits)
      ? {
          id: questionId,
          label: questionLabel,
          revision: questionRevision,
          voteRevision,
          units: citedUnits,
          grain: recordedGrain,
          scale: recordedScale,
        }
      : undefined;
  const status =
    citation?.state === 'absent'
      ? m.thread_review_citation_absent({}, options)
      : citation?.state === 'withheld'
        ? m.post_history_score_concealed({}, options)
        : citation?.state === 'failed'
          ? m.post_history_score_failed({}, options)
          : undefined;
  if (!subjectId && !question && !status) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 20 });
  return (
    <section className="min-w-0 space-y-1" data-feed-review-context>
      {subjectId ? (
        <p className="flex min-w-0 flex-wrap gap-x-2" data-feed-review-subject={subjectId}>
          <ReviewedSubjectLink
            id={subjectId}
            title={subjectLabel}
            language={subjectLanguage}
            type={typeof targetSubject?.kind === 'string' ? targetSubject.kind : undefined}
            locale={locale}
          />
        </p>
      ) : null}
      {question ? (
        <details
          className="min-w-0"
          data-feed-review-citation
          data-feed-review-question={question.id}
          data-feed-review-question-revision={question.revision}
          data-feed-review-vote-revision={question.voteRevision}
          data-feed-review-units={question.units}
          data-feed-review-question-grain={question.grain}
          data-feed-review-scale-min={question.scale?.min}
          data-feed-review-scale-max={question.scale?.max}
          data-feed-review-scale-step={question.scale?.displayStep}
        >
          <NativeDisclosureSummary className="w-fit">
            <RecordedRating
              questionId={question.id}
              units={question.units}
              label={question.label}
              scale={question.scale}
              locale={locale}
            />
          </NativeDisclosureSummary>
          <p className="text-sm">{m.profile_contribution_historical_citation({}, options)}</p>
          {question.voteRevision === undefined ? (
            <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span>{m.post_history_citation_identity()}</span>
              <ResourceIdentifier label={m.post_history_question({}, options)} value={question.id} locale={locale} />
              <span>{m.home_feed_review_cited_units({ units: number.format(question.units) }, options)}</span>
            </p>
          ) : (
            <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              <RecordedVote
                units={number.format(question.units)}
                questionId={question.id}
                revision={number.format(question.voteRevision)}
                locale={locale}
              />
            </p>
          )}
          <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
            {m.rating_question_revision({ revision: number.format(question.revision) }, options)}
            {question.scale ? (
              <>
                {' · '}
                {m.subject_community_recorded_scale(
                  {
                    min: number.format(question.scale.min),
                    max: number.format(question.scale.max),
                    step: number.format(question.scale.displayStep),
                  },
                  options,
                )}
              </>
            ) : null}
          </p>
        </details>
      ) : status ? (
        <p role="status" data-feed-review-citation-state={citation?.state}>
          {status}
        </p>
      ) : null}
    </section>
  );
}

/** Only the supplied immediate parent, with its own spoiler and exact revision destination. */
export function PublicReplyParent({
  context: supplied,
  locale,
  thread,
}: {
  context: unknown;
  locale: string;
  thread: { id: string; title?: string | null };
}) {
  const context = record(supplied) ? supplied : undefined;
  if (!context || context.kind !== 'reply' || !record(context.parent)) return null;
  const parent = context.parent;
  const options = { locale: locale as Locale };
  const parentId = id(parent.id) ? parent.id : undefined;
  if (parent.state === 'withheld')
    return <p data-feed-parent-context="withheld">{m.thread_reply_parent_unavailable({}, options)}</p>;
  if (parent.state === 'removed' && parentId)
    return (
      <p data-feed-parent-context="removed">
        <a href={threadLocation(locale, thread, undefined, parentId)} className={feedCardLinkClassName}>
          {m.thread_reply_parent_deleted({}, options)}
        </a>
      </p>
    );
  const revisionId = id(parent.revisionId) ? parent.revisionId : undefined;
  const spoiler = parent.spoiler;
  const excerptValue = parent.excerpt;
  const languageValue = parent.language;
  if (
    parent.state !== 'available' ||
    !parentId ||
    !revisionId ||
    typeof spoiler !== 'boolean' ||
    !(excerptValue === null || typeof excerptValue === 'string') ||
    !(languageValue === null || typeof languageValue === 'string')
  )
    return null;
  const author = record(parent.author) ? parent.author : undefined;
  const handle = typeof author?.handle === 'string' ? author.handle : undefined;
  const authorHref = accountLookupHref(locale, handle);
  const authorName =
    (typeof author?.displayName === 'string' && author.displayName) ||
    (handle ? `@${handle}` : m.thread_author_unknown({}, options));
  const postHref = threadLocation(locale, thread, undefined, parentId);
  const excerpt = excerptValue;
  const language = languageValue;
  return (
    <section
      className="min-w-0 space-y-1"
      data-feed-parent-context="available"
      data-feed-parent-language={language ?? undefined}
    >
      <p className="flex min-w-0 flex-wrap items-center gap-x-2">
        <a href={postHref} className={feedCardLinkClassName}>
          {m.thread_branch_parent_destination({}, options)}
        </a>
        {authorHref ? (
          <a href={authorHref} className={feedCardLinkClassName}>
            <bdi>{authorName}</bdi>
          </a>
        ) : (
          <bdi>{authorName}</bdi>
        )}
        {parent.publishedByDelegate === true && <span>{m.publishing_byline({}, options)}</span>}
        <LanguageTag lang={language} locale={locale} />
      </p>
      {excerpt ? (
        spoiler ? (
          <SpoilerBlur
            defer
            key={JSON.stringify([locale, thread.id, parentId, revisionId, excerpt])}
            label={m.thread_reveal_spoiler({}, options)}
            hideLabel={m.subject_spoiler_hide({}, options)}
          >
            <p lang={language ?? undefined} className="whitespace-pre-line [overflow-wrap:anywhere]">
              <bdi>{excerpt}</bdi>
            </p>
          </SpoilerBlur>
        ) : (
          <p lang={language ?? undefined} className="whitespace-pre-line [overflow-wrap:anywhere]">
            <bdi>{excerpt}</bdi>
          </p>
        )
      ) : null}
      <a href={exactRevisionHref({ postId: parentId, revisionId }, locale)} className={feedCardLinkClassName}>
        {m.exact_revision_heading({}, options)}
      </a>
    </section>
  );
}

export function FeedCardAccount({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  if (!('displayName' in summary)) return null;
  const handle =
    summary.handle && summary.displayName && summary.displayName !== `@${summary.handle}` ? summary.handle : null;
  if (!handle && summary.accountKind !== 'organization' && !summary.automated && !summary.verifiedAgent) return null;
  const options = { locale: locale as Locale };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" data-feed-card-account>
      {handle ? <bdi>@{handle}</bdi> : null}
      {summary.accountKind === 'organization' ? <span>{m.home_card_organization({}, options)}</span> : null}
      {summary.automated ? <span>{m.home_card_automated({}, options)}</span> : null}
      {summary.verifiedAgent ? (
        <a
          href={subjectHref({ id: summary.verifiedAgent.id, label: summary.verifiedAgent.label }, locale).href}
          className={feedCardLinkClassName}
        >
          <bdi>{m.discovery_verified_as({ name: summary.verifiedAgent.label }, options)}</bdi>
        </a>
      ) : null}
    </div>
  );
}
