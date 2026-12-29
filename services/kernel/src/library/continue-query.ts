import { isDeepStrictEqual } from 'node:util';
import { resolveSubject } from './subject-anchor.ts';
import type { AccountActor } from '../request/access.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { encodeListCursor } from '../tokens/list-cursor.ts';
import { ProblemError } from '../http/problem-error.ts';
import { systemClock } from '../clock.ts';
import { continuePreparingClass, continuePosition, pendingAddresses } from './continue-position.ts';
import { zeroScopeWork } from '../search/contract/index.ts';
import type { PoolClient } from 'pg';
import { builtinCollectionId } from './builtin-identity.ts';
import { openOwnerQuery, continueOwnerQueryWork, type OwnerQueryDependencies } from './builtin-runtime-query.ts';
import { readContinueCandidatePrefix, activityOrder, type OwnerActivitySeek } from './owner-index-continue.ts';
import { evaluateContinueGroup, readContinueOriginalFacts } from './continue-source.ts';
import type { ContinuePage, ContinueSubject } from './continue-reads.ts';
import { readSubjectSummaries, type SubjectSummary } from '../semantic/summaries.ts';
import type { RealmSubjectPopulation } from '../content/feed-subject-scope.ts';

type Snapshot = <T>(read: (client: Pick<PoolClient, 'query'>) => Promise<T>) => Promise<T>;
const unavailable = () => new ProblemError('dependency_unavailable');
/** Seek potential canonical order keys. Only the complete current group can prove a row. */
export async function readContinueOwnerPage(
  deps: OwnerQueryDependencies & { tokens: KeyRing },
  input: {
    actor: AccountActor;
    limit: number;
    cursor?: string;
    view?: 'BASIC' | 'FULL';
    languages?: readonly string[];
    realmPopulation?: Pick<RealmSubjectPopulation, 'observation' | 'contains' | 'finish'>;
    kind?: string;
    deadline: number;
    snapshot: Snapshot;
    readVersion: () => Promise<string>;
  },
): Promise<ContinuePage> {
  const clock = deps.clock ?? systemClock;
  const binding = {
    route: 'GET /v1/libraryContinue',
    viewer: input.actor.accountId,
    query: {
      limit: input.limit,
      source: 'owner-active-state-session',
      ...(input.realmPopulation
        ? {
            realmId: input.realmPopulation.observation.realmId,
            realmObservation: JSON.stringify(input.realmPopulation.observation),
          }
        : {}),
      ...(input.kind === undefined ? {} : { kind: input.kind }),
    },
  };
  const cursor =
    input.cursor === undefined ? null : await continuePosition(deps.tokens, binding, input.cursor, clock(), input.limit);
  const work = continueOwnerQueryWork(input.limit, input.deadline, cursor?.held.length ?? 0);
  const collectionId = builtinCollectionId(input.actor.accountId, {
    kind: 'everything',
  });
  const query = await openOwnerQuery(deps, {
    actor: input.actor,
    collectionId,
    deadline: input.deadline,
    work,
    logical: true,
  });
  try {
    const observation = query.source.observation;
    const version = await input.readVersion();
    let floor: OwnerActivitySeek | null = null;
    if (cursor?.ok) {
      if (
        cursor.epoch !== observation.stamp.epoch ||
        cursor.after[0] !== observation.basis.digest ||
        cursor.after[1] !== version
      )
        throw new ProblemError('stale_cursor');
      floor = {
        lastActivityAt: String(cursor.after[2]),
        subjectId: String(cursor.after[3]),
      };
    }
    const groups = new Map<string, ContinueSubject | null>();
    const selectionSummaries = new Map<string, SubjectSummary | null>();
    const { generation } = query.native.canonicalFrontier(query.source);
    let after: OwnerActivitySeek | null = floor;
    let exhausted = false;
    async function selectPopulation(values: readonly ContinueSubject[]) {
      let selected = [...values];
      if (input.realmPopulation && selected.length) {
        const members = await input.realmPopulation.contains(selected.map((row) => row.subjectId));
        selected = selected.filter((_row, index) => members[index]);
      }
      if (input.kind !== undefined && selected.length) {
        if (!deps.routeKey || deps.routeKey.byteLength < 32) throw unavailable();
        const missing = selected.filter((row) => !selectionSummaries.has(row.subjectId));
        if (missing.length) {
          const current = await readSubjectSummaries(
            {
              pool: deps.pool,
              access: deps.access,
              actor: input.actor,
              routeKey: deps.routeKey,
              deadline: input.deadline,
            },
            missing.map((row) => row.subjectId),
            { languages: input.languages ?? [] },
          );
          for (const row of missing) selectionSummaries.set(row.subjectId, current.get(row.subjectId) ?? null);
        }
        selected = selected.filter((row) => selectionSummaries.get(row.subjectId)?.type === input.kind);
      }
      return selected;
    }
    async function readGroup(runtime: typeof query, subjectId: string) {
      const membership = await runtime.native.containsSubject({
        ...runtime.context,
        forContinue: true,
        source: runtime.source,
        subjectId,
        allowance: work.remaining(),
      });
      work.native(membership.work);
      if (membership.result === 'not_proven') throw unavailable();
      if (!membership.result) return null;
      const complete = await runtime.originals(subjectId);
      if (!complete.length) throw unavailable();
      const originals: string[] = [];
      for (const original of complete) {
        work.consume({
          ...zeroScopeWork(),
          nativeRows: 8192,
          nativePoints: 128,
          statements: 128,
          bytes: 1024 * 1024,
        });
        const resolved = await resolveSubject(deps, input.actor, original, runtime.context.at, {
          pool: deps.pool,
          deadline: input.deadline,
        });
        if (resolved?.subjectId === subjectId) originals.push(original);
      }
      if (!originals.length) return null;
      // The existing native helpers bound each original's truth and top active session. Immutable release reads
      // run only after this owner snapshot is released, and use the same finite request ledger.
      work.consume({
        ...zeroScopeWork(),
        candidateKeys: originals.length,
        nativePoints: 12 * originals.length,
        nativeRows: 128 * originals.length,
        statements: 8 * originals.length,
        bytes: 32768 * originals.length,
      });
      const facts = await input.snapshot(async (client) => {
        const facts = [];
        for (const original of originals)
          facts.push(await readContinueOriginalFacts(client, input.actor.accountId, original));
        return facts;
      });
      work.consume({
        ...zeroScopeWork(),
        nativePoints: 2 * originals.length,
        nativeRows: 2 * originals.length,
        statements: 2 * originals.length,
        bytes: 262144 * 2 * originals.length,
      });
      return evaluateContinueGroup(
        deps.pool,
        subjectId,
        facts,
        input.view === 'FULL' ? (input.languages ?? []) : undefined,
      );
    }
    // The cursor records progress through rejected keys. Re-read any partial page from scratch,
    // including independent session support and all current original and terminal permissions.
    const retained: ContinueSubject[] = [];
    for (const id of cursor?.held ?? []) {
      const value = await readGroup(query, id);
      groups.set(id, value);
      if (!value) continue;
      if (!floor || activityOrder(value, floor) > 0) throw new ProblemError('stale_cursor');
      retained.push(value);
    }
    const completed = await selectPopulation(retained);
    // A nearly full page can still face a long withheld suffix before its lookahead.
    const quota = Math.min(100, 2 * input.limit + 1);
    for (let round = 0; round < 3; round++) {
      work.consume({
        ...zeroScopeWork(),
        candidateKeys: 6 * quota,
        nativeRows: 8 * quota + 16,
        nativePoints: 9,
        statements: 2,
        bytes: 768 * quota + 4096,
      });
      const prefix = await input.snapshot((client) =>
        readContinueCandidatePrefix(client, input.actor.accountId, collectionId, generation, after, quota),
      );
      exhausted = prefix.exhausted;
      // Apply optional selection once per new group, keeping even a resumed Realm batch at 100 or fewer.
      const additions: ContinueSubject[] = [];
      for (const candidate of prefix.candidates) {
        after = candidate;
        // Many mapped timestamps can address the same terminal. Fold that group once in this
        // observation, including negative results. The final observation always reads it afresh.
        let value = groups.get(candidate.subjectId);
        if (value === undefined) {
          value = await readGroup(query, candidate.subjectId);
          groups.set(candidate.subjectId, value);
        }
        // An original that became an alias cannot supply a second occurrence. Its terminal has
        // its own seek key at the exact maximum activity among the currently disclosed originals.
        if (value && activityOrder(value, candidate) === 0) additions.push(value);
        if (!input.realmPopulation && input.kind === undefined && completed.length + additions.length > input.limit) break;
      }
      completed.push(...(await selectPopulation(additions)));
      completed.sort(activityOrder);
      if (exhausted || completed.length > input.limit) break;
    }
    const preparing = !exhausted && completed.length <= input.limit;
    const shown = preparing ? [] : completed.slice(0, input.limit);
    let summaries: Awaited<ReturnType<typeof readSubjectSummaries>> | null = null;
    if (!preparing && input.view === 'FULL') {
      if (!deps.routeKey || deps.routeKey.byteLength < 32) throw unavailable();
      summaries = await readSubjectSummaries(
        {
          pool: deps.pool,
          access: deps.access,
          actor: input.actor,
          routeKey: deps.routeKey,
          deadline: input.deadline,
        },
        shown.map((row) => row.subjectId),
        { languages: input.languages ?? [] },
      );
    }
    const final = await openOwnerQuery(deps, {
      actor: input.actor,
      collectionId,
      deadline: input.deadline,
      work,
      logical: true,
    });
    try {
      if (
        !isDeepStrictEqual(final.source.observation, observation) ||
        final.native.canonicalFrontier(final.source).generation !== generation
      )
        throw new ProblemError('semantic_not_ready');
      for (const row of shown) {
        const current = await readGroup(final, row.subjectId);
        if (JSON.stringify(current) !== JSON.stringify(row)) throw new ProblemError('semantic_not_ready');
      }
      if ((await input.readVersion()) !== version) throw new ProblemError('semantic_not_ready');
    } finally {
      final.close();
    }
    if (input.kind !== undefined && shown.length) {
      const finalSummaries = await readSubjectSummaries(
        {
          pool: deps.pool,
          access: deps.access,
          actor: input.actor,
          routeKey: deps.routeKey!,
          deadline: input.deadline,
        },
        shown.map((row) => row.subjectId),
        { languages: input.languages ?? [] },
      );
      for (const row of shown)
        if (
          finalSummaries.get(row.subjectId)?.type !== input.kind ||
          selectionSummaries.get(row.subjectId)?.type !== input.kind
        )
          throw new ProblemError('semantic_not_ready');
      if (input.view === 'FULL') summaries = finalSummaries;
    }
    await input.realmPopulation?.finish();
    if (preparing) {
      if (!after || (floor && activityOrder(after, floor) <= 0)) throw unavailable();
      const position = await encodeListCursor(
        deps.tokens,
        binding,
        {
          epoch: observation.stamp.epoch,
          after: [observation.basis.digest, version, after.lastActivityAt, after.subjectId, pendingAddresses(completed)],
        },
        clock(),
        { profile: 'search' },
      );
      const ContinuePreparing = continuePreparingClass();
      throw new ContinuePreparing(position);
    }
    return {
      subjects:
        summaries === null ? shown : shown.map((row) => ({ ...row, subject: summaries.get(row.subjectId) ?? null })),
      next:
        completed.length > input.limit
          ? await encodeListCursor(
              deps.tokens,
              binding,
              {
                epoch: observation.stamp.epoch,
                after: [observation.basis.digest, version, shown.at(-1)!.lastActivityAt, shown.at(-1)!.subjectId],
              },
              clock(),
            )
          : null,
    };
  } finally {
    query.close();
  }
}
