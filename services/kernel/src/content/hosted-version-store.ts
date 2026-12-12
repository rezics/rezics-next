import type { AccessClient } from '../request/access.ts';
import { sameHostedTarget } from './hosted-target.ts';
import {
  assertHostedVersionIdentity,
  hostedVersionBinding,
  hostedSourceColumns,
  type HostedOccurrenceIdentity,
  type HostedVersionBinding,
} from './hosted-version-target.ts';
import { routeOf } from '../route/route.ts';
import {
  createVersionedOutlineSequenceReadAccess,
  createVersionedOutlineSequenceReadWriteSet,
  type VersionedOutlineSequenceNode,
  type VersionedOutlineSequenceReadAccess,
  type VersionedOutlineSequenceReadWriteSet,
} from './versioned-outline-sequence.ts';
import commitVersion from './hosted-version-commit.sql';
import createGeneration from './hosted-version-create-generation.sql';
import readHead from './hosted-version-read-head.sql';
import readNode from './hosted-version-read-node.sql';
import readNodes from './hosted-version-read-nodes.sql';
import readChildDepth from './hosted-version-read-child-depth.sql';
import readOccurrence from './hosted-version-read-occurrence.sql';
import readOccurrences from './hosted-version-read-occurrences.sql';
import readSiblingRoot from './hosted-version-read-sibling-root.sql';
import readSiblingRoots from './hosted-version-read-sibling-roots.sql';
import readSnapshot from './hosted-version-read-snapshot.sql';
import {
  HostedVersionHeadChangedError,
  InvalidHostedVersionIdentityError,
  HOSTED_VERSION_INDEX_KINDS,
  type HostedVersionGenerationKind,
  type HostedVersionIndexKind,
  type HostedVersionOccurrenceState,
  type HostedVersionOccurrenceValue,
  type HostedVersionSiblingRoot,
  type HostedVersionSnapshot,
  type HostedVersionSnapshotRoots,
} from './hosted-version-model.ts';

type SnapshotRow = {
  route: number;
  catalogue_id: string;
  generation_id: string;
  generation_kind: HostedVersionGenerationKind;
  sequence: string;
  preorder_root_id: string | null;
  chapter_root_id: string | null;
  placement_count: string;
  chapter_count: string;
};
type NodeRow = HostedOccurrenceIdentity & {
  node_id: string;
  tree_parent_id: string | null;
  node_state: EncodedValue;
  is_deleted: boolean;
  sequence: string;
  subtree_height: number | null;
  maximum_subtree_height: number | null;
  maximum_subtree_occurrence_id: string | null;
};
type ChildDepthRow = { occurrence_id: string; subtree_height: number };
type OccurrenceRow = HostedOccurrenceIdentity & {
  occurrence_id: string;
  parent_occurrence_id: string | null;
  subtree_size: string;
  occurrence_state: EncodedValue;
  is_deleted: boolean;
  sequence: string;
  subtree_height: number | null;
};
type SiblingRootRow = { parent_id: string | null; root_node_id: string | null; sequence: string };

const ROOT_KEY = '00000000-0000-0000-0000-000000000000';
type EncodedValue =
  | Readonly<{ kind: 'bigint'; value: string }>
  | Readonly<{ kind: 'array'; value: readonly EncodedValue[] }>
  | Readonly<{ kind: 'object'; value: readonly (readonly [string, EncodedValue])[] }>
  | Readonly<{ kind: 'primitive'; value: string | number | boolean | null }>;
type PersistedSequenceNode<Value> = Omit<VersionedOutlineSequenceNode<Value>, 'id' | 'treeParentId'>;
type SequenceWriteSet<Value> = VersionedOutlineSequenceReadWriteSet<Value>;
type OccurrenceWrite = Readonly<{
  occurrenceId: string;
  parentOccurrenceId: string | null;
  subtreeSize: bigint;
  subtreeHeight: number | null;
  value: unknown | null;
}>;
type SiblingRootWrite = Readonly<{
  parentOccurrenceId: string | null;
  parentIsNull: boolean;
  parentKey: string;
  rootNodeId: string | null;
}>;
type Overlay<Value> = {
  sequences: Map<HostedVersionIndexKind, SequenceWriteSet<Value>>;
  occurrences: Map<string, OccurrenceWrite>;
  siblingRoots: Map<string, SiblingRootWrite>;
  roots: HostedVersionSnapshotRoots;
};

