import { Value } from 'typebox/value';
import {
  isStandingPreferences,
  openingCommandSchema,
  openingDefinitionSchema,
  openingIntentSchema,
  openingPageSchema,
  openingQuerySchema,
  type OpeningCommand,
  type OpeningDefinition,
  type OpeningIntent,
  type OpeningPage,
  type OpeningQuery,
} from './schemas.ts';

function validText(value: string) {
  return value.isWellFormed() && !value.includes('\0');
}

function unique(ids: string[]) {
  return new Set(ids).size === ids.length;
}

/** Validate references before a planner can turn an unknown identifier into a free input. */
export function isOpeningDefinition(value: unknown): value is OpeningDefinition {
  if (!Value.Check(openingDefinitionSchema, value)) return false;
  const { title, venue, description, region, timezone, activities, resources, windows } = value;
  if (![title, venue, description, region ?? ''].every(validText)) return false;
  try {
    if (!/^[A-Za-z]/u.test(timezone)) return false;
    new Intl.DateTimeFormat('en', { timeZone: timezone });
  } catch {
    return false;
  }
  const activityIds = new Set(activities.map((a) => a.id));
  const resourceIds = new Set(resources.map((r) => r.id));
  if (activityIds.size !== activities.length || resourceIds.size !== resources.length) return false;
  if (!unique(windows.map((w) => w.id)) || !resources.every((r) => validText(r.name))) return false;
  for (const activity of activities) {
    if (
      activity.min > activity.capacity ||
      ![activity.title, activity.room, activity.version].every(validText) ||
      !unique(activity.requirements.map((r) => r.resourceId)) ||
      !activity.requirements.every((r) => resourceIds.has(r.resourceId))
    )
      return false;
  }
  return windows.every((w) => w.start < w.end && w.activityIds.every((id) => activityIds.has(id)));
}

export function isOpeningIntent(
  value: unknown,
  offer?: { activities: readonly { id: string }[] },
): value is OpeningIntent {
  if (!Value.Check(openingIntentSchema, value)) return false;
  if (value.bid !== undefined && value.bid > value.ceiling) return false;
  if (value.from !== undefined && value.until !== undefined && value.from >= value.until) return false;
  return !offer || value.activityIds.every((id) => offer.activities.some((a) => a.id === id));
}

/** A new request needs room for both notice and a nonempty event. Once a
 * poll starts, its original notice time governs subsequent replies. */
export function hasOpeningTime(request: Pick<OpeningIntent, 'until' | 'noticeHours'>, now: number) {
  return request.until === undefined || request.until > now + request.noticeHours * 3_600_000;
}

/** A ceiling only limits eligibility. Raising the actual offer requires an explicit bid. */
export function openingPrice(
  activity: { price: number },
  intent: { ceiling: number; bid?: number | undefined },
): number | null {
  const amount = intent.bid ?? activity.price;
  return activity.price <= amount && amount <= intent.ceiling ? amount : null;
}

export function isOpeningQuery(value: unknown): value is OpeningQuery {
  if (!Value.Check(openingQuerySchema, value)) return false;
  const { id, view, subjectId, standingId, roundId, cursor } = value;
  if (roundId && (view !== 'history' || cursor)) return false;
  if (view === 'standing') return !id && !subjectId;
  if (standingId) return false;
  if (view === 'history') return !!id && !subjectId;
  if (id) return !view && !subjectId && !cursor;
  return !subjectId || !view || view === 'directory';
}

export function isOpeningCommand(value: unknown): value is OpeningCommand {
  if (!Value.Check(openingCommandSchema, value)) return false;
  switch (value.kind) {
    case 'saveStanding':
      return !!value.standingId === !!value.revision && isStandingPreferences(value.preferences);
    case 'create':
    case 'revise':
      return isOpeningDefinition(value.definition);
    case 'request':
      return isOpeningIntent(value.intent);
    default:
      return true;
  }
}

/** Bind a response to its request before an adapter can display or forward private state. */
export function isOpeningPage(value: unknown, query: OpeningQuery): value is OpeningPage {
  if (!Value.Check(openingPageSchema, value)) return false;
  const { items, detail, history, standingRequest, standingRequests, matches, notices } = value;
  if (query.view === 'notices')
    return !!notices && !items.length && !detail && !history && !standingRequest && !standingRequests && !matches;
  if (notices) return false;
  if (query.view === 'standing') {
    if (items.length || detail || history) return false;
    if (!query.standingId) return !!standingRequests && !standingRequest && !matches;
    return (
      !standingRequests &&
      standingRequest?.standingId === query.standingId &&
      !!matches &&
      (!!standingRequest.preferences || matches.length === 0)
    );
  }
  if (standingRequest || standingRequests || matches || detail?.id !== query.id) return false;
  if (detail) {
    if (items.length || (detail.organizer && !detail.owned) || !!detail.mine !== (detail.requested || detail.booked))
      return false;
    if (query.view === 'history') {
      if (!history || (!detail.owned && history.some((row) => row.plan))) return false;
      return !query.roundId || (history.length === 1 && history[0]?.roundId === query.roundId && !value.nextCursor);
    }
    return !history && !value.nextCursor;
  }
  if (history) return false;
  return items.every((item) => {
    if (query.view === 'hosting') return item.owned;
    // Mine also contains past participation so a resolved booking remains reachable.
    if (query.view === 'mine') return true;
    if (query.view === 'inbox') return item.requested || item.booked;
    return (
      item.visibility === 'listed' &&
      item.phase !== 'retired' &&
      (!query.subjectId || item.activities.some((a) => a.subjectId === query.subjectId))
    );
  });
}
