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
  now,
  locale,
}: {
  author?: PageAuthor | undefined;
  peers: PageAuthors;
  licence: string;
  createdAt: string;
  now: string;
  locale: string;
}) {
  return (
    <div data-slot="community-native-author" className="min-w-0 [overflow-wrap:anywhere]">
      <Byline locale={locale} author={author} peers={peers} createdAt={createdAt} now={now} size="sm">
        <span data-slot="community-licence">
          {m.thread_history_licence({}, { locale: locale as never })} <bdi>{licence}</bdi>
        </span>
      </Byline>
    </div>
  );
}

/** The native public activity coverage is independent of presentation and recorded rating provenance. */
export function CommunityNativePresentation({
  card,
  summary,
  spoilerPreview,
  locale,
  retryHref,
  href,
}: {
  card: CommunityNativeCard;
  summary: string;
  spoilerPreview?: CommunityThread['spoilerPreview'];
  locale: string;
  now: string;
  retryHref?: string;
  href: string;
}) {
  const options = { locale: locale as never };
  const reveal = card.presentation?.spoiler ? spoilerPreview : undefined;
  const preview = reveal?.text ?? summary;
  const passage = preview ? (
    <p data-content-item-slot="preview" className="text-sm text-muted-foreground [overflow-wrap:anywhere]">
      {preview}
    </p>
  ) : null;
  const content = card.presentation ? (
    <div lang={card.presentation.language ?? undefined} className="min-w-0 space-y-2">
      {passage}
      <PostImageGallery images={card.media} href={href} locale={locale} />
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
          placeholder={passage}
        >
          {content}
        </SpoilerBlur>
      ) : (
        content
      )}
      {activity.state !== 'current' && (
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

/** Native media and activity owners receive only the same exact, already disclosed card observation. */
export function CommunityCardPresentation({
  card,
  locale,
  href,
}: {
  card: CommunityCard;
  locale: string;
  now: string;
  href: string;
}) {
  return <PostImageGallery images={card.media} href={href} locale={locale} />;
}