/** One transaction overlay, with a producer-owned final-per-ID node map for each index. */
declare const hostedVersionValueType: unique symbol;
export type HostedVersionWrite<Value extends object> = Readonly<{
  snapshot: HostedVersionSnapshot;
  sequence: bigint;
  [hostedVersionValueType]?: Value;
}>;
const overlays = new WeakMap<object, unknown>();

function routeForOwner(catalogueId: string, generationId: string): number {
  const route = routeOf(catalogueId);
  if (route === null || routeOf(generationId) !== route) throw new InvalidHostedVersionIdentityError();
  return route;
}

function checkOwnedId(route: number, id: string | null): void {
  if (id !== null && routeOf(id) !== route) throw new InvalidHostedVersionIdentityError();
}

function checkSnapshot(snapshot: HostedVersionSnapshot): void {
  if (routeForOwner(snapshot.catalogueId, snapshot.generationId) !== snapshot.route || snapshot.sequence < 0n)
    throw new InvalidHostedVersionIdentityError();
}

function snapshotFromRow(row: SnapshotRow): HostedVersionSnapshot {
  const snapshot = {
    route: row.route,
    catalogueId: row.catalogue_id,
    generationId: row.generation_id,
    generationKind: row.generation_kind,
    sequence: BigInt(row.sequence),
    preorderRootId: row.preorder_root_id,
    chapterRootId: row.chapter_root_id,
    placementCount: BigInt(row.placement_count),
    chapterCount: BigInt(row.chapter_count),
  } satisfies HostedVersionSnapshot;
  checkSnapshot(snapshot);
  return Object.freeze(snapshot);
}

/** Encode BigInt fields without JSON number conversion or collisions with owner value keys. */
function encodeValue(value: unknown): EncodedValue {
  if (typeof value === 'bigint') return { kind: 'bigint', value: value.toString() };
  if (Array.isArray(value)) return { kind: 'array', value: value.map(encodeValue) };
  if (value && typeof value === 'object')
    return { kind: 'object', value: Object.entries(value).map(([key, item]) => [key, encodeValue(item)] as const) };
  return { kind: 'primitive', value: value as string | number | boolean | null };
}

function decodeValue<Value>(value: EncodedValue): Value {
  const revive = (item: EncodedValue): unknown => {
    if (item.kind === 'bigint') return BigInt(item.value);
    if (item.kind === 'array') return item.value.map(revive);
    if (item.kind === 'object') return Object.fromEntries(item.value.map(([key, child]) => [key, revive(child)]));
    return item.value;
  };
  return revive(value) as Value;
}

function subtreeHeightOf(value: unknown): number | null {
  if (value === null || typeof value !== 'object') return null;
  const height = (value as { subtreeHeight?: unknown }).subtreeHeight;
  return typeof height === 'number' && Number.isSafeInteger(height) && height >= 0 ? height : null;
}

function withStoredSubtreeHeight<Value extends object>(value: Value, storedHeight: number | null): Value {
  const subtreeHeight = storedHeight ?? subtreeHeightOf(value);
  return subtreeHeight === null ? value : ({ ...value, subtreeHeight } as Value);
}

function overlayFor<Value extends object>(write: HostedVersionWrite<Value>): Overlay<Value> {
  const overlay = overlays.get(write);
  if (!overlay) throw new InvalidHostedVersionIdentityError();
  return overlay as Overlay<Value>;
}

/** Creates an empty private generation and its first exact empty snapshot. */
export async function createHostedVersionGeneration(
  client: AccessClient,
  catalogueId: string,
  generationId: string,
  generationKind: HostedVersionGenerationKind,
): Promise<HostedVersionSnapshot> {
  const route = routeForOwner(catalogueId, generationId);
  const row = (
    await client.query<SnapshotRow>(createGeneration.sql, [route, catalogueId, generationId, generationKind])
  ).rows[0];
  if (!row) throw new Error('Hosted version generation was not created');
  return snapshotFromRow(row);
}

/** Exact snapshots are isolated by the complete owner and generation identity. */
export async function readHostedVersionSnapshot(
  client: AccessClient,
  catalogueId: string,
  generationId: string,
  sequence: bigint,
): Promise<HostedVersionSnapshot | null> {
  const route = routeForOwner(catalogueId, generationId);
  if (sequence < 0n) return null;
  const row = (
    await client.query<SnapshotRow>(readSnapshot.sql, [route, catalogueId, generationId, sequence.toString()])
  ).rows[0];
  return row ? snapshotFromRow(row) : null;
}

