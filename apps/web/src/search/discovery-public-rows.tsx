import type { ReactNode } from 'react';
import { FileText, LayoutGrid } from 'lucide-react';
import { detailHref } from '../templates/address';
import { languageName } from '../subject/language';
import { ReviewContextDetails } from './review-context-details';
import { RecordedRating, ReviewedSubjectLink } from '../threads/review-attribution';
import { QUESTION as STANDARD_QUESTION_ID } from '../ratings/question-ids';
import { localizedLabel } from './results';
import { RealmEntryAvatar } from './realm-entry/presentation';
import { RealmListingStatus } from '../community/realm-discovery';
import { FeedCard, FeedCardVisual } from '@rezics/ui/feed-card';
import { ResourceMoreActions } from '../report/content-actions';
import { Cover } from '@rezics/ui/cover';
import { SpoilerBlur } from '@rezics/ui/spoiler-blur';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { coverSrc } from '../media/cover-src';
import type { SubjectHrefInput } from '../subject/subject-href';
import { discoveryReviewHref, discoveryRealmHref } from './discovery-public-links';
import type { PublicDiscoveryHit, PublicReviewSummary, PublicRealmSummary } from './discovery';
import { CollectionDiscoveryCard } from './public-collection-directory/card';

function options(locale: string) {
  return { locale: locale as Locale };
}

function reviewTitle(title: string | null, locale: string): string {
  return title || m.threads_untitled({}, options(locale));
}

function ReviewRow({
  id,
  summary,
  kind,
  locale,
  subjectHrefFor,
  targetTypes,
}: {
  id: string;
  summary: PublicReviewSummary;
  kind: string;
  locale: string;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  targetTypes?: Record<string, Record<string, string>> | undefined;
}) {
  const title = reviewTitle(summary.title, locale);
  const href = discoveryReviewHref(id, summary.title, locale);
  const searchContext = summary.searchContext;
  const target =
    searchContext?.state === 'available' && searchContext.target.state === 'available'
      ? searchContext.target.subject
      : null;
  // An enriched withheld state never falls back to the earlier title-only slot.
  const reviewedSubject = searchContext
    ? target && { id: target.id, title: target.label?.value ?? null }
    : summary.subject;
  const reviewedTitle = reviewedSubject?.title || m.subject_value_unlabelled({}, options(locale));
  const context = reviewedSubject ? (
    <ReviewedSubjectLink
      id={reviewedSubject.id}
      title={reviewedTitle}
      type={target?.type}
      language={target?.label?.language}
      typeLabel={target ? localizedLabel(targetTypes?.[target.type] ?? {}, locale) : undefined}
      hrefFor={subjectHrefFor}
      locale={locale}
    />
  ) : (
    <span>{kind === 'review' ? m.home_feed_kind_review({}, options(locale)) : kind}</span>
  );
  const authorName = summary.author?.displayName || (summary.author?.handle ? `@${summary.author.handle}` : undefined);
  const authorHandle = summary.author?.handle ? `@${summary.author.handle}` : undefined;
  const excerpt = !searchContext || searchContext.state === 'available' ? summary.excerpt : undefined;
  const citation =
    searchContext?.state === 'available' && searchContext.citation.state === 'available'
      ? searchContext.citation.recorded
      : undefined;

  return (
    <FeedCard
      as="div"
      data-discovery-review={id}
      title={title}
      href={href}
      menu={
        <ResourceMoreActions
          target={{ kind: 'thread', id }}
          canonicalHref={href}
          contentTitle={title}
          shareTitle={title}
        />
      }
      byline={
        authorName && (
          <span>
            <bdi>{authorName}</bdi>
            {authorHandle && authorHandle !== authorName ? <bdi> {authorHandle}</bdi> : null}
          </span>
        )
      }
      visual={
        target ? (
          <FeedCardVisual>
            <Cover
              subject={{
                id: target.id,
                title: reviewedTitle,
                types: target.types,
              }}
              cover={target.cover}
              src={coverSrc}
              size="fill"
              frameClassName="rounded-sm"
              decorative
            />
          </FeedCardVisual>
        ) : undefined
      }
      metadata={
        <>
          {context}
          {citation?.questionId === STANDARD_QUESTION_ID ? (
            <RecordedRating questionId={citation.questionId} units={citation.units} locale={locale} />
          ) : null}
        </>
      }
      actions={citation && searchContext ? <ReviewContextDetails context={searchContext} locale={locale} /> : null}
      preview={
        excerpt ? (
          searchContext?.state === 'available' && searchContext.spoiler ? (
            <SpoilerBlur
              key={JSON.stringify([
                id,
                summary.source?.openingRevisionId,
                summary.source?.sourceVersion,
                locale,
                excerpt,
              ])}
              label={m.subject_spoiler_show({}, options(locale))}
              hideLabel={m.subject_spoiler_hide({}, options(locale))}
            >
              <p lang={searchContext.language ?? undefined} className="line-clamp-2 wrap-anywhere">
                {excerpt}
              </p>
            </SpoilerBlur>
          ) : (
            <p
              lang={searchContext?.state === 'available' ? (searchContext.language ?? undefined) : undefined}
              className="line-clamp-2 wrap-anywhere"
            >
              {excerpt}
            </p>
          )
        ) : undefined
      }
    />
  );
}

