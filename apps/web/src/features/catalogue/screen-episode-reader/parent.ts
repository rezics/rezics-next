import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import { pageText, spoilerLevel } from '../../pages/reading-values';
import {
  episodeMembershipAdmission,
  episodeMembershipProperty,
  episodeType,
  screenMembershipPosition,
  screenSeriesId,
  seasonType,
} from '../screen-episode-membership.ts';

export type ParentWindow = { id: string; membershipId: string; cursor?: string };

/** A return address can select a disclosed occurrence. It cannot establish membership. */
export function screenParent(read: SubjectRead, release: Release, locale: string, requested?: ParentWindow) {
  const { subject, related } = read;
  if (subject.type !== episodeType && subject.type !== seasonType) return;
  const members = (subject.statements[episodeMembershipProperty] ?? []).filter(
    (statement) => statement.rank !== 'deprecated',
  );
  const count = subject.relationCounts[episodeMembershipProperty];
  const statement = requested
    ? members.find((entry) => entry.id === requested.membershipId)
    : members.length === 1 && (count === undefined || count === 1)
      ? members[0]
      : undefined;
  if (
    !statement ||
    statement.property.id !== episodeMembershipProperty ||
    statement.property.data_type !== 'wikibase-item' ||
    statement.value.type !== 'value' ||
    spoilerLevel(statement) > 0
  )
    return;
  const id = screenSeriesId(statement.value.content);
  if (!id || (requested && requested.id !== id) || !Object.hasOwn(related, id)) return;
  const target = related[id];
  if (!target || target.redirect) return;
  const type = target.type;
  if (type !== 'schema:TVSeries' && type !== seasonType) return;
  const admission = episodeMembershipAdmission(release, type, subject.type);
  if (!admission.seriesAdmitted) return;
  const label = pageText(target.labels, locale);
  if (!label.text.trim()) return;
  return {
    id,
    type,
    label,
    membershipId: statement.id,
    position: admission.positionAdmitted ? screenMembershipPosition(statement) : undefined,
  };
}

export type ScreenParent = NonNullable<ReturnType<typeof screenParent>>;