/** Reads only the generation head and its matching root tuple; it never enumerates sources. */
export async function readHostedVersionHead(
  client: AccessClient,
  catalogueId: string,
  generationId: string,
): Promise<HostedVersionSnapshot | null> {
  const route = routeForOwner(catalogueId, generationId);
  const row = (await client.query<SnapshotRow>(readHead.sql, [route, catalogueId, generationId])).rows[0];
  return row ? snapshotFromRow(row) : null;
}

/** One equality-prefix predecessor query, pinned to the immutable snapshot selected by the core port. */
async function readHostedVersionSequenceNode<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  indexKind: HostedVersionIndexKind,
  nodeId: string,
): Promise<VersionedOutlineSequenceNode<Value> | null> {
  checkSnapshot(snapshot);
  checkOwnedId(snapshot.route, nodeId);
  const row = (
    await client.query<NodeRow>(readNode.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      indexKind,
      nodeId,
      snapshot.sequence.toString(),
    ])
  ).rows[0];
  if (!row || row.is_deleted) return null;
  const state = decodeValue<PersistedSequenceNode<Value>>(row.node_state);
  const storedValue = state.value;
  assertHostedVersionIdentity(snapshot.catalogueId, row, storedValue);
  return {
    ...state,
    id: row.node_id,
    treeParentId: row.tree_parent_id,
    subtreeHeight: row.subtree_height ?? state.subtreeHeight ?? subtreeHeightOf(storedValue),
    maximumSubtreeHeight: row.maximum_subtree_height ?? state.maximumSubtreeHeight ?? null,
    maximumSubtreeOccurrenceId: row.maximum_subtree_occurrence_id ?? state.maximumSubtreeOccurrenceId ?? null,
  };
}

/** Reads a deduplicated temporal frontier for one exact Book index and selected snapshot. */
async function readHostedVersionSequenceNodes<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  indexKind: HostedVersionIndexKind,
  nodeIds: readonly string[],
): Promise<ReadonlyMap<string, VersionedOutlineSequenceNode<Value> | null>> {
  checkSnapshot(snapshot);
  const selectedIds = [...new Set(nodeIds)];
  for (const nodeId of selectedIds) checkOwnedId(snapshot.route, nodeId);
  if (selectedIds.length === 0) return new Map();
  const rows = (
    await client.query<NodeRow>(readNodes.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      indexKind,
      selectedIds,
      snapshot.sequence.toString(),
    ])
  ).rows;
  const nodes = new Map<string, VersionedOutlineSequenceNode<Value> | null>();
  for (const id of selectedIds) nodes.set(id, null);
  for (const row of rows) {
    if (row.is_deleted) continue;
    const state = decodeValue<PersistedSequenceNode<Value>>(row.node_state);
    const storedValue = state.value;
    assertHostedVersionIdentity(snapshot.catalogueId, row, storedValue);
    nodes.set(row.node_id, {
      ...state,
      id: row.node_id,
      treeParentId: row.tree_parent_id,
      subtreeHeight: row.subtree_height ?? state.subtreeHeight ?? subtreeHeightOf(storedValue),
      maximumSubtreeHeight: row.maximum_subtree_height ?? state.maximumSubtreeHeight ?? null,
      maximumSubtreeOccurrenceId: row.maximum_subtree_occurrence_id ?? state.maximumSubtreeOccurrenceId ?? null,
    });
  }
  return nodes;
}

/** Creates an immutable page reader with one cache and a native batch seam for each selected index. */
export function createHostedVersionSequenceReadAccess<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  indexKind: HostedVersionIndexKind,
): VersionedOutlineSequenceReadAccess<Value> {
  checkSnapshot(snapshot);
  const boundSnapshot = Object.freeze({ ...snapshot });
  return createVersionedOutlineSequenceReadAccess<Value>(
    (id) => readHostedVersionSequenceNode<Value>(client, boundSnapshot, indexKind, id),
    (ids) => readHostedVersionSequenceNodes<Value>(client, boundSnapshot, indexKind, ids),
  );
}