function RealmRow({
  id,
  summary,
  kind,
  locale,
  actions,
}: {
  id: string;
  summary: PublicRealmSummary;
  actions?: ReactNode;
  kind: string;
  locale: string;
}) {
  const title = summary.presentation?.identity.name ?? summary.title;
  const href = discoveryRealmHref(id, summary.address, locale);
  const visual = summary.presentation ? (
    <RealmEntryAvatar key={JSON.stringify(summary.presentation)} presentation={summary.presentation} />
  ) : undefined;
  return (
    <FeedCard
      as="div"
      data-discovery-realm={id}
      data-discovery-personal-row={JSON.stringify(['community', 'realm', id])}
      title={title}
      visual={visual}
      linkPreview={{ title, subtitle: summary.address || kind, description: summary.summary, visual }}
      actions={summary.presentation?.visibility === 'protected' ? undefined : actions}
      href={href}
      menu={
        summary.presentation?.visibility !== 'protected' && (
          <ResourceMoreActions
            target={{ kind: 'realm', id }}
            canonicalHref={href}
            contentTitle={title}
            shareTitle={title}
          />
        )
      }
      byline={<span>{kind}</span>}
      metadata={
        <>
          {summary.address && summary.address !== title ? <bdi>{summary.address}</bdi> : null}
          {summary.presentation && (
            <RealmListingStatus
              visibility={summary.presentation.visibility}
              joinPolicy={summary.presentation.joinPolicy}
              locale={options(locale).locale}
            />
          )}
        </>
      }
      preview={summary.summary ? <p className="line-clamp-2 break-words">{summary.summary}</p> : undefined}
    />
  );
}

/** Current public summaries only; rendering does not read, hydrate, rank, or enrich a row. */
export function DiscoveryPublicRow({
  hit,
  kind,
  locale,
  subjectHrefFor,
  actions,
  memberKindLabel,
  targetTypes,
}: {
  actions?: ReactNode;
  memberKindLabel?: ((type: string) => string) | undefined;
  hit: PublicDiscoveryHit;
  kind: string;
  locale: string;
  subjectHrefFor?: ((subject: SubjectHrefInput) => string) | undefined;
  targetTypes?: Record<string, Record<string, string>> | undefined;
}) {
  const { id } = hit.key;
  const summary = hit.summary;
  switch (summary.kind) {
    case 'collection':
      return (
        <CollectionDiscoveryCard
          card={summary.value.card}
          locale={locale}
          search={{ kind, actions, subjectHrefFor, memberKindLabel }}
        />
      );
    case 'review':
      return (
        <ReviewRow
          id={id}
          summary={summary.value}
          kind={kind}
          locale={locale}
          subjectHrefFor={subjectHrefFor}
          targetTypes={targetTypes}
        />
      );
    case 'template': {
      const template = summary.value;
      const board = template.templateKind === 'board';
      const Icon = board ? LayoutGrid : FileText;
      const type = board ? m.board_preview_board({}, options(locale)) : m.tpl_gallery_document({}, options(locale));
      return (
        <FeedCard
          as="div"
          data-discovery-template={id}
          title={template.title}
          titleLang={template.language}
          href={detailHref(locale, id)}
          byline={
            <span className="inline-flex flex-wrap items-center gap-2">
              <Icon className="size-4" aria-hidden />
              <span>{kind === 'template' ? m.tpl_gallery_title({}, options(locale)) : kind}</span>
              <span>{type}</span>
              <span>{languageName(template.language, locale) ?? template.language}</span>
            </span>
          }
          preview={
            template.description ? (
              <p lang={template.language} className="line-clamp-2 wrap-anywhere">
                {template.description}
              </p>
            ) : undefined
          }
          metadata={
            template.tags.length ? (
              <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                {template.tags.map((tag, index) => (
                  <bdi key={index} className="wrap-anywhere">
                    #{tag}
                  </bdi>
                ))}
              </span>
            ) : undefined
          }
        />
      );
    }
    case 'realm':
      return <RealmRow id={id} summary={summary.value} kind={kind} locale={locale} actions={actions} />;
  }
}
