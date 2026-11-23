import { accessCheck, accessRoot, prepareReadDecisions } from './access-port.ts';
import type { AccessCheck, AccessClient, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { partitionReadClients } from '../database/read-snapshot.ts';
import { withReadTransaction } from '../semantic/read.ts';
import { withReadConnection } from './read-connection.ts';
import { subjectReadEligibility, subjectRevisionEligibility } from '../semantic/eligibility.ts';
import { GLOBAL_CONTEXT } from '../semantic/definitions.ts';
import type { FeedItem, FeedSubjectReactionKind, FeedSubjectReactions } from './feed-contract.ts';
import { withReactionCountsAndCoverage, withViewerReactions, type ContentReadDependencies } from './reads.ts';
import identities from './feed-subject-reactions.sql';

const kinds = ['like', 'love', 'laugh', 'insightful', 'sad'] as const;
const isKind = (value: string): value is FeedSubjectReactionKind => kinds.some((kind) => kind === value);
type SubjectItem = Extract<FeedItem, { destination: { kind: 'subject' } }>;
export type FeedSubjectReactionComposition = Readonly<{
  /** Invoke after foreign hydration and before the page's final source witnesses.
   * Failure must rewind every represented lane to its exact input frontier. */
  finish(): Promise<readonly FeedItem[]>;
}>;

/** Prepare only the displayed page, never raw candidates or Semantic's shared summaries.
 * All foreign preparation ends before any retained native snapshot begins. */
export async function prepareFeedSubjectReactions(
  dependencies: ContentReadDependencies,
  actor: Actor,
  items: readonly FeedItem[],
  deadline: number,
): Promise<FeedSubjectReactionComposition> {
  if (items.length > 20) throw new RangeError('At most 20 displayed feed items');
  const selected = new Map<string, SubjectItem>();
  const retained = items.map((item) => {
    if (item.key.owner !== 'semantic') return item;
    if (
      item.destination.kind !== 'subject' ||
      item.key.id !== item.destination.id ||
      item.key.id !== item.summary.id ||
      !('type' in item.summary) ||
      item.key.kind !== item.summary.type ||
      routeOf(item.key.id) !== item.key.route
    )
      throw new TypeError('Ambiguous feed Subject reaction target');
    const prior = selected.get(item.key.id);
    if (prior && prior.summary.type !== item.summary.type)
      throw new TypeError('Ambiguous feed Subject reaction target');
    const copy = structuredClone(item) as SubjectItem;
    // No previous page or producer can supply a private baseline to this read.
    delete copy.summary.subjectReactions;
    selected.set(item.key.id, copy);
    return copy;
  });
  if (!selected.size) return { finish: async () => retained };

  const readerWitness = JSON.stringify(actor);
  let finished = false;
  const context = { pool: dependencies.pool, deadline };
  const ids = [...selected.keys()];
  const routes = ids.map((id) => routeOf(id)!);
  const parameters = { ids, routes };
  const readRevisions = async (client: AccessClient) => {
    const result = await client.query<(typeof identities)['~reylo']['element']>(
      identities.sql,
      identities.params.map((name) => parameters[name as keyof typeof parameters]),
    );
    const observed = new Map<string, string>();
    for (const row of result.rows) {
      if (
        typeof row.id !== 'string' ||
        typeof row.type !== 'string' ||
        typeof row.securityRevision !== 'string' ||
        !selected.has(row.id) ||
        observed.has(row.id)
      )
        throw new TypeError('Unexpected feed Subject identity');
      if (row.redirect === null && row.type === selected.get(row.id)!.summary.type)
        observed.set(row.id, row.securityRevision);
    }
    return observed;
  };
  const decisions =
    dependencies.access.prepareReadDecisions && accessRoot(dependencies.access) === dependencies.access
      ? await prepareReadDecisions(dependencies.access, { actor, actions: new Set(['subject:read']), context })
      : undefined;
  // Bind the public floor to its security revision before either publication snapshot.
  const prepared = decisions
    ? await withReadConnection(dependencies.pool, deadline, ({ client }) => readRevisions(client))
    : undefined;
  const checks = new Map<string, AccessCheck>();
  if (!decisions) {
    for (let offset = 0; offset < ids.length; offset += 4) {
      const chunk = ids.slice(offset, offset + 4);
      const settled = await Promise.allSettled(
        chunk.map(async (id) => {
          const route = routeOf(id)!;
          const check = await accessCheck(
            dependencies.access,
            actor,
            'subject:read',
            { route, id, eligibility: subjectReadEligibility({ route, id }) },
            context,
          );
          checks.set(id, check);
        }),
      );
      for (const result of settled) if (result.status === 'rejected') throw result.reason;
    }
  }
  // Advice uses the writer's Global Context operand, never a Subject-local grant.
  const advice =
    actor.kind === 'account'
      ? await accessCheck(dependencies.access, actor, 'reaction:set', { route: 0, id: GLOBAL_CONTEXT }, context)
      : undefined;
  const observe = () =>
    withReadTransaction(
      dependencies.pool,
      async (client) => {
        await partitionReadClients(client, [...routes.map(partitionOf), ...(advice ? [0] : [])]);
        const observed = await readRevisions(client);
        if (decisions && prepared && observed.size) {
          const current = await decisions.decide(client, {
            ids: [...observed.keys()],
            action: 'subject:read',
            resourceType: 'semantic.subject',
            eligibility: subjectRevisionEligibility(prepared, observed),
          });
          for (const id of observed.keys()) if (!current[id]?.allowed) observed.delete(id);
        } else {
          for (const id of observed.keys()) if (!(await checks.get(id)!(client))) observed.delete(id);
        }
        return { observed, allowed: advice ? await advice(client) : false };
      },
      deadline,
    );

  const initial = await observe();
  return {
    async finish() {
      if (finished || JSON.stringify(actor) !== readerWitness)
        throw new TypeError('Retired feed Subject reaction preparation');
      // A retry opens a new preparation at the same page frontier. This handle
      // must never replay a retained viewer slot in another request lifetime.
      finished = true;
      const targets = [...initial.observed.keys()].map((id) => ({ id }));
      // Native totals retain coverage and source watermarks, including zero rows after
      // a clear. A missing row is unknown; it is never manufactured as a zero map.
      const counted = await withReactionCountsAndCoverage(dependencies, targets, deadline);
      const viewed = await withViewerReactions(dependencies, actor, counted.items, deadline);
      const coverage = new Map(counted.targetFreshness.map(({ id, source }) => [id, source]));
      const projections = new Map<string, FeedSubjectReactions>();
      for (const target of viewed) {
        const values: Partial<Record<FeedSubjectReactionKind, number>> = {};
        for (const [kind, count] of Object.entries(target.reactions)) {
          if (!isKind(kind)) throw new TypeError('Invalid feed Subject reaction kind');
          values[kind] = count;
        }
        const source = coverage.get(target.id);
        const viewerKind = target.viewerReaction;
        if (viewerKind !== undefined && viewerKind !== null && !isKind(viewerKind))
          throw new TypeError('Invalid feed Subject viewer reaction kind');
        projections.set(target.id, {
          target: { targetKind: 'subject', targetId: target.id },
          counts: source ? { state: 'available', values, asOf: source } : { state: 'unavailable' },
          ...(actor.kind === 'account'
            ? {
                viewer:
                  Object.hasOwn(target, 'viewerReaction') && viewerKind !== undefined
                    ? { state: 'available' as const, kind: viewerKind }
                    : { state: 'unavailable' as const },
              }
            : {}),
          action: actor.kind === 'anonymous' ? 'sign_in' : source ? 'denied' : 'unavailable',
        });
      }
      // Re-evaluate prepared Access/account evidence and exact identity after every
      // count/slot checkout. An alias change retires the original card entirely.
      const final = await observe();
      return retained.flatMap((item): FeedItem[] => {
        if (item.key.owner !== 'semantic') return [item];
        const before = initial.observed.get(item.key.id);
        const after = final.observed.get(item.key.id);
        const projection = projections.get(item.key.id);
        if (before === undefined || after !== before || !projection) return [];
        const subjectReactions: FeedSubjectReactions = {
          ...projection,
          action:
            actor.kind === 'anonymous'
              ? 'sign_in'
              : projection.counts.state !== 'available' || projection.viewer?.state !== 'available'
                ? 'unavailable'
                : final.allowed
                  ? 'allowed'
                  : 'denied',
        };
        return [{ ...item, summary: { ...item.summary, subjectReactions } } as SubjectItem];
      });
    },
  };
}
