import { afterEach, expect, setDefaultTimeout, test } from 'bun:test';
import {
  insertVersionedOutlineSequenceNode,
  rankVersionedOutlineSequenceNode,
  spliceVersionedOutlineSequence,
} from '../../src/content/versioned-outline-sequence.ts';
import type { VersionedOutlineSequenceReadWriteSet } from '../../src/content/versioned-outline-sequence.ts';
import type { HostedPostTarget } from '../../src/content/hosted-chapters-model.ts';
import { routeOf } from '../../src/route/route.ts';
import { HostedVersionHeadChangedError, type HostedVersionSnapshot } from '../../src/content/hosted-version-model.ts';
import {
  commitHostedVersionWrite,
  createHostedVersionGeneration,
  createHostedVersionSequenceReadAccess,
  createHostedVersionWrite,
  hostedVersionSequence,
  readHostedVersionHead,
  readHostedVersionOccurrence,
  readHostedVersionOccurrences,
  readHostedVersionSiblingRoot,
  readHostedVersionSnapshot,
  stageHostedVersionOccurrence,
  stageHostedVersionSiblingRoot,
  stageHostedVersionSnapshotRoots,
  type HostedVersionWrite,
} from '../../src/content/hosted-version-store.ts';
import createGeneration from '../../src/content/hosted-version-create-generation.sql';
import commitVersion from '../../src/content/hosted-version-commit.sql';
import readHead from '../../src/content/hosted-version-read-head.sql';
import readNode from '../../src/content/hosted-version-read-node.sql';
import readNodes from '../../src/content/hosted-version-read-nodes.sql';
import readOccurrence from '../../src/content/hosted-version-read-occurrence.sql';
import readOccurrences from '../../src/content/hosted-version-read-occurrences.sql';
import readSiblingRoot from '../../src/content/hosted-version-read-sibling-root.sql';
import readSnapshot from '../../src/content/hosted-version-read-snapshot.sql';
import { explainPlanEntries, walkPlanTree } from '../support/growth-plan-walk.ts';
import { hostedChaptersFixture } from './support/hosted-chapters-fixture.ts';
import { observeSql, type SqlObserver } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let activeObserver: SqlObserver | undefined;
let closeFixture: (() => Promise<void>) | undefined;
afterEach(async () => {
  await activeObserver?.close();
  activeObserver = undefined;
  await closeFixture?.();
  closeFixture = undefined;
});

type BookNodeValue = Readonly<{ label: string; count: bigint }> &
  (Readonly<{ kind: 'part'; target?: never }> | Readonly<{ kind: 'chapter'; target: HostedPostTarget }>);
type BookWrite = HostedVersionWrite<BookNodeValue>;

