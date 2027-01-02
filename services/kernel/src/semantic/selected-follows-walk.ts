import { CommandUnavailableError } from '../access/unavailable.ts';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { readPartitions } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL } from './contract/subject-values.ts';
import { activeRelease, layeredRelease } from './definition-release-read.ts';
import { readReleasedIdentityMappingsInSnapshot } from './identity-adapters/identity-epoch-read.ts';
import { fingerprint, IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS } from './identity-subject-observation.ts';
import { identityScopeGroup, type IdentityScopeGroup } from './identity-subject-scope-queries.ts';
import { relationSlotId } from './item.ts';
import { selectedFollowsEdge } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';
import { FOLLOW_STEPS, followsCheckpoint, type FollowCursor } from './selected-follows-checkpoint.ts';
import { assertSelectedFollowsHoldFree } from './selected-follows-identity-hold.ts';
import topologyGeneration from './selected-follows-lock-topology.sql';
import adjacent from './selected-follows-adjacent.sql';
import contexts from './selected-follows-context-page.sql';
import defaults from './selected-follows-defaults.sql';
import original from './selected-follows-original.sql';

const NIL = '00000000-0000-0000-0000-000000000000';
const PROPERTY = 'wdt:P155';
const CONTEXT_PAGE = 4;
type Slot = { subject: string; id: string; target: string };
type Change =
  | {
      kind: 'selection';
      context: string;
      slot: Slot;
      restoredCandidate?: string;
      release?: string;
      basis: unknown;
    }
  | {
      kind: 'identity';
      affected: Set<string>;
      destinations: Set<string>;
      transform: (original: string, previous: string) => string;
      basis: unknown;
    };
type Directory = { terminal: string; epoch: bigint; home: number };
type Group = { count: number; generation: string; home: number; epoch: bigint };
type Defaults = Record<string, 'inherit' | 'suppress'>;

const invalid = (tx: CommandTransaction) => new CommandUnavailableError('contention', currentCommand(tx).partition);

/** Every new cycle contains the changed edge, or a vertex whose identity changed. Starting
 * there suffices. Unrelated components and their owners never participate in this proof. */