/** Product containment state is read independently from index-tree node state. */
export async function readHostedVersionOccurrence<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  occurrenceId: string,
): Promise<HostedVersionOccurrenceValue<Value> | null> {
  checkSnapshot(snapshot);
  checkOwnedId(snapshot.route, occurrenceId);
  const row = (
    await client.query<OccurrenceRow>(readOccurrence.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      occurrenceId,
      snapshot.sequence.toString(),
    ])
  ).rows[0];
  if (!row || row.is_deleted) return null;
  const value = decodeValue<Value>(row.occurrence_state);
  assertHostedVersionIdentity(snapshot.catalogueId, row, value);
  return {
    occurrenceId: row.occurrence_id,
    parentOccurrenceId: row.parent_occurrence_id,
    subtreeSize: BigInt(row.subtree_size),
    value: withStoredSubtreeHeight(value, row.subtree_height),
    sequence: BigInt(row.sequence),
  };
}

/** Reads the selected temporal occurrence rows for one bounded product page. */
export async function readHostedVersionOccurrences<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  occurrenceIds: readonly string[],
): Promise<ReadonlyMap<string, HostedVersionOccurrenceValue<Value>>> {
  checkSnapshot(snapshot);
  const selectedIds = [...new Set(occurrenceIds)];
  for (const occurrenceId of selectedIds) checkOwnedId(snapshot.route, occurrenceId);
  if (selectedIds.length === 0) return new Map();
  const rows = (
    await client.query<OccurrenceRow>(readOccurrences.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      selectedIds,
      snapshot.sequence.toString(),
    ])
  ).rows;
  const occurrences = new Map<string, HostedVersionOccurrenceValue<Value>>();
  for (const row of rows) {
    if (row.is_deleted) continue;
    const value = decodeValue<Value>(row.occurrence_state);
    assertHostedVersionIdentity(snapshot.catalogueId, row, value);
    occurrences.set(row.occurrence_id, {
      occurrenceId: row.occurrence_id,
      parentOccurrenceId: row.parent_occurrence_id,
      subtreeSize: BigInt(row.subtree_size),
      value: withStoredSubtreeHeight(value, row.subtree_height),
      sequence: BigInt(row.sequence),
    });
  }
  return occurrences;
}

/** Finds the last root row for one exact sibling parent at or before the snapshot. */
export async function readHostedVersionSiblingRoot(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  parentOccurrenceId: string | null,
): Promise<HostedVersionSiblingRoot | null> {
  checkSnapshot(snapshot);
  checkOwnedId(snapshot.route, parentOccurrenceId);
  const row = (
    await client.query<SiblingRootRow>(readSiblingRoot.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      parentOccurrenceId === null,
      parentOccurrenceId ?? ROOT_KEY,
      snapshot.sequence.toString(),
    ])
  ).rows[0];
  return row
    ? { parentOccurrenceId: row.parent_id, rootNodeId: row.root_node_id, sequence: BigInt(row.sequence) }
    : null;
}

/** Reads the latest temporal root for each distinct parent in one bounded product page. */
export async function readHostedVersionSiblingRoots(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  parentOccurrenceIds: readonly (string | null)[],
): Promise<ReadonlyMap<string | null, HostedVersionSiblingRoot>> {
  checkSnapshot(snapshot);
  const selectedParents = [...new Set(parentOccurrenceIds)];
  for (const parentOccurrenceId of selectedParents) checkOwnedId(snapshot.route, parentOccurrenceId);
  if (selectedParents.length === 0) return new Map();
  const rows = (
    await client.query<SiblingRootRow>(readSiblingRoots.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      selectedParents,
      ROOT_KEY,
      snapshot.sequence.toString(),
    ])
  ).rows;
  const roots = new Map<string | null, HostedVersionSiblingRoot>();
  for (const row of rows)
    roots.set(row.parent_id, {
      parentOccurrenceId: row.parent_id,
      rootNodeId: row.root_node_id,
      sequence: BigInt(row.sequence),
    });
  return roots;
}

/** Indexed fallback for a selected legacy sibling set whose AVL maximum is not retained yet. */
export async function readHostedVersionMaximumChildSubtreeHeight(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
  parentOccurrenceId: string | null,
  excludedOccurrenceIds: readonly string[] = [],
): Promise<Readonly<{ occurrenceId: string; subtreeHeight: number }> | null> {
  checkSnapshot(snapshot);
  checkOwnedId(snapshot.route, parentOccurrenceId);
  const row = (
    await client.query<ChildDepthRow>(readChildDepth.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      parentOccurrenceId,
      snapshot.sequence.toString(),
      excludedOccurrenceIds,
    ])
  ).rows[0];
  return row ? { occurrenceId: row.occurrence_id, subtreeHeight: row.subtree_height } : null;
}

