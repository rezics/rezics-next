import { isDeepStrictEqual } from 'node:util';
import type { Pool, PoolClient } from 'pg';
import type { KernelClock } from '../clock.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, AccountActor } from '../request/access.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { readCurrentSubjectSummaries } from '../semantic/current-subject-summaries.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { readAccount } from './access-port.ts';
import headRead from './completion-head.sql';
import pageRead from './completion-page.sql';
import { withContinueReadSnapshot } from './continue-read-connection.ts';

export type CompletionDependencies = {
  pool: Pool;
  access: () => Access;
  clock: KernelClock;
  tokens: KeyRing;
  routeKey?: Uint8Array;
};

type Completion = { kind: 'entry' | 'session'; subjectId: string; position: string };
const sequence = /^(?:0|[1-9][0-9]{0,18})$/;
const profile = { profile: 'completions' } as const;

/** One key resumes after an exhausted visit, two freeze a visit, three replay only the original page. */
export function listCompletions(
  deps: CompletionDependencies,
  actor: AccountActor,
  query: { checkpoint?: string; limit?: number },
  deadline: number,
) {
  return withRequestDeadline(deadline, async () => {
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    const owner = { route, account_id: actor.accountId };
    const limit = query.limit ?? 20;
    const binding = { route: 'library_completion.list', viewer: actor.accountId, query: { limit } };
    const token =
      query.checkpoint === undefined
        ? undefined
        : await decodeListCursor(deps.tokens, binding, query.checkpoint, deps.clock(), profile);
    if (token && !token.ok) throw new ProblemError('invalid_cursor');
    const keys = token?.after ?? [];
    if (
      token &&
      (!keys.length || keys.length > 3 || keys.some((key) => typeof key !== 'string' || !sequence.test(key)))
    )
      throw new ProblemError('invalid_cursor');

    function snapshot<T>(work: (client: PoolClient, epoch: number, head: string) => Promise<T>) {
      return withContinueReadSnapshot(deps.pool, deadline, async (client) => {
        const partition = await readPartition(client, partitionOf(owner.route));
        if (!partition || partition.writeState !== 'active' || partition.movedTo !== null)
          throw new ProblemError('partition_unavailable');
        const account = await readAccount(client, owner.route, actor.accountId);
        if (
          !account ||
          account.kind !== 'actor' ||
          account.state !== 'active' ||
          account.fenced ||
          !Number.isSafeInteger(actor.authnEpoch) ||
          actor.authnEpoch < 1 ||
          account.minimumAuthnEpoch > BigInt(actor.authnEpoch)
        )
          throw new ProblemError('forbidden');
        const head = (await headRead.run(client, owner))?.head ?? '0';
        return work(client, partition.epoch, head);
      });
    }

    async function probe(client: PoolClient, after: string, through: string): Promise<Completion[]> {
      if (after === through) return [];
      const rows = await pageRead.run(client, { ...owner, after, through, page_limit: limit + 1 });
      let previous = BigInt(after);
      return rows.map(({ kind, subjectId, position }) => {
        if (
          (kind !== 'entry' && kind !== 'session') ||
          !subjectId ||
          !position ||
          !sequence.test(position) ||
          BigInt(position) <= previous ||
          BigInt(position) > BigInt(through)
        )
          throw new ProblemError('dependency_unavailable');
        previous = BigInt(position);
        return { kind, subjectId, position };
      });
    }

    const { epoch, after, through, stop, rows, end } = await snapshot(async (client, epoch, head) => {
      // No cursor establishes a baseline at the native counter, including when there are no live rows.
      const after = String(keys[0] ?? head);
      const through = String(keys[1] ?? head);
      const upper = String(keys[2] ?? through);
      if ((token && token.epoch !== epoch) || BigInt(through) > BigInt(head) || BigInt(after) > BigInt(head))
        throw new ProblemError('stale_cursor');
      if (BigInt(after) > BigInt(upper) || BigInt(upper) > BigInt(through))
        throw new ProblemError('invalid_cursor');
      const raw = await probe(client, after, upper);
      const replay = keys.length === 3;
      const end = replay ? upper === through : raw.length <= limit;
      // Retiring a source while a client is reviewing a partial page must never pull a later source into it.
      if (replay && !end && (raw.length !== limit || raw.at(-1)?.position !== upper))
        throw new ProblemError('conflict');
      const rows = raw.slice(0, limit);
      const stop = end ? through : rows.at(-1)!.position;
      return { epoch, after, through, stop, rows, end };
    });
    const completions: (Completion & { subjectType: string })[] = [];
    if (rows.length) {
      if (!deps.routeKey || deps.routeKey.byteLength < 32) throw new ProblemError('dependency_unavailable');
      // No owner checkout while reading or rechecking foreign Subject homes.
      const observed = await readCurrentSubjectSummaries(
        { pool: deps.pool, actor, access: deps.access(), routeKey: deps.routeKey, deadline },
        rows.map((row) => row.subjectId),
      );
      for (const row of rows) {
        const subject = observed.summaries.get(row.subjectId);
        if (subject?.id === row.subjectId && subject.type) completions.push({ ...row, subjectType: subject.type });
      }
      await snapshot(async (client, current, head) => {
        if (current !== epoch || BigInt(head) < BigInt(through)) throw new ProblemError('stale_cursor');
        if (!isDeepStrictEqual(rows, await probe(client, after, stop))) throw new ProblemError('conflict');
      });
      await observed.verify();
    }
    const seal = (keys: string[]) => encodeListCursor(deps.tokens, binding, { epoch, after: keys }, deps.clock(), profile);
    return {
      completions,
      unavailable: rows.length - completions.length,
      checkpoint: await seal(end ? [through] : [stop, through]),
      replay: await seal([after, through, stop]),
      end,
    };
  });
}
