import { requireEntryReviewer } from './entry-review-admission.ts';
import { createHash, randomUUID } from 'node:crypto';
import { chooseLabel } from '@rezics/definitions';
import { mintReadTime, releaseOperationalTime } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor, Actor } from '../request/access.ts';
import { seal, unseal } from '../tokens/seal.ts';
import { LibraryNotFoundError } from './collection-command-work.ts';
import { createEntryCommands, LibraryConflictError, type ReviewedEntrySource } from './entries.ts';
import { parseGoodreadsCsv, type GoodreadsCsvRow } from './list-import-goodreads-parser.ts';
import { readLibraryProfileSourceObservation } from './profile-source.ts';

export const GOODREADS_PAGE_SIZE = 8;
export const GOODREADS_CANDIDATE_LIMIT = 8;
const TOKEN_LIFETIME_MS = 60 * 60 * 1000;
const ROW_SCOPE = 'library.goodreads.row.v1';
const REVIEW_SCOPE = 'library.goodreads.review.v1';

export type GoodreadsCatalogueReader = (
  row: GoodreadsCsvRow,
  languages: readonly string[],
  deadline: number,
) => Promise<{ basis: 'isbn' | 'title'; complete: boolean; editions: { id: string; label: string }[] }>;

type ScopedToken = { accountId: string; authnEpoch: number; expires: number; source: string; ordinal: number };
type RowToken = ScopedToken & { editions: string[] };
type ReviewToken = ScopedToken & { targetId: string; state: string; guard: ReviewedEntrySource; key: string };
type Candidate = { id: string; label: string; states: { id: string; label: string }[]; existingState: string | null };