/** Creates the producer's snapshot reader and final-per-ID node overlays for all three Book indexes. */
export function createHostedVersionWrite<Value extends object>(
  client: AccessClient,
  snapshot: HostedVersionSnapshot,
): HostedVersionWrite<Value> {
  checkSnapshot(snapshot);
  const boundSnapshot = Object.freeze({ ...snapshot });
  const write: HostedVersionWrite<Value> = Object.freeze({
    snapshot: boundSnapshot,
    sequence: boundSnapshot.sequence + 1n,
  });
  const sequences = new Map<HostedVersionIndexKind, SequenceWriteSet<Value>>();
  for (const indexKind of HOSTED_VERSION_INDEX_KINDS)
    sequences.set(
      indexKind,
      createVersionedOutlineSequenceReadWriteSet<Value>(
        (id) => readHostedVersionSequenceNode<Value>(client, boundSnapshot, indexKind, id),
        (ids) => readHostedVersionSequenceNodes<Value>(client, boundSnapshot, indexKind, ids),
      ),
    );
  overlays.set(write, {
    sequences,
    occurrences: new Map(),
    siblingRoots: new Map(),
    roots: {
      preorderRootId: snapshot.preorderRootId,
      chapterRootId: snapshot.chapterRootId,
      placementCount: snapshot.placementCount,
      chapterCount: snapshot.chapterCount,
    },
  } satisfies Overlay<Value>);
  return write;
}

/** Return the producer-owned write set for one sibling, preorder, or chapter forest. */
export function hostedVersionSequence<Value extends object>(
  write: HostedVersionWrite<Value>,
  indexKind: HostedVersionIndexKind,
): VersionedOutlineSequenceReadWriteSet<Value> {
  return overlayFor<Value>(write).sequences.get(indexKind)!;
}

/** Stage final Book containment state; removed occurrences retain only a tombstone in this sequence. */
export function stageHostedVersionOccurrence<Value extends object>(
  write: HostedVersionWrite<Value>,
  occurrenceId: string,
  value: HostedVersionOccurrenceState<Value> | null,
): void {
  const { snapshot } = write;
  checkOwnedId(snapshot.route, occurrenceId);
  if (value) {
    checkOwnedId(snapshot.route, value.parentOccurrenceId);
    if (value.subtreeSize < 1n) throw new InvalidHostedVersionIdentityError();
  }
  overlayFor(write).occurrences.set(occurrenceId, {
    occurrenceId,
    parentOccurrenceId: value?.parentOccurrenceId ?? null,
    subtreeSize: value?.subtreeSize ?? 0n,
    subtreeHeight: value === null ? null : subtreeHeightOf(value.value),
    value: value === null ? null : value.value,
  });
}

/** Stage the final sibling root for a product parent, including an explicit empty root. */
export function stageHostedVersionSiblingRoot<Value extends object>(
  write: HostedVersionWrite<Value>,
  parentOccurrenceId: string | null,
  rootNodeId: string | null,
): void {
  const { snapshot } = write;
  checkOwnedId(snapshot.route, parentOccurrenceId);
  checkOwnedId(snapshot.route, rootNodeId);
  const parentIsNull = parentOccurrenceId === null;
  const parentKey = parentOccurrenceId ?? ROOT_KEY;
  overlayFor(write).siblingRoots.set(parentIsNull ? 'root' : parentKey, {
    parentOccurrenceId,
    parentIsNull,
    parentKey,
    rootNodeId,
  });
}

/** Carry forward untouched index roots while replacing the new snapshot tuple. */
export function stageHostedVersionSnapshotRoots<Value extends object>(
  write: HostedVersionWrite<Value>,
  roots: HostedVersionSnapshotRoots,
): void {
  const { snapshot } = write;
  checkOwnedId(snapshot.route, roots.preorderRootId);
  checkOwnedId(snapshot.route, roots.chapterRootId);
  if (roots.placementCount < 0n || roots.chapterCount < 0n || roots.chapterCount > roots.placementCount)
    throw new InvalidHostedVersionIdentityError();
  overlayFor(write).roots = roots;
}

/**
 * Atomically advances the one generation head fence and appends each producer overlay's final node per ID.
 * Callers provide their normal owner transaction; a failed insert rolls the fence back with the statement.
 */
