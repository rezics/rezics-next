import { createHash } from 'node:crypto';
import { ratingTargetGrain } from '@rezics/definitions/rating-target';
import type { PoolClient } from 'pg';
import { AccessUnavailableError } from '../access/unavailable.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor, type ListCursorBinding } from '../tokens/list-cursor.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import { ratingVoteSemantic } from './adapters/vote-semantic.ts';
import {
  identityEpochStore,
  readShelfWriteAvailability,
  withReadTransaction,
  type SubjectSummary,
} from './dependencies.ts';
import {
  currentAccount,
  mappingKey,
  observeVoteSummaries,
  ownerOf,
  visibleSources,
  type VoteInventoryDependencies,
} from './own-votes-page.ts';
import type { QuestionLifecycleState } from './question-lifecycle.ts';
import directory from './personal-directory.sql';
import definition from './personal-definition.sql';
import scores from './personal-answers-page.sql';
import currentScores from './personal-answers-current.sql';

const first = '00000000-0000-0000-0000-000000000000';
type Directory = { state: QuestionLifecycleState; prefix?: string; cursor?: string };
type Answers = { questionId: string; cursor?: string };
type Score = {
  targetId: string;
  subject: SubjectSummary;
  targetState: 'current' | 'merged' | 'retyped';
  units: number;
  revision: number;
  at: string;
};

export function personalDefinition(row: NonNullable<Awaited<ReturnType<typeof definition.run>>>) {
  return {
    id: row.id,
    label: row.label,
    meaning: row.meaning!,
    lifecycle: { state: row.state as QuestionLifecycleState, revision: row.lifecycleRevision! },
    grain: 'work' as const,
    scale: { min: 0, max: 10, displayStep: 1 } as const,
  };
}

