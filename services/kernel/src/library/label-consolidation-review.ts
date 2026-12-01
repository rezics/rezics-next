import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { readAccount, admitGroup } from './access-port.ts';
import { AccessUnavailableError, GrantDeniedError } from '../access/contract/errors.ts';
import { requireAccessDeadline, throwAccessUnavailable } from '../access/unavailable.ts';
import { systemClock, type KernelClock } from '../clock.ts';
import { mintReadTime, releaseOperationalTime, type AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition, type Partition } from '../partition/partition.ts';
import type { Access, AccountActor, Actor } from '../request/access.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { LibraryNotFoundError, sameAccountRoute } from './collection-command-work.ts';
import { WORK_STEP_DEADLINE_MS } from './work-step-deadline.ts';
import { LibraryConflictError } from './entry-errors.ts';
import { readStoredLabelAssignment, type PrivateLabelAssignment } from './label-assignment-lifecycle-store.ts';
import reservations from './label-assignment-reservations.sql';
import parents from './label-consolidation-parents.sql';
import { readPersonalLabel } from './label-store.ts';
import { readOwnerFactVersion } from './owner-fact-version.ts';
import {
  bindLabelConsolidationSubject,
  matchesLabelConsolidationSubject,
  readLabelConsolidationSubject,
} from './label-consolidation-subject.ts';

/** Independent of catalogue size, assignment history and deleted-parent cardinality. */
export const LABEL_CONSOLIDATION_REVIEW_LIMITS = Object.freeze({
  selection: 16,
  page: 4,
  requestBytes: 8192,
  responseBytes: 16384,
});
export type LabelConsolidationSelection = { subjectId: string; assignmentId: string; revision: number };
export type LabelConsolidationReviewInput = {
  targetLabelId: string;
  items: LabelConsolidationSelection[];
  limit?: number;
  cursor?: string;
};
type Label = { id: string; name: string; revision: number };
type Assignment = { id: string; revision: number; effective: boolean };
export type LabelConsolidationReviewItem = {
  selected: LabelConsolidationSelection;
  subjectBinding: string | null;
  source: Assignment | null;
  target: Assignment | null;
  outcome: 'movable' | 'already_on_target' | 'missing' | 'changed' | 'inaccessible' | 'capacity_limited';
};
export type LabelConsolidationReview = {
  selection: string;
  sourceLabel: Label;
  targetLabel: Label;
  items: LabelConsolidationReviewItem[];
  next: string | null;
};
type Client = Pick<PoolClient, 'query'>;
const invalid = () => new ProblemError('invalid_request');
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function labelConsolidationSelectionDigest(
  accountId: string,
  sourceLabelId: string,
  targetLabelId: string,
  items: readonly LabelConsolidationSelection[],
  factVersion: bigint | null,
): string {
  return createHash('sha256')
    .update(JSON.stringify([accountId, sourceLabelId, targetLabelId, items, factVersion?.toString() ?? null]))
    .digest('hex');
}

function object(value: unknown, fields: string[]): Record<string, unknown> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((k) => !fields.includes(k))
  )
    throw invalid();
  return value as Record<string, unknown>;
}
function id(value: unknown, routed = true): string {
  if (typeof value !== 'string' || !uuid.test(value) || (routed && routeOf(value) === null)) throw invalid();
  return value;
}
function parse(value: unknown): LabelConsolidationReviewInput & { limit: number } {
  const input = object(value, ['targetLabelId', 'items', 'limit', 'cursor']);
  if (
    !Array.isArray(input.items) ||
    !input.items.length ||
    input.items.length > LABEL_CONSOLIDATION_REVIEW_LIMITS.selection
  )
    throw invalid();
  const items = input.items.map((value) => {
    const item = object(value, ['subjectId', 'assignmentId', 'revision']);
    if (
      typeof item.revision !== 'number' ||
      !Number.isInteger(item.revision) ||
      item.revision < 1 ||
      item.revision > 2147483646
    )
      throw invalid();
    return { subjectId: id(item.subjectId), assignmentId: id(item.assignmentId, false), revision: item.revision };
  });
  // A selected set fact has one addressed identity. Never process a subject twice under two expected revisions.
  if (new Set(items.map((item) => item.subjectId)).size !== items.length) throw invalid();
  const limit = input.limit ?? LABEL_CONSOLIDATION_REVIEW_LIMITS.page;
  if (
    typeof limit !== 'number' ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > LABEL_CONSOLIDATION_REVIEW_LIMITS.page
  )
    throw invalid();
  if (input.cursor !== undefined && (typeof input.cursor !== 'string' || input.cursor.length > 4096)) throw invalid();
  const parsed = {
    targetLabelId: id(input.targetLabelId),
    items,
    limit,
    ...(input.cursor === undefined ? {} : { cursor: input.cursor as string }),
  };
  if (Buffer.byteLength(JSON.stringify(parsed)) > LABEL_CONSOLIDATION_REVIEW_LIMITS.requestBytes) throw invalid();
  return parsed;
}
const visibleLabel = (label: Label): Label => ({ id: label.id, name: label.name, revision: label.revision });
const inaccessible = (selected: LabelConsolidationSelection): LabelConsolidationReviewItem => ({
  selected,
  subjectBinding: null,
  source: null,
  target: null,
  outcome: 'inaccessible',
});
function assignment(
  row: Pick<PrivateLabelAssignment, 'id' | 'revision' | 'slotNo' | 'deletedAt'> | undefined | null,
): Assignment | null {
  if (!row) return null;
  if (row.id === null || (row.deletedAt === null && row.slotNo === null)) throw new ProblemError('index_not_ready');
  return { id: row.id, revision: row.revision, effective: row.deletedAt === null && row.slotNo !== null };
}