test('keeps private generation writes separate from the selected Book draft', async () => {
  const fixture = await hostedChaptersFixture();
  closeFixture = fixture.close;
  const { native } = fixture;
  const target = fixture.target(await native.thread());
  const chapterId = fixture.newOccurrenceId();
  const partId = fixture.newOccurrenceId();
  const selectedDraft = await native.command('/v1/hostedCatalogues', {
    postId: fixture.catalogueId,
    threadId: fixture.threadId,
    placements: [
      { occurrenceId: chapterId, parentId: null, position: 0, title: 'First', kind: 'chapter', target },
      { occurrenceId: partId, parentId: null, position: 1, title: 'Second', kind: 'part' },
    ],
  });
  const path = `/v1/hostedCatalogues/${fixture.catalogueId}`;
  const selectedBefore = await native.call('GET', `${path}/children?kind=structure`);
  expect(selectedBefore.status).toBe(200);
  expect(selectedBefore.value.items[0]).toMatchObject({ kind: 'chapter', target });
  expect(selectedBefore.value.items[1]).toMatchObject({ kind: 'part' });
  expect(selectedBefore.value.items.map((item: { occurrenceId: string }) => item.occurrenceId)).toEqual([
    chapterId,
    partId,
  ]);
  const route = routeOf(fixture.catalogueId)!;
  const oldCatalogue = (
    await native.pool.query<{ head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2`,
      [route, fixture.catalogueId],
    )
  ).rows[0]!;

  // The public create and read also use the version store. Measure only the private generations below.
  const observer = observeSql(native.pool);
  activeObserver = observer;
  const draftId = fixture.newOccurrenceId();
  const candidateId = fixture.newOccurrenceId();
  let draft = await createHostedVersionGeneration(native.pool, fixture.catalogueId, draftId, 'draft');
  let candidate = await createHostedVersionGeneration(native.pool, fixture.catalogueId, candidateId, 'candidate');
  expect(draft).toMatchObject({ sequence: 0n, generationKind: 'draft' });
  expect(candidate).toMatchObject({ sequence: 0n, generationKind: 'candidate' });

  const sequenceContexts: BookWrite[] = [];
  const writeFor = (snapshot: HostedVersionSnapshot) => {
    const write = createHostedVersionWrite<BookNodeValue>(native.pool, snapshot);
    sequenceContexts.push(write);
    return write;
  };
  const sequence = (
    write: BookWrite,
    index: 'sibling' | 'preorder' | 'chapter',
  ): VersionedOutlineSequenceReadWriteSet<BookNodeValue> => hostedVersionSequence(write, index);
  const nodeAt = async (snapshot: HostedVersionSnapshot, id: string, index: 'sibling' | 'preorder' | 'chapter') =>
    sequence(writeFor(snapshot), index).readNode(id);

  const logical = { occurrences: 0, siblingRoots: 0, snapshots: 0, heads: 0 };
  const occurrenceAt = (snapshot: HostedVersionSnapshot, id: string) => {
    logical.occurrences++;
    return readHostedVersionOccurrence<BookNodeValue>(native.pool, snapshot, id);
  };
  const siblingRootAt = (snapshot: HostedVersionSnapshot, parentId: string | null) => {
    logical.siblingRoots++;
    return readHostedVersionSiblingRoot(native.pool, snapshot, parentId);
  };
  const snapshotAt = (id: string, sequence: bigint) => {
    logical.snapshots++;
    return readHostedVersionSnapshot(native.pool, fixture.catalogueId, id, sequence);
  };
  const headAt = (id: string) => {
    logical.heads++;
    return readHostedVersionHead(native.pool, fixture.catalogueId, id);
  };

  const firstWrite = writeFor(draft);
  const siblingSet = sequence(firstWrite, 'sibling');
  const topRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(siblingSet, null, 0n, partId, {
    kind: 'part',
    label: 'second',
    count: 2n,
  });
  const childRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(
    siblingSet,
    null,
    0n,
    chapterId,
    { kind: 'chapter', target, label: 'superseded', count: 3n },
    1n,
  );
  const stagedChild = (await siblingSet.readNode(chapterId))!;
  siblingSet.writeNode({
    ...stagedChild,
    value: { kind: 'chapter', target, label: 'first', count: 9_007_199_254_740_995n },
  });
  const preorderSet = sequence(firstWrite, 'preorder');
  let preorderRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(
    preorderSet,
    null,
    0n,
    partId,
    {
      kind: 'part',
      label: 'preorder second',
      count: 1n,
    },
    0n,
  );
  preorderRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(
    preorderSet,
    preorderRoot,
    1n,
    chapterId,
    {
      kind: 'chapter',
      target,
      label: 'preorder first',
      count: 1n,
    },
    1n,
  );
  const chapterRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(
    sequence(firstWrite, 'chapter'),
    null,
    0n,
    chapterId,
    { kind: 'chapter', target, label: 'chapter-only index', count: 7n },
    1n,
  );
  stageHostedVersionOccurrence<BookNodeValue>(firstWrite, chapterId, {
    parentOccurrenceId: partId,
    subtreeSize: 1n,
    value: { kind: 'chapter', target, label: 'final first', count: 2n },
  });
  stageHostedVersionSiblingRoot(firstWrite, null, topRoot);
  stageHostedVersionSiblingRoot(firstWrite, partId, childRoot);
  stageHostedVersionSnapshotRoots(firstWrite, {
    preorderRootId: preorderRoot,
    chapterRootId: chapterRoot,
    placementCount: 2n,
    chapterCount: 1n,
  });
  draft = await commitHostedVersionWrite(native.pool, firstWrite);
  expect(draft.sequence).toBe(1n);

  const snapshotOne = await snapshotAt(draftId, 1n);
  expect(snapshotOne).not.toBeNull();
  const firstNode = await nodeAt(snapshotOne!, chapterId, 'sibling');
  expect(firstNode).toMatchObject({ id: chapterId, treeParentId: null, chapterWeight: 1n });
  expect(firstNode?.value).toEqual({ kind: 'chapter', target, label: 'first', count: 9_007_199_254_740_995n });
  expect((await nodeAt(snapshotOne!, chapterId, 'chapter'))?.value).toEqual({
    kind: 'chapter',
    target,
    label: 'chapter-only index',
    count: 7n,
  });
  expect((await occurrenceAt(snapshotOne!, chapterId))?.parentOccurrenceId).toBe(partId);
  expect((await siblingRootAt(snapshotOne!, partId))?.rootNodeId).toBe(chapterId);

  const secondWrite = writeFor(snapshotOne!);
  const previousChild = (await sequence(secondWrite, 'sibling').readNode(chapterId))!;
  sequence(secondWrite, 'sibling').writeNode({
    ...previousChild,
    value: { kind: 'chapter', target, label: 'updated', count: 11n },
  });
  stageHostedVersionOccurrence<BookNodeValue>(secondWrite, chapterId, {
    parentOccurrenceId: null,
    subtreeSize: 1n,
    value: { kind: 'chapter', target, label: 'updated first', count: 3n },
  });
  draft = await commitHostedVersionWrite(native.pool, secondWrite);
  const exactTwo = await snapshotAt(draftId, 2n);
  expect(exactTwo).not.toBeNull();
  expect((await nodeAt(exactTwo!, chapterId, 'sibling'))?.value).toEqual({
    kind: 'chapter',
    target,
    label: 'updated',
    count: 11n,
  });
  expect((await occurrenceAt(exactTwo!, chapterId))?.parentOccurrenceId).toBeNull();
  expect((await occurrenceAt(snapshotOne!, chapterId))?.parentOccurrenceId).toBe(partId);

  const removalWrite = writeFor(exactTwo!);
  const oldChildRoot = (await siblingRootAt(exactTwo!, partId))?.rootNodeId ?? null;
  const siblingRemoval = await spliceVersionedOutlineSequence(
    sequence(removalWrite, 'sibling'),
    oldChildRoot,
    0n,
    1n,
    null,
  );
  const preorderRemoval = await spliceVersionedOutlineSequence(
    sequence(removalWrite, 'preorder'),
    exactTwo!.preorderRootId,
    1n,
    1n,
    null,
  );
  stageHostedVersionOccurrence<BookNodeValue>(removalWrite, chapterId, null);
  stageHostedVersionSiblingRoot(removalWrite, partId, siblingRemoval.rootId);
  stageHostedVersionSnapshotRoots(removalWrite, {
    preorderRootId: preorderRemoval.rootId,
    chapterRootId: null,
    placementCount: 1n,
    chapterCount: 0n,
  });
  draft = await commitHostedVersionWrite(native.pool, removalWrite);
  const exactThree = await snapshotAt(draftId, 3n);
  expect(exactThree).not.toBeNull();
  expect(await occurrenceAt(exactThree!, chapterId)).toBeNull();
  expect((await occurrenceAt(exactTwo!, chapterId))?.value).toEqual({
    kind: 'chapter',
    target,
    label: 'updated first',
    count: 3n,
  });
  expect((await nodeAt(snapshotOne!, chapterId, 'sibling'))?.value).toEqual({
    kind: 'chapter',
    target,
    label: 'first',
    count: 9_007_199_254_740_995n,
  });
  expect((await nodeAt(exactTwo!, chapterId, 'sibling'))?.value).toEqual({
    kind: 'chapter',
    target,
    label: 'updated',
    count: 11n,
  });
  expect((await siblingRootAt(exactThree!, partId))?.rootNodeId).toBeNull();
  const currentMembership = writeFor(exactThree!);
  expect(
    await rankVersionedOutlineSequenceNode(
      sequence(currentMembership, 'preorder'),
      exactThree!.preorderRootId,
      chapterId,
    ),
  ).toBeNull();
  expect(
    await rankVersionedOutlineSequenceNode(
      sequence(writeFor(exactTwo!), 'preorder'),
      exactTwo!.preorderRootId,
      chapterId,
    ),
  ).toBe(1n);

  const candidateWrite = writeFor(candidate);
  const candidateRoot = await insertVersionedOutlineSequenceNode<BookNodeValue>(
    sequence(candidateWrite, 'sibling'),
    null,
    0n,
    partId,
    { kind: 'part', label: 'private candidate', count: 99n },
  );
  stageHostedVersionOccurrence<BookNodeValue>(candidateWrite, partId, {
    parentOccurrenceId: null,
    subtreeSize: 1n,
    value: { kind: 'part', label: 'candidate-only', count: 99n },
  });
  stageHostedVersionSiblingRoot(candidateWrite, null, candidateRoot);
  stageHostedVersionSnapshotRoots(candidateWrite, {
    preorderRootId: candidateRoot,
    chapterRootId: null,
    placementCount: 1n,
    chapterCount: 0n,
  });
  candidate = await commitHostedVersionWrite(native.pool, candidateWrite);
  expect((await nodeAt(candidate, partId, 'sibling'))?.value).toEqual({
    kind: 'part',
    label: 'private candidate',
    count: 99n,
  });
  expect((await nodeAt(exactThree!, partId, 'sibling'))?.value).toEqual({
    kind: 'part',
    label: 'second',
    count: 2n,
  });
  expect((await occurrenceAt(candidate, partId))?.value).toEqual({
    kind: 'part',
    label: 'candidate-only',
    count: 99n,
  });
  expect((await headAt(draftId))?.sequence).toBe(3n);
  expect((await headAt(candidateId))?.sequence).toBe(1n);

  // Competing writes from an older sequence cannot backdate into the newer head.
  const staleWrite = writeFor(snapshotOne!);
  await expect(commitHostedVersionWrite(native.pool, staleWrite)).rejects.toBeInstanceOf(HostedVersionHeadChangedError);

  const sequenceWork = sequenceContexts.flatMap((write) =>
    (['sibling', 'preorder', 'chapter'] as const).map((index) => sequence(write, index).work()),
  );
  const logicalNodeReadCalls = sequenceWork.reduce((total, work) => total + work.nodeReadCalls, 0);
  const logicalSnapshotProbes = sequenceWork.reduce((total, work) => total + work.snapshotProbeCount, 0);
  // The sequence counts each probed ID, including absent nodes, even when one query reads a whole frontier.
  const nodeBatches = observer.records.filter((record) => record.statement === readNodes.sql);
  const batchedProbes = nodeBatches.reduce((count, { parameters }) => {
    const ids = parameters[4];
    if (!Array.isArray(ids)) throw new Error('Expected selected node IDs in the fifth SQL parameter');
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    return count + ids.length;
  }, 0);
  expect(batchedProbes).toBeGreaterThan(0);
  const physical = {
    nodeProbes: observer.records.filter((record) => record.statement === readNode.sql).length + batchedProbes,
    occurrenceStatements: observer.records.filter((record) => record.statement === readOccurrence.sql).length,
    siblingRootStatements: observer.records.filter((record) => record.statement === readSiblingRoot.sql).length,
    snapshotStatements: observer.records.filter((record) => record.statement === readSnapshot.sql).length,
    headStatements: observer.records.filter((record) => record.statement === readHead.sql).length,
  };
  expect(physical.nodeProbes).toBe(logicalSnapshotProbes);
  expect(logicalNodeReadCalls).toBeGreaterThanOrEqual(physical.nodeProbes);
  expect(physical.occurrenceStatements).toBe(logical.occurrences);
  expect(physical.siblingRootStatements).toBe(logical.siblingRoots);
  expect(physical.snapshotStatements).toBe(logical.snapshots);
  expect(physical.headStatements).toBe(logical.heads);
  expect(observer.records.filter((record) => record.statement === createGeneration.sql)).toHaveLength(2);
  const commits = observer.records.filter((record) => record.statement === commitVersion.sql);
  expect(commits).toHaveLength(5);
  const bindingJson = commits[0]!.parameters[12];
  if (typeof bindingJson !== 'string') throw new Error('Expected permanent occurrence bindings in the commit');
  const bindings: unknown = JSON.parse(bindingJson);
  if (!Array.isArray(bindings)) throw new Error('Expected a list of permanent occurrence bindings');
  expect(bindings).toHaveLength(2);
  expect(bindings).toContainEqual({
    occurrence_id: partId,
    kind: 'part',
    thread_id: null,
    post_id: null,
    document_id: null,
    revision_id: null,
    sha256: null,
  });
  expect(bindings).toContainEqual({
    occurrence_id: chapterId,
    kind: 'chapter',
    thread_id: target.threadId,
    post_id: target.postId,
    document_id: null,
    revision_id: target.revisionId,
    sha256: target.sha256,
  });

  const storeSql = new Set<string>([
    createGeneration.sql,
    commitVersion.sql,
    readHead.sql,
    readNode.sql,
    readNodes.sql,
    readOccurrence.sql,
    readSiblingRoot.sql,
    readSnapshot.sql,
  ]);
  const storeReads = observer.records.filter((record) => storeSql.has(record.statement));
  expect(storeReads).toHaveLength(observer.records.length);
  expect(
    storeReads.every((record) =>
      /content\.hosted_(tree_generation|tree_snapshot_version|order_node_version|occurrence_state_version|sibling_root_version)/.test(
        record.statement,
      ),
    ),
  ).toBe(true);
  expect(storeReads.some((record) => /content\.(post|thread)/.test(record.statement))).toBe(false);

  // The draft has two chapter versions and a later removal. Only the candidate
  // has an occurrence row for the Part, though the draft has both sibling nodes.
  const repeated = [chapterId, partId, chapterId];
  const start = observer.records.length;
  const siblings = createHostedVersionSequenceReadAccess<BookNodeValue>(native.pool, exactTwo!, 'sibling');
  const nodes = await siblings.readNodes(repeated);
  const occurrences = await readHostedVersionOccurrences<BookNodeValue>(native.pool, exactTwo!, repeated);
  expect(nodes.get(chapterId)?.value.label).toBe('updated');
  expect(nodes.get(partId)?.value.label).toBe('second');
  expect([...occurrences.keys()]).toEqual([chapterId]);
  expect(occurrences.get(chapterId)?.sequence).toBe(2n);
  const batches = observer.records.slice(start);
  expect(batches.map(({ statement }) => statement)).toEqual([readNodes.sql, readOccurrences.sql]);
  expect((await readHostedVersionOccurrences(native.pool, exactThree!, repeated)).size).toBe(0);

  // A global deduplication of history returns the same answers. Require an
  // independent stop per distinct key, including the missing occurrence.
  for (const { statement, parameters } of batches) {
    const result = await native.pool.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${statement}`, [...parameters]);
    const { plan } = explainPlanEntries(result.rows[0]!['QUERY PLAN'])[0]!;
    const stop = [...walkPlanTree(plan)].find(({ node }) => node['Node Type'] === 'Limit');
    expect(stop?.node['Actual Loops']).toBe(2);
    expect(Number(stop?.node['Actual Rows'])).toBeLessThanOrEqual(1);
  }

  const selectedAfter = await native.call('GET', `${path}/children?kind=structure`);
  expect(selectedAfter.status).toBe(200);
  expect(selectedAfter.value).toEqual(selectedBefore.value);
  const currentCatalogue = (
    await native.pool.query<{ head_revision_id: string; publication_id: string | null }>(
      `SELECT head_revision_id,publication_id FROM content.hosted_catalogue WHERE route=$1 AND catalogue_id=$2`,
      [route, fixture.catalogueId],
    )
  ).rows[0]!;
  expect(currentCatalogue).toEqual(oldCatalogue);
  expect(selectedDraft.revisionId).toBe(oldCatalogue.head_revision_id);
});
