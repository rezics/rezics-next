import { createHash } from 'node:crypto';
import type { KernelClock } from '../clock.ts';
import type { Pool } from 'pg';
import type { Release } from '@rezics/definitions';
import {
  isReadingReportPage,
  isReadingReportQuery,
  type ReadingObservation,
  type ReadingReportPage,
  type ReadingReportQuery,
} from '@rezics/operations/reading-report';
import { isReadingFeedback } from '@rezics/operations/reading-signals';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import { readCopyWorkDisclosure } from '../semantic/index.ts';
import { copyOwnedPurchaseStatementPlan } from './copy-operation-bounds.ts';
import { readSubjectSummaryObservation } from '../semantic/summaries.ts';
import { readBookScorePairs } from './reading-report-scores.ts';
import abandoned from './reading-report-abandoned.sql';
import { readRelease } from '../semantic/definitions.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readingObservation } from './reading-observation.ts';
import { within } from './access-port.ts';
import { hasCopyStatus, resolveLibraryProfilePin } from './profile.ts';
import { readBookDimensions, type BookDimensions } from './reading-report-catalogue.ts';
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
  // Pure activity and goal totals need no Subject reads, even for a versioned session.
  const match = query.match === 'owned';
  const verifyVersions = catalogue || titles || withFeedback || match;
  const cap = catalogue ? 2 : shelf || scores ? 16 : titles ? 32 : 64;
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
      match,
    },
  };
  const alive = () => {
    if (signal.aborted || Date.now() >= deadline) throw new ProblemError('deadline_exceeded');
  };
  return withRequestDeadline(deadline, async () => {
    const snapshot = readingObservation(deps, actor, route, deadline, signal, {
      scores,
      shelf,
      reported: cohort === 'read',
    });
    const source = await snapshot(async (client, epoch, revision, empty) => {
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
      if (result.rows.length && empty) throw new ProblemError('dependency_unavailable');
      // Bound edition detail even on otherwise cheap activity windows. Continuation
      // always starts after the last examined tuple, never after the fetched lookahead.
      const items: Source[] = [];
      let editions = 0;
      for (const item of result.rows.slice(0, cap)) {
        if (
          ((verifyVersions && item.version && item.version !== item.subject) ||
            (titles && readBookProfilePin(item.pin)?.acceptingType === 'bf:Instance')) &&
          ++editions > 4
        )
          break;
        items.push(item);
      }
      const purchases = new Map<string, boolean | null>();
      if (cohort === 'owned') {
        for (const item of items) {
          if (item.status !== 'owned' || lastOwned === item.subject || purchases.has(item.subject)) continue;
          const answer = await copyOwnedPurchaseStatementPlan({ route, account_id, subject_id: item.subject }).run(
            client,
          );
          if (typeof answer?.purchased !== 'boolean' || typeof answer.unanswered !== 'boolean')
            throw new ProblemError('dependency_unavailable');
          purchases.set(item.subject, answer.purchased ? true : answer.unanswered ? null : false);
        }
      }
      const signals = new Map<string, unknown>();
      if (withFeedback && items.length) {
        const ids = [...new Set(items.map((item) => item.version ?? item.subject))];
        const values = await feedback.run(client, { route, account_id, ids });
        for (const value of values) signals.set(value.id, value.feedback);
      }
      return { epoch, revision, items, signals, purchases, more: result.rows.length > items.length, lastOwned };
    });
    const rows: ReadingObservation[] = [];
    const inputs = { ...deps, actor, deadline };
    const books = source.items.filter((item) => readBookProfilePin(item.pin) !== null);
    const keys = [...new Set(books.map((item) => item.version ?? item.subject))];
    const candidates = [
      ...new Set(
        books.flatMap((item) => {
          if (verifyVersions && item.version && item.version !== item.subject) return [item.version];
          return catalogue && readBookProfilePin(item.pin)?.acceptingType === 'bf:Instance' ? [item.subject] : [];
        }),
      ),
    ];
    const disclosure = candidates.length
      ? await within(deadline, () => readCopyWorkDisclosure(inputs, { identities: candidates }))
      : null;
    const details = new Map<string, BookDimensions>();
    const dimensionsFor = async (id: string) => {
      const stored = details.get(id);
      if (stored) return stored;
      const membership = disclosure?.results.get(id);
      if (membership?.state === 'unavailable') throw new ProblemError('semantic_not_ready');
      const expected =
        membership?.state === 'available' && membership.works.length === 1 ? membership.works[0]?.id : undefined;
      const data = await within(deadline, () => readBookDimensions(inputs, id, expected));
      details.set(id, data);
      return data;
    };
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
      const versioned = selected !== item.subject;
      const direct = pin.acceptingType === 'bf:Instance';
      const membership = disclosure?.results.get(selected);
      if (versioned && membership?.state === 'unavailable') throw new ProblemError('semantic_not_ready');
      const plausible =
        versioned &&
        !direct &&
        membership?.state === 'available' &&
        membership.works.length === 1 &&
        membership.works[0]?.id === item.subject;
      const edition =
        plausible || (!versioned && direct && (catalogue || titles)) ? await dimensionsFor(selected) : null;
      const linked = !!(plausible && edition?.edition?.id === selected && edition.book?.id === item.subject);
      const exact = !versioned || linked;
      let dimensions: BookDimensions | null = null;
      if (catalogue) {
        const base = await dimensionsFor(item.subject);
        // A translated or unverified selection cannot inherit its work's text length.
        dimensions = versioned ? { ...base, pages: null, words: null, characters: null } : base;
        if (edition?.edition && (linked || (!versioned && direct))) {
          const work = linked ? base : edition.book ? await dimensionsFor(edition.book.id) : null;
          if (work?.book && work.book.id === edition.book?.id) {
            dimensions = {
              ...work,
              edition: edition.edition,
              editionYear: edition.publishedYear,
              pages: edition.pages,
              language: edition.language,
              translator: edition.translator,
              words: edition.words,
              characters: edition.characters,
            };
          }
        }
      }
      const summary = labels?.summaries.get(selected);
      const title =
        exact &&
        summary?.id === selected &&
        summary.type === (item.version && item.version !== item.subject ? 'bf:Instance' : pin.acceptingType) &&
        summary.label?.value.trim()
          ? [...summary.label.value.trim()].slice(0, 128).join('')
          : null;
      const editionCaption =
        title && edition?.edition
          ? { edition: edition.edition, language: edition.language, publishedYear: edition.publishedYear }
          : null;
      // An unrelated version cannot match a holding or join an edition's feedback.
      // Keep the finish under its stored Subject and exclude it from image review.
      const key = createHash('sha256')
        .update(JSON.stringify(exact ? [source.revision, selected] : [source.revision, item.subject, selected]))
        .digest('hex');
      rows.push({
        key,
        title,
        editionCaption,
        purchased: source.purchases.get(selected) ?? null,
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
        feedback: withFeedback ? projectFeedback(exact ? source.signals.get(selected) : undefined) : null,
      });
    }
    if (disclosure && !(await within(deadline, () => disclosure.current())))
      throw new ProblemError('semantic_not_ready');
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