/** The only durable selection is the owner's original question and Subject pair. */
export function personalInventory(deps: VoteInventoryDependencies) {
  const { clock } = ratingCapabilities(deps);
  function visit(actor: Actor, deadline: number, operation: string, selection: ListCursorBinding['query']) {
    const owner = ownerOf(actor);
    const { accountId, clientId, requestedBy, authnEpoch } = owner;
    const route = routeOf(accountId)!;
    const home = partitionOf(route);
    const binding: ListCursorBinding = {
      route: operation,
      viewer: accountId,
      query: {
        clientId,
        delegator: requestedBy ?? null,
        authnEpoch,
        scopes: createHash('sha256').update(JSON.stringify([...new Set(owner.scopes)].sort())).digest('hex'),
        ...selection,
      },
    };
    let epoch: number | undefined;
    return {
      accountId,
      route,
      read: <T>(run: (client: PoolClient, state: Partition) => Promise<T>) =>
        withReadTransaction(
          deps.pool,
          async (client) => {
            await partitionReadClient(client, home);
            await currentAccount(client, owner);
            const state = await readPartition(client, home);
            if (!state || (epoch !== undefined && epoch !== state.epoch)) throw new AccessUnavailableError('contention');
            epoch = state.epoch;
            return run(client, state);
          },
          deadline,
        ),
      async after(cursor?: string) {
        if (cursor === undefined) return null;
        const position = await decodeListCursor(deps.tokens, binding, cursor, clock());
        if (!position.ok || position.epoch !== epoch || position.after.length !== 2)
          throw new ProblemError('invalid_cursor');
        const [key, id] = position.after;
        if (typeof id !== 'string' || routeOf(id) === null) throw new ProblemError('invalid_cursor');
        return { key, id };
      },
      next: (key: string | number, id: string) =>
        encodeListCursor(deps.tokens, binding, { epoch: epoch!, after: [key, id] }, clock()),
    };
  }

  return {
    async directory(actor: Actor, { state, prefix = '', cursor }: Directory, deadline: number) {
      const page = visit(actor, deadline, 'rating.personal_directory', { state, prefix, order: 'name-id.v1' });
      if (
        (state !== 'active' && state !== 'retired') ||
        typeof prefix !== 'string' ||
        prefix.includes('\0') ||
        [...prefix].length > 64 ||
        [...prefix.normalize('NFKC')].length > 64
      )
        throw new ProblemError('invalid_request');
      return page.read(async (client) => {
        const after = await page.after(cursor);
        if (after && typeof after.key !== 'string') throw new ProblemError('invalid_cursor');
        const rows = await directory.run(client, {
          owner_id: page.accountId,
          state,
          prefix,
          after_name: after ? String(after.key) : null,
          after_id: after?.id ?? first,
        });
        return {
          viewer: { accountId: page.accountId },
          questions: rows.slice(0, 20).map(personalDefinition),
          next: rows.length > 20 ? await page.next(rows[19]!.sortKey!, rows[19]!.id) : null,
        };
      });
    },

    async answers(actor: Actor, { questionId, cursor }: Answers, deadline: number) {
      const page = visit(actor, deadline, 'rating.personal_answers', { questionId, order: 'score-target-desc.v1' });
      if (routeOf(questionId) !== page.route) throw new ProblemError('not_found');
      const slot = { route: page.route, voter_id: page.accountId, question_id: questionId };
      const readQuestion = async (client: PoolClient) => {
        const row = await definition.run(client, { owner_id: page.accountId, question_id: questionId });
        if (!row) throw new ProblemError('not_found');
        return personalDefinition(row);
      };
      const { question, rows } = await page.read(async (client) => {
        const question = await readQuestion(client);
        const after = await page.after(cursor);
        if (after && (typeof after.key !== 'number' || after.key < 0 || after.key > 10))
          throw new ProblemError('invalid_cursor');
        const rows = await scores.run(client, {
          ...slot,
          after_score: after ? Number(after.key) : 11,
          after_target: after?.id ?? first,
        });
        return { question, rows };
      });
      const selected = rows.slice(0, 20);
      const viewer = { accountId: page.accountId };
      const answers: Score[] = [];
      if (!selected.length) return { viewer, question, answers, canClear: false, next: null };

      // Disclosure belongs to the current terminal. Never coalesce the underlying original keys.
      const sources = selected.map((row) => row.targetId);
      const initial = await identityEpochStore().readMappings(deps.pool, sources);
      for (const mapping of initial) mappingKey(mapping);
      const visible = await visibleSources(deps, actor, sources);
      const observation = await observeVoteSummaries(deps, actor, initial, visible, deadline);
      const finalVisible = await visibleSources(deps, actor, sources);
      const final = await identityEpochStore().readMappings(deps.pool, sources);
      if (!(await observation.current())) throw new AccessUnavailableError('contention');
      return page.read(async (client, state) => {
        const latest = await readQuestion(client);
        if (latest.lifecycle.revision !== question.lifecycle.revision) throw new AccessUnavailableError('contention');
        const current = await currentScores.run(client, { ...slot, keys: sources.map((target_id) => ({ target_id })) });
        const byId = new Map(current.map((row) => [row.targetId, row]));
        for (const [index, original] of selected.entries()) {
          const { targetId } = original;
          const mapping = final[index]!;
          if (mappingKey(mapping) !== mappingKey(initial[index]!)) throw new AccessUnavailableError('contention');
          if (mapping.state !== 'mapped' || !visible.has(targetId) || !finalVisible.has(targetId)) continue;
          const subject = observation.summaries.get(mapping.terminal);
          const row = byId.get(targetId);
          if (!subject || !row || row.units === null) continue;
          if (row.units !== original.units || row.revision !== original.revision || !row.changedAt)
            throw new AccessUnavailableError('contention');
          const admission = await ratingVoteSemantic().admit(client, {
            requestedTargetId: targetId,
            resolvedTargetId: mapping.terminal,
          });
          if (admission.status === 'pending') continue;
          if (subject.id !== mapping.terminal || subject.type !== admission.subjectType)
            throw new AccessUnavailableError('contention');
          answers.push({
            targetId,
            subject,
            targetState: targetId !== subject.id ? 'merged' : ratingTargetGrain(subject.type) === 'work' ? 'current' : 'retyped',
            units: row.units,
            revision: row.revision,
            at: new Date(row.changedAt).toISOString(),
          });
        }
        return {
          viewer,
          question,
          answers,
          canClear: await readShelfWriteAvailability(client, state, page.accountId),
          // Advance even when access withholds the entire window. Never disclose a hidden score in a signed token.
          next: rows.length > 20 ? await page.next(selected[19]!.units!, selected[19]!.targetId) : null,
        };
      });
    },
  };
}