/** Pure supplied-ID inspection. A review is advisory, never permission to execute a later write. */
export function createLabelConsolidationReview(deps: {
  pool: Pool;
  access: Access;
  tokens: KeyRing;
  clock?: KernelClock;
}) {
  const clock = deps.clock ?? systemClock;
  async function snapshot<T>(
    actor: AccountActor,
    deadline: number,
    body: (client: Client, route: number, home: Partition) => Promise<T>,
  ) {
    return withBoundedReadOnlyTransaction(
      deps.pool,
      deadline,
      async (client) => {
        const route = routeOf(actor.accountId)!;
        const current = await readAccount(client, route, actor.accountId);
        if (
          !current ||
          current.kind !== 'actor' ||
          current.state !== 'active' ||
          current.fenced ||
          !Number.isSafeInteger(actor.authnEpoch) ||
          actor.authnEpoch < 1 ||
          current.minimumAuthnEpoch > BigInt(actor.authnEpoch)
        )
          throw new GrantDeniedError();
        const home = await readPartition(client, partitionOf(route));
        if (!home || home.writeState !== 'active' || home.movedTo !== null) throw new GrantDeniedError();
        return body(client, route, home);
      },
      {
        deadlineError: () => new AccessUnavailableError('deadline'),
        mapError: (error) => {
          throwAccessUnavailable(error);
          return error;
        },
        isUncertainSettledQueryError: () => true,
      },
    );
  }
  async function inspect(
    actor: Actor,
    sourceLabelId: string,
    value: LabelConsolidationReviewInput,
    deadline: number,
  ): Promise<LabelConsolidationReview> {
    if (
      actor.kind !== 'account' ||
      routeOf(actor.accountId) === null ||
      !actor.scopes.includes('library_entry:read') ||
      !actor.scopes.includes('library_entry:update')
    )
      throw new GrantDeniedError();
    const account = actor;
    const sourceId = id(sourceLabelId),
      input = parse(value);
    if (sourceId === input.targetLabelId) throw invalid();
    const gate = () =>
      admitGroup({
        ...deps,
        access: () => deps.access,
        actor,
        clock,
        deadline,
        group: 'personal_library',
        clientAction: 'library_entry:read',
      });
    async function labels(client: Client, route: number) {
      sameAccountRoute(account.accountId, sourceId);
      sameAccountRoute(account.accountId, input.targetLabelId);
      const source = await readPersonalLabel(client, route, account.accountId, sourceId);
      const target = await readPersonalLabel(client, route, account.accountId, input.targetLabelId);
      if (!source || !target) throw new LibraryNotFoundError();
      return { sourceLabel: visibleLabel(source), targetLabel: visibleLabel(target) };
    }
    // Authenticate the owner before private parent probes, cursors or Subject inspection.
    await snapshot(actor, deadline, async () => {});
    await gate();
    const selection = createHash('sha256')
      .update(JSON.stringify([actor.accountId, sourceId, input.targetLabelId, input.items]))
      .digest('hex');
    const binding = {
      route: 'library_label.consolidation_review',
      viewer: actor.accountId,
      query: { selection, limit: input.limit },
    };
    let time: AuthoritativeTime | undefined;
    try {
      const page = await snapshot(actor, deadline, async (client, route, home) => {
        const current = await labels(client, route);
        const factVersion = await readOwnerFactVersion(client, account.accountId);
        const position = home.position.toString();
        const cursorVersion = `${position}:${factVersion ?? 'missing'}`;
        let offset = 0;
        if (input.cursor !== undefined) {
          const cursor = await decodeListCursor(deps.tokens, binding, input.cursor, clock());
          if (
            !cursor.ok ||
            cursor.after.length !== 2 ||
            typeof cursor.after[0] !== 'number' ||
            !Number.isInteger(cursor.after[0]) ||
            cursor.after[0] < 1 ||
            cursor.after[0] >= input.items.length ||
            typeof cursor.after[1] !== 'string'
          )
            throw new ProblemError('invalid_cursor');
          if (cursor.epoch !== home.epoch || cursor.after[1] !== cursorVersion) throw new ProblemError('stale_cursor');
          offset = cursor.after[0];
        }
        // Own the time before COMMIT so a failed page snapshot cannot retain it.
        const at = await mintReadTime(client, clock);
        time = at;
        return {
          ...current,
          offset,
          epoch: home.epoch,
          position,
          cursorVersion,
          factVersion,
          time: at,
        };
      });
      const selected = input.items.slice(page.offset, page.offset + input.limit);
      const digest = labelConsolidationSelectionDigest(
        account.accountId,
        sourceId,
        input.targetLabelId,
        input.items,
        page.factVersion,
      );
      // Release the owner checkout before native Subject authority acquires its own partition readers.
      const subjects = new Map<string, string>();
      for (const item of selected) {
        requireAccessDeadline(deadline);
        const version = await readLabelConsolidationSubject(
          { ...deps, actor, at: page.time, deadline },
          item.subjectId,
        );
        if (version)
          subjects.set(item.subjectId, bindLabelConsolidationSubject(deps.tokens, actor.accountId, digest, version));
      }
      const result = await snapshot(actor, deadline, async (client, route, home) => {
        const current = await labels(client, route);
        if (
          home.epoch !== page.epoch ||
          home.position.toString() !== page.position ||
          (await readOwnerFactVersion(client, account.accountId)) !== page.factVersion
        )
          throw new ProblemError('stale_cursor');
        const items: LabelConsolidationReviewItem[] = [];
        for (const item of selected) {
          const subjectBinding = subjects.get(item.subjectId);
          if (!subjectBinding) {
            items.push(inaccessible(item));
            continue;
          }
          const tuple = { route, accountId: actor.accountId, subjectId: item.subjectId };
          const source = assignment(await readStoredLabelAssignment(client, { ...tuple, labelId: sourceId }));
          const rows = await reservations.run(
            { query: client.query.bind(client) },
            {
              route,
              account_id: actor.accountId,
              subject_id: item.subjectId,
              label_id: input.targetLabelId,
            },
          );
          const target = assignment(rows.find((row) => row.desired));
          let outcome: LabelConsolidationReviewItem['outcome'];
          if (!source) outcome = 'missing';
          else if (source.id !== item.assignmentId || source.revision !== item.revision) outcome = 'changed';
          else if (!source.effective) outcome = 'missing';
          else if (target?.effective) outcome = 'already_on_target';
          else {
            const reserved = rows.filter((row) => !row.desired);
            const states = await parents.run(
              { query: client.query.bind(client) },
              {
                route,
                account_id: actor.accountId,
                label_ids: reserved.map((row) => row.labelId),
              },
            );
            // Native assign can reuse at most ONE reservation whose parent is actually deleted.
            // An absent parent is not a reclaim witness, and reads never reclaim or renew expiry.
            const canAssign = reserved.length < 32 || states.some((parent) => !parent.live);
            outcome = canAssign ? 'movable' : 'capacity_limited';
          }
          items.push({
            selected: item,
            source,
            target,
            outcome,
            subjectBinding: outcome === 'movable' || outcome === 'already_on_target' ? subjectBinding : null,
          });
        }
        const offset = page.offset + selected.length;
        return {
          ...current,
          selection: digest,
          items,
          next:
            offset < input.items.length
              ? await encodeListCursor(
                  deps.tokens,
                  binding,
                  { epoch: page.epoch, after: [offset, page.cursorVersion] },
                  clock(),
                )
              : null,
        };
      });
      await gate();
      for (let i = 0; i < result.items.length; i++) {
        const item = result.items[i]!;
        if (item.outcome === 'inaccessible') continue;
        requireAccessDeadline(deadline);
        const version = await readLabelConsolidationSubject(
          { ...deps, actor, at: page.time, deadline },
          item.selected.subjectId,
        );
        if (!version) result.items[i] = inaccessible(item.selected);
        else if (
          !matchesLabelConsolidationSubject(
            deps.tokens,
            actor.accountId,
            {
              selection: digest,
              subjectBinding: subjects.get(item.selected.subjectId),
            },
            version,
          )
        )
          throw new LibraryConflictError();
      }
      // Recheck the owner, labels and assignment generation after all Subject reads have settled.
      await snapshot(actor, deadline, async (client, route, home) => {
        const current = await labels(client, route);
        if (
          current.sourceLabel.revision !== result.sourceLabel.revision ||
          current.targetLabel.revision !== result.targetLabel.revision
        )
          throw new LibraryConflictError();
        if (
          home.epoch !== page.epoch ||
          home.position.toString() !== page.position ||
          (await readOwnerFactVersion(client, account.accountId)) !== page.factVersion
        )
          throw new ProblemError('stale_cursor');
      });
      if (Buffer.byteLength(JSON.stringify(result)) > LABEL_CONSOLIDATION_REVIEW_LIMITS.responseBytes)
        throw new Error('Consolidation review exceeded its encoded response bound');
      requireAccessDeadline(deadline);
      return result;
    } finally {
      if (time) releaseOperationalTime(time);
    }
  }
  return function review(
    actor: Actor,
    sourceLabelId: string,
    value: LabelConsolidationReviewInput,
  ): Promise<LabelConsolidationReview> {
    const deadline = deadlineFor(WORK_STEP_DEADLINE_MS);
    return withRequestDeadline(deadline, () => inspect(actor, sourceLabelId, value, deadline));
  };
}
