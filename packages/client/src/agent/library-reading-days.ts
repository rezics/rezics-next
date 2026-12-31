import { FicIdSchema } from '@rezics/operations/fic';
import {
  isReadingDayPage,
  ReadingDayChangeSchema,
  ReadingDayPageSchema,
  ReadingDayQuerySchema,
} from '@rezics/operations/reading-day';
import { Type as t } from 'typebox';
import {
  changeReadingDay,
  createReadingDayWalk,
  isReadingDay,
  ReadingDayError,
  readingDayReader,
  todayInZone,
  type ReadingDayChange,
  type ReadingDayQuery,
} from '../reading-days.ts';
import { confirmed, invalid, unexpected } from './library-requests.ts';
import { AgentError, closed, id, result, tool, type AgentContext } from './runtime.ts';

const zone = ReadingDayChangeSchema.properties.zone;
const day = t.String({ pattern: '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' });
const cursor = t.Object(
  {
    ...ReadingDayQuerySchema.properties,
    zone,
    generation: ReadingDayPageSchema.properties.generation,
    canEdit: t.Boolean(),
  },
  closed,
);
const read = { access: 'private', operations: ['library_reading_day.list'] } as const;

function restart(): never {
  throw new AgentError('Start again without a cursor for the same reader and time zone. Discard the earlier dates.', {
    code: 'reading_days_changed',
    next: 'restart_selection',
  });
}

// The service reports the account's edit access. The current host may expose fewer commands.
function edits(context: AgentContext, canEdit: boolean) {
  const operation = 'library_reading_day.update';
  return canEdit && context.canUseAction(operation, 'progress_session:update') ? context.toolsFor(operation) : [];
}

function checkZone(zone: string) {
  if (!todayInZone(zone, new Date(0))) invalid('Choose the reader’s IANA time zone.');
}

// Keep one private, resumable SDK walk per dispatcher. A page cursor from a different visit cannot
// supply missing evidence or replace dates in the accumulator. Single-call hosts can page the sources directly.
function streakVisit(context: AgentContext) {
  let visit:
    | {
        walk: ReturnType<typeof createReadingDayWalk>;
        zone: string;
        day: string | undefined;
        cursor: string;
        expires: number;
      }
    | undefined;
  let busy = false;
  return tool(
    'library_reading_streak',
    'Count distinct reading days through today in the reader’s IANA zone. Optionally inspect one exact day. Keep a single MCP or SDK session and repeat with next as cursor until complete. To end a pending visit supply cancel and its cursor. A fresh start replaces the walk. For individual pages use library_reading_days.',
    t.Object({ zone, day: t.Optional(day), cursor: t.Optional(id), cancel: t.Optional(t.Literal(true)) }, closed),
    async ({ zone, day, cursor, cancel }) => {
      checkZone(zone);
      if (day !== undefined && !isReadingDay(day)) invalid('Choose a Gregorian calendar date.');
      if (busy)
        throw new AgentError('Wait for the current reading day request to finish.', {
          code: 'reading_days_busy',
          next: 'retry_same_request',
        });
      if (visit && visit.expires <= Date.now()) visit = undefined;
      if (cursor && (!visit || cursor !== visit.cursor || visit.zone !== zone || visit.day !== day)) restart();
      if (cancel) {
        if (!cursor || !visit) invalid('Supply the current streak cursor to cancel that visit.');
        const examined = visit.walk.examined;
        visit = undefined;
        return { state: 'cancelled', examined, next: null };
      }
      if (!cursor) visit = undefined;
      const walk = visit?.walk ?? createReadingDayWalk(zone);
      const reader = readingDayReader(context.kernel());
      const signal = AbortSignal.timeout(30_000);
      busy = true;
      try {
        // One check-in page and one journal page normally suffice. Larger visits advance at most twice.
        const summary = (await walk.step(reader, signal)) ?? (await walk.step(reader, signal));
        if (!summary) {
          const next = crypto.randomUUID();
          visit = { walk, zone, day, cursor: next, expires: Date.now() + 15 * 60_000 };
          return {
            state: 'pending',
            zone,
            examined: walk.examined,
            next,
            expiresAt: new Date(visit.expires).toISOString(),
          };
        }
        visit = undefined;
        const { daysByDate, ...totals } = summary;
        const selected = day ?? summary.today;
        return {
          state: 'complete',
          ...totals,
          examined: walk.examined,
          next: null,
          actions: edits(context, totals.canEdit),
          selected: { day: selected, evidence: daysByDate.get(selected) ?? null },
        };
      } catch (error) {
        if (error instanceof ReadingDayError && error.reason !== 'unavailable') {
          visit = undefined;
          if (error.reason === 'changed') restart();
          throw new AgentError('Check the current reader’s access to private reading days.', {
            code: 'access_required',
            next: 'check_access',
          });
        }
        // The SDK keeps its next unconsumed page. A first request without a handle can restart safely.
        throw new AgentError('Reading days are unavailable. Retry with the same request.', {
          code: 'reading_days_unavailable',
          next: 'retry_same_request',
          retryable: true,
        });
      } finally {
        busy = false;
      }
    },
    read,
  );
}

