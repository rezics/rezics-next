import { createHash } from 'node:crypto';
import type { KernelClock } from '../clock.ts';
import type { Pool, PoolClient } from 'pg';
import type { Release } from '@rezics/definitions';
import {
  isReadingReportPage,
  isReadingReportQuery,
  type ReadingObservation,
  type ReadingReportPage,
  type ReadingReportQuery,
} from '@rezics/operations/reading-report';
import { isReadingFeedback } from '@rezics/operations/reading-signals';
import { readPartition } from '../partition/partition.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { accessCheck } from '../request/access-check.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { readBookScorePairs } from './reading-report-scores.ts';
import abandoned from './reading-report-abandoned.sql';
import { readRelease } from '../semantic/definitions.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { admitGroup, readAccountCommandState, within } from './access-port.ts';
import generation from './reading-report-generation.sql';
import { hasCopyStatus, resolveLibraryProfilePin } from './profile.ts';
import { withReadingDashboardReadConnection } from './reading-dashboard-read-connection.ts';
import { readBookDimensions } from './reading-report-catalogue.ts';
import { reportedYearRevision } from './reported-year-summary.ts';
import { readBookProfilePin } from './viewer-book-completion.ts';
import read from './reading-report-read.sql';
import planned from './reading-report-planned.sql';
import owned from './reading-report-owned.sql';
import feedback from './reading-report-feedback.sql';

type Dependencies = { pool: Pool; clock: KernelClock; access: Access; tokens: KeyRing; routeKey: Uint8Array };
const first = '00000000-0000-0000-0000-000000000000';
type Source = {
  subject: string;
  pin: unknown;
  id?: string;
  version?: string | null;
  stamp?: string;
  state?: string;
  kind?: string;
  status?: string;
} & Partial<Omit<ReadingObservation, 'dimensions' | 'feedback'>>;

function projectFeedback(value: unknown): ReadingObservation['feedback'] {
  if (value !== undefined && !isReadingFeedback(value)) throw new ProblemError('dependency_unavailable');
  return {
    mood: value?.moods ?? [],
    pace: value?.pace ? [value.pace] : [],
    difficulty: value?.difficulty ? [value.difficulty] : [],
    focus: value?.focus ?? [],
    reason: value?.dnfReason ? [value.dnfReason] : [],
    warning: value?.warnings ? (value.warnings.length ? value.warnings.map((item) => item.warning) : ['none']) : [],
  };
}

