import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import type { InboxContentPort } from './ports/content';
import type { InboxNotice, NativeTarget, ResolvedNotice } from './inbox-decode';

function discussionActivity({ kind, summary, target }: Pick<InboxNotice, 'kind' | 'summary' | 'target'>) {
  if (kind === 'answer_change')
    return summary === 'cleared the accepted answer' ? m.inbox_answer_cleared() : m.inbox_answer_accepted();
  if (kind === 'status_change')
    return target?.status ? m.inbox_status_changed({ status: target.status }) : m.inbox_status_cleared();
  if (kind === 'discussion_view') return m.inbox_view_match();
  if (kind === 'reply' && summary === 'replied in a discussion') return m.inbox_notice_reply_summary();
  if (kind === 'mention' && summary === 'mentioned you') return m.inbox_notice_mention_summary();
  if (kind === 'thread_watch' && summary === 'new activity in a watched discussion')
    return m.inbox_kind_thread_activity();
  if (kind === 'publication_activity' && summary === 'new discussion in a watched place')
    return m.inbox_kind_publication_activity();
}

/** Localize the installed system messages while retaining any separately supplied notice text. */
export function inboxNoticeSummary(notice: Pick<InboxNotice, 'kind' | 'summary' | 'target'>): string | undefined {
  const { kind, summary } = notice;
  const activity = discussionActivity(notice);
  if (activity) return activity;
  if (kind === 'geo_subscription') {
    if (summary === 'a place entered a subscribed area') return m.inbox_geo_place_entered();
    if (summary === 'a place left a subscribed area') return m.inbox_geo_place_left();
    if (summary === 'new public activity in a subscribed area') return m.inbox_geo_activity_published();
  }
  if (kind !== 'moderation_decision') return summary;

  switch (summary) {
    case 'your report was actioned':
      return m.inbox_notice_report_actioned();
    case 'your report was dismissed':
      return m.inbox_notice_report_dismissed();
    case 'a manuscript restriction was recorded':
      return m.inbox_notice_manuscript_restricted();
    case 'the manuscript decision was reversed':
    case 'your appeal restored the content':
      return m.decision_appeal_reversed();
    case 'the manuscript decision was upheld':
    case 'your appeal was upheld':
      return m.decision_appeal_upheld();
    case 'your content was taken down':
      return m.inbox_notice_content_removed();
    case 'a moderation outcome was recorded':
      return m.inbox_kind_moderation();
    default:
      return summary;
  }
}

/** A generic event describes what happened. An admitted discussion title identifies where. */
export function noticeDiscussionTitle(notice: Pick<InboxNotice, 'kind' | 'summary' | 'target'>) {
  if (notice.target?.state === 'available' && discussionActivity(notice))
    return notice.target.threadTitle?.trim() || undefined;
}

export function noticePlace(
  target: NativeTarget | undefined,
  realmReference: InboxContentPort['realmReference'],
  realmIds?: readonly string[],
) {
  if (!target || target.state !== 'available') return;
  const { place, boardTitle } = target;
  if (!place) return boardTitle ?? undefined;
  const label =
    place.kind === 'global'
      ? m.subject_discussion_global()
      : [place.title, realmReference(realmIds ? shortenIdentifier(place.id, realmIds) : place.id, place.address)]
          .filter(Boolean)
          .join(' · ');
  return [label, boardTitle].filter(Boolean).join(' · ');
}

/** Only compare current, visible sources. A title or slug never chooses a discussion. */
export function noticeSources(items: readonly ResolvedNotice[], realmReference: InboxContentPort['realmReference']) {
  const threads = items.filter(
    (item) => item.href && item.threadId && item.target?.state === 'available' && discussionActivity(item),
  );
  const located = threads.filter((item) => item.kind === 'reply' || item.target?.place);
  const realmIds = located.flatMap(({ target }) => (target?.place?.kind === 'realm' ? [target.place.id] : []));
  const sources = new Map<string, string>();
  for (const item of threads) {
    const id = item.threadId!;
    if (!item.target?.place && sources.has(id)) continue;
    const place = noticePlace(item.target, realmReference, realmIds);
    if (place) sources.set(id, place);
  }
  const peers = identityPeers(
    located,
    (item) => item.threadId!,
    (item) => [
      item.target?.threadTitle,
      sources.get(item.threadId!),
      item.actor?.displayName,
      new Date(item.createdAt).toISOString().slice(0, 10),
    ],
  );
  for (const [id, ids] of peers) {
    sources.set(id, [sources.get(id), shortenIdentifier(id, ids)].filter(Boolean).join(' · '));
  }
  return sources;
}