export function createGoodreadsImport(
  dependencies: Parameters<typeof createEntryCommands>[0] & {
    match: GoodreadsCatalogueReader;
    normalizeIsbn: (row: GoodreadsCsvRow) => string | null;
    now: () => number;
  },
) {
  const { pool, access, tokens, clock, match, normalizeIsbn, now } = dependencies;
  const entries = createEntryCommands(dependencies);

  function readToken<T extends ScopedToken>(actor: AccountActor, scope: string, token: string): T {
    // Only the respective constructor seals payloads in each server-owned scope.
    const value = unseal(tokens, scope, token) as T | undefined;
    if (!value || value.accountId !== actor.accountId) throw new ProblemError('not_found');
    if (value.authnEpoch !== actor.authnEpoch || value.expires <= now()) throw new ProblemError('conflict');
    return value;
  }

  async function observe(actor: AccountActor, id: string, deadline: number) {
    const at = await withBoundedReadConnection(pool, deadline, (client) => mintReadTime(client, clock));
    try {
      const observation = await readLibraryProfileSourceObservation({ pool, access, actor, at, deadline }, id);
      if (observation?.source.kind !== 'supported' || observation.source.subjectId !== id) return null;
      const { anchor, source } = observation;
      if (anchor.acceptingType !== 'bf:Instance' || !source.profile.entryStateSet?.states.length) return null;
      const current = await entries.readEntry(actor, id).catch((error: unknown) => {
        if (error instanceof LibraryNotFoundError) return null;
        throw error;
      });
      const guard: ReviewedEntrySource = {
        release: source.pin.releaseDigest,
        epoch: String(anchor.identityEpoch),
        acceptingType: anchor.acceptingType,
      };
      return { guard, current, states: source.profile.entryStateSet.states };
    } finally {
      releaseOperationalTime(at);
    }
  }

  async function preview(actor: Actor, csv: string, after: number, languages: readonly string[], deadline: number) {
    const account = requireEntryReviewer(actor);
    const rows = parseGoodreadsCsv(csv);
    if (after >= rows.length && after !== -1) throw new ProblemError('invalid_request');
    const page = rows.slice(after + 1, after + 1 + GOODREADS_PAGE_SIZE);
    const source = createHash('sha256').update(csv).digest('base64url');
    const expiry = now() + TOKEN_LIFETIME_MS;
    const seen = new Map<string, number>();
    const repeats = new Map<number, number>();
    for (const row of rows.slice(0, after + 1 + GOODREADS_PAGE_SIZE)) {
      const isbn = normalizeIsbn(row);
      const key = isbn
        ? `isbn:${isbn}`
        : `title:${JSON.stringify([normalizeTitle(row.title), normalizeTitle(row.author ?? '')])}`;
      const first = seen.get(key);
      if (first === undefined) seen.set(key, row.ordinal);
      else if (row.ordinal > after) repeats.set(row.ordinal, first);
    }

    const observations = new Map<string, Awaited<ReturnType<typeof observe>>>();
    const viewed = [];
    for (const row of page) {
      const candidates: Candidate[] = [];
      const duplicateOf = repeats.get(row.ordinal) ?? null;
      const result =
        duplicateOf === null
          ? await match(row, languages, deadline)
          : { basis: 'duplicate' as const, complete: true, editions: [] };
      for (const { id, label } of result.editions) {
        if (!observations.has(id)) observations.set(id, await observe(account, id, deadline));
        const observation = observations.get(id);
        if (observation) {
          candidates.push({
            id,
            label,
            states: observation.states.map(({ id, labels }) => ({
              id,
              label: chooseLabel(labels, languages)?.value ?? id,
            })),
            existingState: observation.current?.state ?? null,
          });
        }
      }
      const status =
        duplicateOf !== null
          ? 'duplicate'
          : !result.complete || candidates.length !== result.editions.length
            ? 'incomplete'
            : candidates.length === 0
              ? 'unmatched'
              : candidates.length === 1
                ? 'exact'
                : 'multiple';
      const rowToken =
        candidates.length > 0
          ? seal(tokens, ROW_SCOPE, {
              accountId: account.accountId,
              authnEpoch: account.authnEpoch,
              expires: expiry,
              source,
              ordinal: row.ordinal,
              editions: candidates.map(({ id }) => id),
            } satisfies RowToken)
          : null;
      viewed.push({ ...row, duplicateOf, basis: result.basis, match: status, candidates, rowToken } as const);
    }
    const last = page.at(-1)?.ordinal ?? after;
    return { after, next: last + 1 < rows.length ? last : null, total: rows.length, rows: viewed };
  }

  async function review(actor: Actor, rowToken: string, targetId: string, state: string, deadline: number) {
    const account = requireEntryReviewer(actor);
    const row = readToken<RowToken>(account, ROW_SCOPE, rowToken);
    if (!row.editions.includes(targetId)) throw new ProblemError('conflict');
    const observation = await observe(account, targetId, deadline);
    if (!observation || observation.current || !observation.states.some((item) => item.id === state))
      throw new ProblemError('conflict');
    const { accountId, authnEpoch, source, ordinal, expires } = row;
    const reviewToken = seal(tokens, REVIEW_SCOPE, {
      accountId,
      authnEpoch,
      source,
      ordinal,
      expires,
      targetId,
      state,
      guard: observation.guard,
      key: `goodreads:${randomUUID()}`,
    } satisfies ReviewToken);
    return { ordinal, targetId, state, reviewToken };
  }

  async function apply(
    actor: Actor,
    rows: { reviewToken: string }[],
    record: (outcome: Awaited<ReturnType<typeof entries.putEntry>>) => void,
    requireLive: () => void,
  ) {
    const account = requireEntryReviewer(actor);
    const selected = rows.map(({ reviewToken }) => readToken<ReviewToken>(account, REVIEW_SCOPE, reviewToken));
    const first = selected[0];
    if (
      !first ||
      selected.some(({ source }) => source !== first.source) ||
      new Set(selected.map(({ ordinal }) => ordinal)).size !== selected.length ||
      new Set(selected.map(({ targetId }) => targetId)).size !== selected.length
    )
      throw new ProblemError('invalid_request');

    const results = [];
    for (const { ordinal, targetId, state, guard, key } of selected) {
      requireLive();
      let outcome: 'applied' | 'stale';
      try {
        record(await entries.putEntry(account, targetId, { state }, key, guard));
        outcome = 'applied';
      } catch (error) {
        if (
          !(error instanceof LibraryConflictError) &&
          !(error instanceof LibraryNotFoundError) &&
          !(
            error instanceof ProblemError &&
            ['conflict', 'not_found', 'unsupported_library_profile'].includes(error.code)
          )
        )
          throw error;
        outcome = 'stale';
      }
      results.push({ ordinal, targetId, state, outcome });
    }
    return { rows: results };
  }

  return { preview, review, apply };
}

function normalizeTitle(value: string): string {
  return value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}