/** Every step re-enters through the current owner. Cursor keys never authorize a read. */
export async function readReadingReportPage(
  deps: Dependencies,
  actor: Actor,
  query: ReadingReportQuery,
  deadline: number,
  signal: AbortSignal,
): Promise<ReadingReportPage> {
  if (!isReadingReportQuery(query)) throw new ProblemError('invalid_request');
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const account_id = actor.accountId;
  const route = routeOf(account_id);
  if (route === null) throw new ProblemError('forbidden');
  const { year, cohort, detail } = query;
  const shelf = cohort === 'planned' ? 'library_entry:list' : cohort === 'owned' ? 'copy:list' : null;
  const catalogue = detail === 'catalogue' || detail === 'both';
  const withFeedback = detail === 'feedback' || detail === 'both';
  const scores = query.scores === 'compare';
  const titles = query.titles === 'show';
  const classify = query.repeat === 'classify';
  const cap = catalogue ? 4 : shelf || scores ? 16 : titles ? 32 : 64;
  const binding = {
    operation: 'library_reading_insights.report',
    parameters: {
      account_id,
      client: actor.clientId,
      caller: actor.requestedBy,
      epoch: actor.authnEpoch,
      scopes: JSON.stringify([...new Set(actor.scopes)].sort()),
      year,
      cohort,
      detail,
      titles,
      scores,
      classify,
    },
  };
  const alive = () => {
    if (signal.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
  };
  return withRequestDeadline(deadline, async () => {
    const snapshot = async <T>(work: (client: PoolClient, epoch: number, revision: string) => Promise<T>) => {
      alive();
      if (!actor.scopes.includes('progress_session:list') || (shelf && !actor.scopes.includes(shelf)))
        throw new ProblemError('forbidden');
      const gate = { pool: deps.pool, clock: deps.clock, access: () => deps.access, actor, deadline };
      await admitGroup({ ...gate, group: 'reading_progress', clientAction: 'progress_session:list' });
      if (scores) {
        if (!actor.scopes.includes('rating:vote')) throw new ProblemError('forbidden');
        await admitGroup({ ...gate, group: 'personal_library', clientAction: 'rating:vote' });
      }
      if (shelf) await admitGroup({ ...gate, group: 'personal_library', clientAction: shelf });
      const check = shelf
        ? await accessCheck(deps.access, actor, shelf, { route, id: account_id }, { pool: deps.pool, deadline })
        : null;
      return withReadingDashboardReadConnection(deps.pool, { deadline, signal }, async (client) => {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
        await client.query('SELECT account_id FROM access.account WHERE route=$1 AND account_id=$2 FOR SHARE', [
          route,
          account_id,
        ]);
        const owner = await readAccountCommandState(client, route, account_id);
        if (
          !owner ||
          owner.kind !== 'actor' ||
          owner.state !== 'active' ||
          owner.fenced ||
          !Number.isSafeInteger(actor.authnEpoch) ||
          actor.authnEpoch < 1 ||
          owner.minimumAuthnEpoch > BigInt(actor.authnEpoch) ||
          (check && !(await check(client)))
        )
          throw new ProblemError('forbidden');
        const partition = await readPartition(client, partitionOf(route));
        if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
          throw new ProblemError('partition_unavailable');
        if (cohort === 'read') await reportedYearRevision(client, route, account_id);
        const head = await generation.run(client, { route, account_id });
        const revision = head
          ? createHash('sha256')
              .update(JSON.stringify([account_id, partition.epoch, head.generation]))
              .digest('hex')
          : 'empty';
        const result = await work(client, partition.epoch, revision);
        await client.query('COMMIT');
        alive();
        return result;
      });
    };
    const source = await snapshot(async (client, epoch, revision) => {
      let stamp = 'infinity',
        id = first,
        subject = first,
        lastOwned = '';
      if (query.cursor) {
        const cursor = decodeCursor(deps.tokens, binding, query.cursor, deps.clock().getTime());
        if (!cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
        if (cursor.epoch !== epoch || cursor.after[0] !== revision) throw new ProblemError('stale_cursor');
        const [, time, key, position, counted] = cursor.after;
        if (
          typeof time !== 'string' ||
          typeof key !== 'string' ||
          typeof position !== 'string' ||
          typeof counted !== 'string'
        )
          throw new ProblemError('invalid_cursor');
        stamp = time;
        id = key;
        subject = position;
        lastOwned = counted;
      }
      const input = { route, account_id, cap: cap + 1 };
      // Preserve pg text projections and the exact calendar tuple for the next seek.
      const result =
        cohort === 'read'
          ? await client.query<Source>(read.sql, nativeQueryValues(read, { ...input, year, id, stamp, classify }))
          : cohort === 'abandoned'
            ? await client.query<Source>(abandoned.sql, nativeQueryValues(abandoned, { ...input, id }))
            : cohort === 'planned'
              ? await client.query<Source>(planned.sql, nativeQueryValues(planned, { ...input, subject }))
              : await client.query<Source>(owned.sql, nativeQueryValues(owned, { ...input, subject, id }));
      if (result.rows.length && revision === 'empty') throw new ProblemError('dependency_unavailable');
      const items = result.rows.slice(0, cap);
      const signals = new Map<string, unknown>();
      if (withFeedback && items.length) {
        const ids = [...new Set(items.map((item) => item.version ?? item.subject))];
        const values = await feedback.run(client, { route, account_id, ids });
        for (const value of values) signals.set(value.id, value.feedback);
      }
      return { epoch, revision, items, signals, more: result.rows.length > cap, lastOwned };
    });
    const rows: ReadingObservation[] = [];
    const inputs = { ...deps, actor, deadline };
    const books = source.items.filter((item) => readBookProfilePin(item.pin) !== null);
    const keys = [...new Set(books.map((item) => item.version ?? item.subject))];
    const labels =
      titles && keys.length
        ? await within(deadline, () =>
            readSubjectSummaryObservation(inputs, keys, { displayFallback: true, exactSubjectCurrentness: true }),
          )
        : null;
    const workIds = [
      ...new Set(
        books.flatMap((item) => (readBookProfilePin(item.pin)?.acceptingType === 'schema:Book' ? [item.subject] : [])),
      ),
    ];
    const pairs = scores && workIds.length ? await within(deadline, () => readBookScorePairs(inputs, workIds)) : null;

    const releases = new Map<string, Release | null>();
    let unsupported = 0;
    for (const item of source.items) {
      alive();
      if (item.pin === null) {
        unsupported++;
        continue;
      }
      const pin = readBookProfilePin(item.pin);
      if (!pin) continue;
      if (shelf) {
        const digest = pin.releaseDigest;
        if (!releases.has(digest))
          releases.set(digest, await within(deadline, () => readRelease(deps.pool, digest, { composed: false })));
        const release = releases.get(digest);
        const profile = release && resolveLibraryProfilePin({ release, digest }, pin);
        if (!profile) {
          unsupported++;
          continue;
        }
        if (cohort === 'planned') {
          const state = profile.entryStateSet?.states.find((s) => s.id === item.state);
          if (!state) {
            unsupported++;
            continue;
          }
          if (state.role !== 'planned') continue;
        } else {
          if (!item.kind || !item.status || !hasCopyStatus(profile, item.kind, item.status)) {
            unsupported++;
            continue;
          }
          if (item.status !== 'owned' || source.lastOwned === item.subject) continue;
          source.lastOwned = item.subject;
        }
      }
      const selected = item.version ?? item.subject;
      const dimensionsFor = (id: string) =>
        within(deadline, () => readBookDimensions({ ...deps, actor, deadline }, id));
      let dimensions = null;
      if (catalogue) {
        dimensions = await dimensionsFor(item.subject);
        if (selected !== item.subject) {
          const edition = await dimensionsFor(selected);
          // A retained version is a reader selection, without proof of an edition relationship.
          dimensions = {
            ...dimensions,
            pages: edition.edition ? edition.pages : null,
            language: edition.edition ? edition.language : [],
            edition: edition.edition,
            translator: edition.edition ? edition.translator : [],
          };
        }
      }
      const summary = labels?.summaries.get(selected);
      const title =
        summary?.id === selected &&
        summary.type === (item.version && item.version !== item.subject ? 'bf:Instance' : pin.acceptingType) &&
        summary.label?.value.trim()
          ? [...summary.label.value.trim()].slice(0, 128).join('')
          : null;
      // This exact selected Subject equality key is scoped to a single owner's source generation.
      const key = createHash('sha256')
        .update(JSON.stringify([source.revision, selected]))
        .digest('hex');
      rows.push({
        key,
        title,
        repetition: item.repetition ?? null,
        comparison: pin.acceptingType === 'schema:Book' ? (pairs?.get(item.subject) ?? null) : null,
        month: item.month ?? null,
        day: item.day ?? null,
        pages: item.pages ?? null,
        totalPages: item.totalPages ?? null,
        seconds: item.seconds ?? null,
        percent: item.percent ?? null,
        score: item.score ?? null,
        dimensions,
        feedback: withFeedback ? projectFeedback(source.signals.get(selected)) : null,
      });
    }
    if (labels && !(await within(deadline, () => labels.current()))) throw new ProblemError('semantic_not_ready');
    return snapshot(async (_client, epoch, revision) => {
      if (epoch !== source.epoch || revision !== source.revision) throw new ProblemError('conflict');
      const last = source.items.at(-1);
      const next =
        source.more && last
          ? encodeCursor(
              deps.tokens,
              binding,
              { epoch, after: [revision, last.stamp ?? '', last.id ?? first, last.subject, source.lastOwned] },
              deps.clock().getTime(),
            )
          : null;
      const page = { year, detail, cohort, revision, rows, examined: source.items.length, unsupported, next };
      if (!isReadingReportPage(page, query) || Buffer.byteLength(JSON.stringify(page)) > 131072)
        throw new ProblemError('dependency_unavailable');
      return page;
    });
  });
}
