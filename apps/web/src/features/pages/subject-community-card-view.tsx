import { TextContentPreview } from '../feed/content-preview';
import { ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { RevisionProvenance } from '../../threads/revision-provenance-view';
import { conversationActivity } from '../../threads/activity';
import { PostImageGallery } from '../../threads/post-image-gallery';
import { exactRevisionHref } from '../../threads/exact-revision-href';
import type { PageAuthor, PageAuthors } from '../../identity/read-contract';
import type { CommunityThread } from './subject-community';
import type { CommunityCard, CommunityNativeCard } from './subject-community-card';
import { Byline } from '../../threads/byline';
import { SpoilerBlur } from './values';

export function CommunityByline({
  author,
  peers,
  licence,
  createdAt,
  showTime = true,
  now,
  locale,
}: {
  author?: PageAuthor | undefined;
  peers: PageAuthors;
  licence: string;
  createdAt: string;
  showTime?: boolean;
  now: string;
  locale: string;
}) {
  return (
    <div data-slot="community-native-author" className="min-w-0 [overflow-wrap:anywhere]">
      <Byline
        locale={locale}
        author={author}
        peers={peers}
        createdAt={createdAt}
        showTime={showTime}
        now={now}
        size="sm"
      >
        <span data-slot="community-licence">
          {m.thread_history_licence({}, { locale: locale as never })} <bdi>{licence}</bdi>
        </span>
      </Byline>
    </div>
  );
}

export function CommunityPostPreview({
  thread,
  locale,
  href,
  now,
  retryHref,
  hasDiscussionActivity,
}: {
  thread: CommunityThread;
  hasDiscussionActivity?: boolean;
  locale: string;
  href: string;
  now: string;
  retryHref?: string;
}) {
  if (thread.nativeCard)
    return (
      <CommunityNativePresentation
        key={thread.postRevisionId}
        card={thread.nativeCard}
        hasDiscussionActivity={!!hasDiscussionActivity}
        summary={thread.summary}
        spoilerPreview={thread.spoilerPreview}
        continuation={thread.continuation}
        locale={locale}
        now={now}
        href={href}
        {...(retryHref && { retryHref })}
      />
    );
  return (
    <div className="min-w-0 space-y-2">
      {(thread.summary || thread.continuation) && (
        <TextContentPreview
          key={thread.postRevisionId}
          text={thread.summary}
          locale={locale}
          revision={thread.continuation}
        />
      )}
      {thread.card && <PostImageGallery key={thread.card.postRevisionId} images={thread.card.media} locale={locale} />}
    </div>
  );
}

/** The native public activity coverage is independent of presentation and recorded rating provenance. */
export function CommunityNativePresentation({
  card,
  summary,
  spoilerPreview,
  continuation,
  locale,
  retryHref,
  href,
  hasDiscussionActivity,
}: {
  card: CommunityNativeCard;
  hasDiscussionActivity?: boolean;
  summary: string;
  spoilerPreview?: CommunityThread['spoilerPreview'];
  continuation?: CommunityThread['continuation'];
  locale: string;
  now: string;
  retryHref?: string;
  href: string;
}) {
  const options = { locale: locale as never };
  const reveal = card.presentation?.spoiler ? spoilerPreview : undefined;
  const preview = reveal?.text ?? summary;
  const revision = reveal ? (reveal.truncated ? reveal : undefined) : continuation;
  const content = card.presentation ? (
    <div lang={card.presentation.language ?? undefined} className="min-w-0 space-y-2">
      {(preview || revision) && (
        <div data-content-item-slot="preview">
          <TextContentPreview
            text={preview}
            locale={locale}
            language={card.presentation.language ?? undefined}
            revision={revision}
          />
        </div>
      )}
      <PostImageGallery images={card.media} locale={locale} />
      {card.presentation.spoiler && (
        <a
          className="inline-flex min-h-9 items-center text-sm font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11"
          href={reveal ? exactRevisionHref(reveal, locale) : href}
        >
          {m.gapspoiler_open({}, options)}
        </a>
      )}
    </div>
  ) : null;
  const activity = conversationActivity(card.comments ?? undefined);
  return (
    <div className="min-w-0 space-y-2">
      {card.presentation?.spoiler ? (
        <SpoilerBlur
          key={JSON.stringify([locale, href, reveal?.postId, reveal?.revisionId, preview])}
          label={m.subject_spoiler_show({}, options)}
          hideLabel={m.subject_spoiler_hide({}, options)}
          defer
          placeholder={preview ? <p className="line-clamp-5 whitespace-pre-line wrap-anywhere">{preview}</p> : null}
        >
          {content}
        </SpoilerBlur>
      ) : (
        content
      )}
      {!hasDiscussionActivity && activity.state !== 'current' && (
        <div
          data-slot="conversation-activity"
          role="status"
          className="flex flex-wrap gap-x-3 text-sm text-muted-foreground"
        >
          <span>{m.board_thread_activity_unavailable({}, options)}</span>
          {retryHref ? (
            <a href={retryHref} className="text-primary underline underline-offset-4">
              {m.subject_section_retry({}, options)}
            </a>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function CommunityRecordedCitation({
  citation,
  locale,
  licence,
}: {
  licence: string;
  citation: CommunityCard['citation'];
  locale: string;
}) {
  const options = { locale: locale as never };
  if (citation.state !== 'available')
    return (
      <p role={citation.state === 'withheld' ? 'status' : undefined} className="text-sm text-muted-foreground">
        {citation.state === 'absent'
          ? m.thread_provenance_unscored({}, options)
          : m.subject_community_citation_unavailable({}, options)}
      </p>
    );
  const { question, recorded, originalTarget } = citation;
  const number = (value: number) => new Intl.NumberFormat(locale).format(value);
  return (
    <aside
      className="min-w-0 space-y-2 text-sm [overflow-wrap:anywhere]"
      aria-label={m.thread_provenance_rating({}, options)}
    >
      <p>{question.label}</p>
      <p>
        {m.subject_community_recorded_scale(
          {
            min: number(question.scale.min),
            max: number(question.scale.max),
            step: number(question.scale.displayStep),
          },
          options,
        )}
      </p>
      {question.lifecycle.state === 'retired' ? <p>{m.subject_community_retired_question({}, options)}</p> : null}
      <RevisionProvenance
        revision={{ licence, subjectIds: [originalTarget.id], voteCitation: recorded }}
        subjects={
          originalTarget.label
            ? [
                {
                  id: originalTarget.id,
                  types: [],
                  label: originalTarget.label,
                  labels: { [locale]: originalTarget.label },
                  cover: null,
                },
              ]
            : []
        }
        review
        showLicence={false}
      />
      <p>{m.rating_question_revision({ revision: number(question.revision) }, options)}</p>
      {originalTarget.mergedInto && (
        <div data-slot="community-original-target" className="flex flex-wrap items-baseline gap-x-2">
          <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
            <span>{m.subject_community_original_target({}, options)}</span>
            <ResourceIdentifier
              label={m.subject_community_original_target({}, options)}
              value={originalTarget.id}
              locale={locale}
              peers={[originalTarget.mergedInto]}
            />
          </span>
          <span className="inline-flex max-w-full flex-wrap items-baseline gap-x-2">
            <span aria-hidden="true">→</span>
            <span>{m.subject_community_merged_target({}, options)}</span>
            <ResourceIdentifier
              label={m.subject_community_merged_target({}, options)}
              value={originalTarget.mergedInto}
              locale={locale}
              peers={[originalTarget.id]}
            />
          </span>
        </div>
      )}
    </aside>
  );
}