export async function commitHostedVersionWrite<Value extends object>(
  client: AccessClient,
  write: HostedVersionWrite<Value>,
): Promise<HostedVersionSnapshot> {
  const overlay = overlayFor(write);
  const { snapshot } = write;
  checkSnapshot(snapshot);
  // Check only payloads written by this overlay. Moves and rotations must carry the same
  // exact pin into every changed index, including writes with no occurrence-state change.
  // Offsets let the database verify structural copies against the same physical keys at
  // the selected sequence without duplicating payloads or re-reading the whole overlay.
  type Binding = HostedVersionBinding & { nodeOffsets: number[]; occurrenceOffset?: number };
  const bindings = new Map<string, Binding>();
  const bind = (id: string, value: unknown) => {
    const binding = hostedVersionBinding(snapshot.catalogueId, value);
    const previous = bindings.get(id);
    if (
      previous &&
      (binding.kind !== previous.kind ||
        (binding.target === null || previous.target === null
          ? binding.target !== previous.target
          : !sameHostedTarget(binding.target, previous.target)))
    ) {
      throw new InvalidHostedVersionIdentityError();
    }
    if (previous) return previous;
    const entry: Binding = { ...binding, nodeOffsets: [] };
    bindings.set(id, entry);
    return entry;
  };
  let nodeOffset = 0;
  const nodeRows = [...overlay.sequences].flatMap(([indexKind, sequence]) =>
    [...sequence.nodeWrites.values()].map((node) => {
      const {
        id: nodeId,
        treeParentId,
        subtreeHeight,
        maximumSubtreeHeight,
        maximumSubtreeOccurrenceId,
        ...state
      } = node;
      bind(nodeId, node.value).nodeOffsets.push(nodeOffset++);
      return {
        index_kind: indexKind,
        node_id: nodeId,
        tree_parent_id: treeParentId,
        node_state: encodeValue(state),
        is_deleted: false,
        subtree_height: subtreeHeight ?? subtreeHeightOf(node.value),
        maximum_subtree_height: maximumSubtreeHeight ?? null,
        maximum_subtree_occurrence_id: maximumSubtreeOccurrenceId ?? null,
      };
    }),
  );
  const occurrenceRows = [...overlay.occurrences.values()].map((row, offset) => {
    if (row.value !== null) bind(row.occurrenceId, row.value).occurrenceOffset = offset;
    return {
      occurrence_id: row.occurrenceId,
      parent_occurrence_id: row.parentOccurrenceId,
      subtree_size: row.subtreeSize.toString(),
      subtree_height: row.subtreeHeight,
      occurrence_state: row.value === null ? null : encodeValue(row.value),
      is_deleted: row.value === null,
    };
  });
  const identityRows = [...bindings].map(([occurrence_id, { kind, target, nodeOffsets, occurrenceOffset }]) => ({
    occurrence_id,
    kind,
    ...hostedSourceColumns(target),
    revision_id: target?.revisionId ?? null,
    sha256: target?.sha256 ?? null,
    ...(target && 'documentId' in target && snapshot.sequence > 0n
      ? { node_offsets: nodeOffsets, occurrence_offset: occurrenceOffset }
      : {}),
  }));
  const siblingRootRows = [...overlay.siblingRoots.values()].map((row) => ({
    parent_id: row.parentOccurrenceId,
    parent_is_null: row.parentIsNull,
    parent_key: row.parentKey,
    root_node_id: row.rootNodeId,
  }));
  const row = (
    await client.query<{ sequence: string | null }>(commitVersion.sql, [
      snapshot.route,
      snapshot.catalogueId,
      snapshot.generationId,
      write.sequence.toString(),
      snapshot.sequence.toString(),
      JSON.stringify(nodeRows),
      JSON.stringify(occurrenceRows),
      JSON.stringify(siblingRootRows),
      overlay.roots.preorderRootId,
      overlay.roots.chapterRootId,
      overlay.roots.placementCount.toString(),
      overlay.roots.chapterCount.toString(),
      JSON.stringify(identityRows),
    ])
  ).rows[0];
  if (!row) throw new HostedVersionHeadChangedError();
  if (row.sequence === null) throw new InvalidHostedVersionIdentityError();
  return Object.freeze({ ...snapshot, ...overlay.roots, sequence: BigInt(row.sequence) });
}
