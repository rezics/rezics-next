import type { PageRead } from '@rezics/composition';
import { m } from '../../../paraglide/messages.js';
import type { Item, OverviewValue } from '../../pages/overview-context';
import {
  episodeMembershipProperty,
  episodeType,
  matchesScreenMembership,
  screenMembershipPosition,
  seasonType,
  wholeScreenNumber,
} from '../screen-episode-membership.ts';

/** Append only the positions disclosed for this season and the exact membership on each card. */
export function appendSeasonEpisodePositions(
  read: Extract<PageRead, { kind: 'links' }>,
  value: Pick<
    OverviewValue,
    'readingView' | 'subjectType' | 'subject' | 'relationDirections' | 'releaseDigest' | 'locale'
  >,
  items: readonly Pick<Item, 'gated' | 'summary' | 'statement' | 'credit' | 'notes'>[],
) {
  if (
    value.readingView !== 'contents' ||
    value.subjectType !== seasonType ||
    !value.subject ||
    read.id !== value.subject ||
    read.property !== episodeMembershipProperty
  )
    return;

  const membership = value.relationDirections?.find(
    (entry) => entry.direction === 'inverse' && entry.property === episodeMembershipProperty,
  );
  if (
    membership?.state !== 'admitted' ||
    membership.release !== value.releaseDigest ||
    !membership.qualifiers.some((part) => part.id === 'schema:position' && part.datatype === 'string')
  )
    return;

  const options = { locale: value.locale as never };
  for (const item of items) {
    if (item.gated || item.summary?.type !== episodeType || !item.statement || !item.credit) continue;
    const { statement } = item.credit;
    if (!matchesScreenMembership(statement, item.statement, value.subject)) continue;
    const position = screenMembershipPosition(statement);
    if (position)
      item.notes.push(
        wholeScreenNumber.test(position)
          ? m.screen_episode_reader_numbered({ kind: m.screen_episode_reader_episode({}, options), position }, options)
          : position,
      );
  }
}
