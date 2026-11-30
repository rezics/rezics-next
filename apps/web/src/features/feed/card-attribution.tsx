import { mediumUtcDate, mediumUtcDateTime, preciseNumber } from '@rezics/ui/utils';
import { Cover, type CoverSummary } from '@rezics/ui/cover';
import { LanguageTag, SpoilerGate } from '../pages/values';
import { accountHref, subjectHref } from '../../subject/subject-href';
import { coverSrc } from '../../media/cover-src';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import { threadLocation } from '../../threads/thread-href';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import type { FeedItem } from '../pages/home-feed-read';
import { feedCardLinkClassName, type FeedCardKind } from './card-presentation';

/** An explicit UTC zone keeps server and client rendering stable across midnight. */
export function feedCardTime(value: string | null | undefined, locale: string): { value: string; text: string } | null {
  if (!value) return null;
  const instant = Date.parse(value);
  if (!Number.isFinite(instant)) return null;
  return {
    value,
    text:
      mediumUtcDateTime(locale).format(instant) +
      ' UTC',
  };
}

function FeedCardTimes({
  occurredAt,
  createdAt,
  locale,
}: {
  occurredAt: string | null;
  createdAt?: string | null | undefined;
  locale: string;
}) {
  const options = { locale: locale as Locale };
  const facts = [
    { time: feedCardTime(occurredAt, locale), label: m.home_card_occurrence({}, options) },
    { time: feedCardTime(createdAt, locale), label: m.home_card_created({}, options) },
  ].flatMap(({ time, label }) => (time ? [{ ...time, label }] : []));
  if (!facts.length) return null;
  const date = mediumUtcDate(locale);
  return (
    <span title={facts.map(({ label, text }) => `${label} ${text}`).join(' · ')}>
      {facts.map(({ label, value, text }, index) => (
        <span key={label} data-feed-card-time={label} className={index ? 'sr-only' : undefined}>
          <span className="sr-only">{label} </span>
          <time dateTime={value}>
            <span className="sr-only">{text}</span>
            {index === 0 && <span aria-hidden>{date.format(new Date(value))}</span>}
          </time>
        </span>
      ))}
    </span>
  );
}

/** Same admission grammar as Home's primary account destination. */
function readableHandle(handle: string | null | undefined): handle is string {
  return Boolean(handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(handle));
}

