import { m } from '../paraglide/messages.js';
import type { InboxNotice } from './inbox-decode';

function discussionActivity({ kind, summary }: Pick<InboxNotice, 'kind' | 'summary'>) {
  if (kind === 'reply' && summary === 'replied in a discussion') return m.inbox_notice_reply_summary();
  if (kind === 'mention' && summary === 'mentioned you') return m.inbox_notice_mention_summary();
  if (kind === 'thread_watch' && summary === 'new activity in a watched discussion')
    return m.inbox_kind_thread_activity();
  if (kind === 'publication_activity' && summary === 'new discussion in a watched place')
    return m.inbox_kind_publication_activity();
}

/** Localize the installed system messages while retaining any separately supplied notice text. */
export function inboxNoticeSummary(notice: Pick<InboxNotice, 'kind' | 'summary'>): string | undefined {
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