export async function checkSelectedFollowsPaths(tx: CommandTransaction, change: Change, onCycle: () => Error) {
  const base = await activeRelease(tx);
  if (!base) throw invalid(tx);
  const context = change.kind === 'selection' ? change.context : GLOBAL;
  const selected = await layeredRelease(tx, base, context);
  const definition = selected.release.properties[PROPERTY];
  if (
    (change.kind === 'selection' && change.release !== undefined && change.release !== selected.digest) ||
    definition?.datatype !== 'wikibase-item' ||
    definition.relation?.acyclic !== true ||
    definition.relation.inverse !== 'wdt:P156' ||
    definition.relation.slotKey !== undefined ||
    definition.disclosure === 'sourceOrConsent'
  )
    throw invalid(tx);

  const visited = new Set<string>();
  const mappings = new Map<string, Directory>();
  const groups = new Map<string, Group>();
  const policies = new Map<string, Defaults>([[GLOBAL, {}]]);
  const commandHome = currentCommand(tx).partition;
  const checkedHomes = new Set<number>();
  let node: string | undefined;
  async function owners(ids: number[]) {
    const missing = [...new Set(ids.filter((id) => !checkedHomes.has(id)))];
    if (!missing.length) return;
    const found = await readPartitions(tx, missing);
    if (found.length !== missing.length) throw invalid(tx);
    for (const owner of found) {
      node ??= owner.node;
      if (node !== owner.node || owner.writeState !== 'active') throw invalid(tx);
      checkedHomes.add(owner.partitionNo);
    }
  }
  await owners([0, commandHome, partitionOf(routeOf(context)!)]);
  async function directory(id: string) {
    const prior = mappings.get(id);
    if (prior) return prior;
    const route = routeOf(id);
    if (route === null) throw invalid(tx);
    const { mappings: rows, evidence } = await readReleasedIdentityMappingsInSnapshot(tx, [id]);
    const row = rows[0];
    const home = evidence.sourceRows[0]?.control_partition;
    if (row?.state !== 'mapped' || home == null || routeOf(row.terminal) === null) throw invalid(tx);
    await owners([home, partitionOf(route), partitionOf(routeOf(row.terminal)!)]);
    const mapped = { terminal: row.terminal, epoch: row.epoch, home };
    mappings.set(id, mapped);
    visited.add(id);
    visited.add(mapped.terminal);
    await assertSelectedFollowsHoldFree(tx, [id, mapped.terminal]);
    return mapped;
  }
  async function group(terminal: string) {
    const prior = groups.get(terminal);
    if (prior) return prior;
    const info = await directory(terminal);
    if (info.terminal !== terminal) throw invalid(tx);
    const row = (
      await tx.query<IdentityScopeGroup>(identityScopeGroup('$1', '$2', '$3', '$4'), [
        info.home,
        terminal,
        info.epoch.toString(),
        [terminal],
      ])
    ).rows[0];
    const count = Number(row?.observed_count);
    if (!row || !Number.isSafeInteger(count) || count < 1 || count > IDENTITY_SUBJECT_SCOPE_MAX_ORIGINALS)
      throw invalid(tx);
    const result = { home: info.home, epoch: info.epoch, generation: row.generation, count };
    groups.set(terminal, result);
    return result;
  }
  const project = (id: string, terminal: string) =>
    change.kind === 'identity' && change.affected.has(terminal) ? change.transform(id, terminal) : terminal;
  async function canonical(id: string) {
    const { terminal, home, epoch } = await directory(id);
    const confirmed = await directory(terminal);
    if (confirmed.terminal !== terminal || confirmed.home !== home || confirmed.epoch !== epoch) throw invalid(tx);
    return project(id, terminal);
  }
  const roots = change.kind === 'selection' ? [await canonical(change.slot.subject)] : [...change.destinations].sort();
  // A move changes the physical snapshot basis. Check only the owners on this path.
  const topology = await topologyGeneration.run(tx, {});
  if (!topology?.generation) throw invalid(tx);
  const proof = fingerprint([topology.generation, selected.digest, context, change.kind, change.basis, roots]);
  const walk = await followsCheckpoint(tx, proof);
  const start = (root: string) => (change.kind === 'selection' ? NIL : root);
  if (walk.fresh) for (const root of roots) await walk.enqueue(context, root, start(root));

  // A Context path distinct from Global first diverges at a slot registered on the
  // Global-reachable prefix. Include replaced slots even when Global selects no edge.
  async function visit(slot: Slot, scope: string, root: string, cursor: FollowCursor, first: boolean) {
    const { subject, id, target } = slot;
    const route = routeOf(subject);
    if (route === null || routeOf(target) === null || relationSlotId(subject, PROPERTY, target) !== id)
      throw invalid(tx);
    if (scope === GLOBAL) {
      const registered = await tx.query<{ context_id: string }>(
        contexts.sql,
        nativeQueryValues(contexts, {
          route,
          subject_id: subject,
          slot: id,
          after: cursor.afterContext ?? NIL,
          page_size: CONTEXT_PAGE + 1,
        }),
      );
      for (const { context_id } of registered.rows.slice(0, CONTEXT_PAGE)) {
        if (routeOf(context_id) === null) throw invalid(tx);
        await walk.enqueue(context_id, root, start(root));
        cursor.afterContext = context_id;
      }
      if (registered.rows.length > CONTEXT_PAGE) return false;
      delete cursor.afterContext;
    }
    let policy = policies.get(scope);
    if (!policy) {
      const contextRoute = routeOf(scope);
      if (contextRoute === null) throw invalid(tx);
      await owners([partitionOf(contextRoute)]);
      policy = (
        await tx.query<{ defaults: Defaults }>(
          defaults.sql,
          nativeQueryValues(defaults, {
            route: contextRoute,
            context_id: scope,
          }),
        )
      ).rows[0]?.defaults;
      if (!policy) throw invalid(tx);
      policies.set(scope, policy);
    }
    const live = await withPublicStatementReader(() =>
      selectedFollowsEdge(
        tx,
        subject,
        id,
        scope,
        policy,
        target,
        first && change.kind === 'selection' ? change.restoredCandidate : undefined,
      ),
    );
    if (live) {
      const to = await canonical(target);
      if (to === root) throw onCycle();
      await walk.enqueue(scope, root, to);
    }
    return true;
  }

  for (let cost = 0; cost < FOLLOW_STEPS && walk.queue.length; cost++) {
    const step = walk.queue[0]!;
    const { root, vertex, cursor, context: scope } = step;
    if (!cursor) throw invalid(tx);
    if (vertex === NIL) {
      if (change.kind !== 'selection') throw invalid(tx);
      if (!(await visit(change.slot, scope, root, cursor, true))) continue;
    } else {
      // A merge combines original directories. A split or repoint filters each changed
      // directory through the exact same transform as identity publication.
      const inputs =
        change.kind === 'identity' && change.destinations.has(vertex) ? [...change.affected].sort() : [vertex];
      const terminal = inputs[cursor.group ?? 0]!;
      const info = await group(terminal);
      const pageSize = cursor.afterSlot || cursor.afterContext ? 1 : 256;
      const members = (
        await tx.query<{ original: string; linked: boolean }>(
          original.sql,
          nativeQueryValues(original, {
            home: info.home,
            generation: info.generation,
            terminal,
            after: cursor.original ?? NIL,
            page_size: pageSize + 1,
          }),
        )
      ).rows;
      const prior = cursor.seen ?? 0;
      if (!members.length || members.length !== Math.min(pageSize + 1, info.count - prior)) throw invalid(tx);
      const window = members.slice(0, pageSize);
      const linked = window.findIndex((member) => member.linked);
      const consumed = linked < 0 ? window.length : linked + 1;
      const holder = window[consumed - 1]!.original;
      const count = prior + consumed;
      await owners(window.slice(0, consumed).map((member) => partitionOf(routeOf(member.original)!)));
      if (linked >= 0 && project(holder, terminal) === vertex) {
        if (linked > 0) {
          cursor.original = window[linked - 1]!.original;
          cursor.seen = count - 1;
        }
        const owner = await directory(holder);
        if (owner.terminal !== terminal || owner.epoch !== info.epoch || owner.home !== info.home) throw invalid(tx);
        const edge = (
          await tx.query<{ slot: string; target: string }>(
            adjacent.sql,
            nativeQueryValues(adjacent, {
              route: routeOf(holder)!,
              subject_id: holder,
              after: cursor.afterSlot ?? NIL,
            }),
          )
        ).rows[0];
        if (edge) {
          if (await visit({ subject: holder, id: edge.slot, target: edge.target }, scope, root, cursor, false))
            cursor.afterSlot = edge.slot;
          continue;
        }
      }
      if (count < info.count) {
        cursor.original = holder;
        cursor.seen = count;
        delete cursor.afterSlot;
        continue;
      }
      const next = (cursor.group ?? 0) + 1;
      if (next < inputs.length) {
        step.cursor = { group: next };
        continue;
      }
    }
    step.cursor = null;
    walk.queue.shift();
  }
  await walk.finish(visited);
  return visited;
}