function FeedCardAuthor({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  const author = 'author' in summary ? summary.author : undefined;
  const authorAvatar = (author && 'avatar' in author ? author.avatar : null) as CoverSummary | null;
  const options = { locale: locale as Locale };
  const name = author?.displayName || (author?.handle ? `@${author.handle}` : m.thread_author_unknown({}, options));
  const identity = (
    <span className="inline-flex min-w-0 max-w-full items-center gap-2 [overflow-wrap:anywhere]">
      {authorAvatar ? (
        <span className="block w-5 shrink-0 overflow-hidden rounded-full">
          <Cover
            subject={{ id: item.id, title: name, types: [] }}
            cover={{ ...authorAvatar, variants: [...authorAvatar.variants] }}
            ratio="1:1"
            size="fill"
            src={coverSrc}
            decorative
          />
        </span>
      ) : null}
      <span className="min-w-0">
        <bdi>{name}</bdi>
        {author?.displayName && author.handle ? (
          <>
            {' '}
            <bdi className="text-muted-foreground">@{author.handle}</bdi>
          </>
        ) : null}
      </span>
    </span>
  );
  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-x-2" data-feed-card-author>
      <span>{m.home_card_by({}, options)}</span>
      {readableHandle(author?.handle) ? (
        <a href={accountHref(locale, author.handle)} className={feedCardLinkClassName}>
          {identity}
        </a>
      ) : (
        identity
      )}
    </span>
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
  const number = preciseNumber(locale);
  return (
    <section className="min-w-0 space-y-1" data-feed-review-context>
      {subjectId ? (
        <p className="flex min-w-0 flex-wrap gap-x-2" data-feed-review-subject={subjectId}>
          <span>{m.thread_review_details_selected_subject({ title: subjectLabel }, options)}</span>
          <a
            href={subjectHref({ id: subjectId, label: subjectLabel }, locale).href}
            className={feedCardLinkClassName}
            lang={subjectLanguage}
          >
            <bdi>{subjectLabel}</bdi>
          </a>
        </p>
      ) : null}
      {question ? (
        <div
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
          <p>
            {m.post_history_question({}, options)}: <bdi>{question.label}</bdi>
          </p>
          {question.voteRevision === undefined ? (
            <p className="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground">
              <span>{m.post_history_citation_identity()}</span>
              <bdi>{question.id}</bdi>
              <span>{m.home_feed_review_cited_units({ units: number.format(question.units) }, options)}</span>
            </p>
          ) : (
            <p className="min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {m.thread_provenance_vote(
                {
                  units: number.format(question.units),
                  questionId: question.id,
                  revision: number.format(question.voteRevision),
                },
                options,
              )}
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
        </div>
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
  const readable = handle && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(handle) ? handle : undefined;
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
          {m.thread_reply_parent_view({}, options)}
        </a>
        {readable ? (
          <a href={accountHref(locale, readable)} className={feedCardLinkClassName}>
            <bdi>{authorName}</bdi>
          </a>
        ) : (
          <bdi>{authorName}</bdi>
        )}
        <LanguageTag lang={language} locale={locale} />
      </p>
      {excerpt ? (
        spoiler ? (
          <SpoilerGate label={m.thread_reveal_spoiler({}, options)} hideLabel={m.subject_spoiler_hide({}, options)}>
            <p lang={language ?? undefined} className="whitespace-pre-line [overflow-wrap:anywhere]">
              <bdi>{excerpt}</bdi>
            </p>
          </SpoilerGate>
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

function FeedCardAccount({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  if (!('displayName' in summary)) return null;
  const options = { locale: locale as Locale };
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1" data-feed-card-account>
      {summary.handle ? <bdi>@{summary.handle}</bdi> : null}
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

function safeCreditHref(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return;
  }
}

/** Credit stays outside the cover link. Its licence never becomes a licence for the work. */
export function FeedCardImageCredit({
  cover,
  locale,
}: {
  cover: Pick<CoverSummary, 'credit' | 'withheld'> | null | undefined;
  locale: string;
}) {
  const credit = cover?.withheld ? null : cover?.credit;
  if (!credit) return null;
  const options = { locale: locale as Locale };
  const via = safeCreditHref(credit.via?.url);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs" data-feed-card-image-credit>
      <span>{m.subject_cover_credit({}, options)}</span>
      <bdi>{credit.rightsHolder}</bdi>
      {credit.via?.name ? (
        <>
          <span>{m.home_card_credit_via({}, options)}</span>
          {via ? (
            <a href={via} className={feedCardLinkClassName}>
              <bdi>{credit.via.name}</bdi>
            </a>
          ) : (
            <bdi>{credit.via.name}</bdi>
          )}
        </>
      ) : null}
      {credit.license ? <bdi>{credit.license}</bdi> : null}
      {'obligations' in credit && Array.isArray(credit.obligations)
        ? credit.obligations.map((obligation, index) =>
            typeof obligation === 'string' ? <bdi key={index}>{obligation}</bdi> : null,
          )
        : null}
    </span>
  );
}

export function FeedCardAttribution({ item, kind, locale }: { item: FeedItem; kind: FeedCardKind; locale: string }) {
  const summary = item.summary;
  const content = kind === 'discussion' || kind === 'reply' || kind === 'review';
  return (
    <div className="contents" data-feed-card-attribution>
      {content ? <FeedCardAuthor item={item} locale={locale} /> : null}
      {kind === 'account' ? <FeedCardAccount item={item} locale={locale} /> : null}
      <FeedCardTimes
        occurredAt={item.occurredAt}
        createdAt={'createdAt' in summary ? summary.createdAt : undefined}
        locale={locale}
      />
    </div>
  );
}

export function FeedCardCredits({ item, locale }: { item: FeedItem; locale: string }) {
  const summary = item.summary;
  const cover =
    'cover' in summary
      ? summary.cover
      : 'avatar' in summary
        ? summary.avatar
        : 'card' in summary
          ? summary.card.cover
          : undefined;
  const authorCover =
    'author' in summary && summary.author && 'avatar' in summary.author ? summary.author.avatar : undefined;
  return (
    <>
      <FeedCardImageCredit cover={cover} locale={locale} />
      <FeedCardImageCredit cover={authorCover} locale={locale} />
    </>
  );
}