export function readingDayTools(context: AgentContext) {
  async function change(input: ReadingDayChange, key: string) {
    const outcome = await changeReadingDay(context.kernel(), input, key);
    switch (outcome.kind) {
      case 'applied':
        // There is no point read. Do not turn a replayed receipt into a claim about today's calendar.
        return { ...outcome, next: 'read_state', zone: input.zone };
      case 'uncertain':
        return {
          ...outcome,
          next: 'retry_same_request',
          message: 'Keep the original reader, key, dates, zone and revision.',
        };
      case 'changed':
        return {
          ...outcome,
          next: 'read_state',
          message: 'Review the current check-in and destination before any correction.',
        };
      default:
        return { ...outcome, next: 'stop' };
    }
  }

  return [
    tool(
      'library_reading_days',
      'Review one private page of check-ins then journal dates. Supply the reader’s IANA zone. Pass next as cursor even across empty pages. Dates can repeat across sources. Only check-ins carry an editable revision. For complete deduplicated counts use library_reading_streak.',
      t.Object({ zone, cursor: t.Optional(cursor) }, closed),
      async ({ zone, cursor }) => {
        checkZone(zone);
        if (cursor && (cursor.zone !== zone || (cursor.source === 'checkins' && !cursor.cursor))) restart();
        const query: ReadingDayQuery = {
          source: cursor?.source ?? 'checkins',
          ...(cursor?.cursor && { cursor: cursor.cursor }),
        };
        const response = await context.kernel().libraryReadingDays.get({ query });
        if (response.status === 409 || (response.status === 400 && cursor?.cursor)) restart();
        const page = result(response);
        if (!isReadingDayPage(page, query)) unexpected();
        const { source, generation, observedAt, canEdit, rows, examined } = page;
        if (cursor && (generation !== cursor.generation || canEdit !== cursor.canEdit)) restart();
        const today = todayInZone(zone, new Date(observedAt));
        if (!today) unexpected();
        const binding = { zone, generation, canEdit };
        const next =
          page.next !== null
            ? { ...binding, source, cursor: page.next }
            : source === 'checkins'
              ? { ...binding, source: 'journal' }
              : null;
        return { ...binding, source, observedAt, today, rows, examined, next, actions: edits(context, canEdit) };
      },
      read,
    ),
    streakVisit(context),
    tool(
      'library_reading_day_save',
      'Confirm adding or moving one private check-in. Set from and revision to null to add a day. For a move use the old date and its exact check-in revision. The destination must be a calendar date through today in the reader’s zone. Read days again after receipt. Journal dates stay separate.',
      t.Object({ ...confirmed, ...ReadingDayChangeSchema.properties, to: day }, closed),
      ({ key, confirmed: _, ...input }) => change(input, key),
      { access: 'draft', operations: ['library_reading_day.update'] },
      'replace',
    ),
    tool(
      'library_reading_day_remove',
      'Confirm removal of an exact check-in using its from date, revision and the reader’s time zone. Journal evidence may still count that day. Read days again after receipt.',
      t.Object({ ...confirmed, zone, from: day, revision: FicIdSchema }, closed),
      ({ key, confirmed: _, ...input }) => change({ ...input, to: null }, key),
      { access: 'discard', operations: ['library_reading_day.update'] },
    ),
  ];
}
