import { m } from '../paraglide/messages.js';
import type { TimelineBlock } from './reader-model';

export function reasonText(reason: TimelineBlock | undefined) {
  if (!reason) return m.atlas_worlddesk_listed();
  if (reason.kind === 'limit')
    return reason.through === undefined ? m.atlas_worlddesk_limit() : m.atlas_reader_through({ date: reason.through });
  const { item, owner } = reason;
  const label =
    owner === 'sheet'
      ? m.atlas_studio_sheet()
      : owner === 'marker'
        ? m.atlas_studio_marker()
        : m.atlas_worlddesk_event();
  const conditions =
    reason.kind === 'window'
      ? [
          item.branch && m.atlas_reader_branch() + ' · ' + item.branch,
          item.from !== undefined && m.atlas_studio_from() + ' ' + item.from,
          item.until !== undefined && m.atlas_studio_until() + ' ' + item.until,
        ]
      : [
          m.atlas_worlddesk_reveal(),
          item.spoiler && m.editor_behavior_spoiler(),
          item.chapter !== undefined && m.atlas_reader_chapter({ chapter: item.chapter }),
          item.choice && m.atlas_reader_choice(),
        ];
  return [label, ...conditions].filter(Boolean).join(' · ');
}
