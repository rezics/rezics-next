import type { Pool } from 'pg';
import type { HostedPlacement } from '../../../src/content/hosted-chapters-model.ts';
import { ensureHostedOccurrenceIdentities } from '../../../src/content/hosted-chapters-store.ts';
import type { HostedVersionPointValue } from '../../../src/content/hosted-version-draft-write.ts';
import {
  materializedDepth,
  stageHostedVersionMaterializedNodes,
  stageHostedVersionMaterializedOccurrences,
  stageHostedVersionMaterializedSiblingRoots,
  type HostedVersionMaterializedNode,
} from '../../../src/content/hosted-version-materialization.ts';
import type { HostedVersionIndexKind } from '../../../src/content/hosted-version-model.ts';
import { commitHostedVersionRevision } from '../../../src/content/hosted-version-revision.ts';
import {
  commitHostedVersionWrite,
  createHostedVersionGeneration,
  createHostedVersionWrite,
  stageHostedVersionSnapshotRoots,
} from '../../../src/content/hosted-version-store.ts';
import { newId, routeOf } from '../../../src/route/route.ts';

type Node = HostedVersionMaterializedNode<HostedVersionPointValue>;

/** Seed this witness's existing ordered draft outside measurement. Publication, authority and readers stay native HTTP. */
export async function seedHostedSerialDraft(
  pool: Pool,
  catalogueId: string,
  expectedDraftRevisionId: string,
  placements: readonly HostedPlacement[],
): Promise<string> {
  const route = routeOf(catalogueId);
  const [root, part, nested, ...otherChapters] = placements;
  if (
    route === null ||
    root?.kind !== 'part' ||
    root.parentId !== null ||
    part?.kind !== 'part' ||
    part.parentId !== root.occurrenceId ||
    nested?.kind !== 'chapter' ||
    nested.parentId !== part.occurrenceId ||
    otherChapters.some(
      (chapter) => chapter.kind !== 'chapter' || (chapter.parentId !== null && chapter.parentId !== part.occurrenceId),
    )
  )
    throw new Error('The serial fixture requires one two-level part with chapters under it or at the root');

  const rootChapters = otherChapters.filter((chapter) => chapter.parentId === null);
  const nestedChapters = [nested, ...otherChapters.filter((chapter) => chapter.parentId !== null)];
  const preorder = [root, part, ...nestedChapters, ...rootChapters];
  for (const siblings of [[root, ...rootChapters], [part], nestedChapters]) {
    if (siblings.some((item, position) => item.position !== position))
      throw new Error('The serial fixture requires dense ordered siblings');
  }

  const occurrences = preorder.map((placement) => {
    const subtreeHeight = placement === root ? 2 : placement === part ? 1 : 0;
    const subtreeSize = placement.kind === 'part' ? nestedChapters.length + subtreeHeight : 1;
    const chapterCount = placement.kind === 'part' ? nestedChapters.length : 1;
    return {
      occurrenceId: placement.occurrenceId,
      state: {
        parentOccurrenceId: placement.parentId,
        subtreeSize: BigInt(subtreeSize),
        value: {
          kind: placement.kind,
          title: placement.title,
          subtreeHeight,
          chapterCount: BigInt(chapterCount),
          target: placement.kind === 'chapter' ? placement.target : null,
        } satisfies HostedVersionPointValue,
      },
    };
  });
  const valueById = new Map(occurrences.map(({ occurrenceId, state }) => [occurrenceId, state.value]));
  const nodes: Node[] = [];
  function sequence(items: readonly HostedPlacement[], indexKind: HostedVersionIndexKind): string | null {
    function balanced(start: number, end: number, parent: string | null): Node | null {
      if (start === end) return null;
      const middle = start + Math.floor((end - start) / 2);
      const item = items[middle]!;
      const id = item.occurrenceId;
      const left = balanced(start, middle, id);
      const right = balanced(middle + 1, end, id);
      const chapterWeight = item.kind === 'chapter' ? 1n : 0n;
      const node: Node = {
        indexKind,
        id,
        value: valueById.get(id)!,
        ...materializedDepth(id, valueById.get(id)!.subtreeHeight, left, right),
        leftId: left?.id ?? null,
        rightId: right?.id ?? null,
        treeParentId: parent,
        height: 1 + Math.max(left?.height ?? 0, right?.height ?? 0),
        count: 1n + (left?.count ?? 0n) + (right?.count ?? 0n),
        chapterWeight,
        chapterCount: chapterWeight + (left?.chapterCount ?? 0n) + (right?.chapterCount ?? 0n),
      };
      nodes.push(node);
      return node;
    }
    return balanced(0, items.length, null)?.id ?? null;
  }
  const siblingRoots = [
    { parentId: null, rootId: sequence([root, ...rootChapters], 'sibling') },
    { parentId: root.occurrenceId, rootId: sequence([part], 'sibling') },
    { parentId: part.occurrenceId, rootId: sequence(nestedChapters, 'sibling') },
  ];
  const roots = {
    preorderRootId: sequence(preorder, 'preorder'),
    chapterRootId: sequence([...nestedChapters, ...rootChapters], 'chapter'),
    placementCount: BigInt(placements.length),
    chapterCount: BigInt(rootChapters.length + nestedChapters.length),
  };

  const revisionId = newId(route);
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    await ensureHostedOccurrenceIdentities(
      tx,
      catalogueId,
      preorder.map((placement, ordinal) => ({ ...placement, ordinal })),
    );
    const empty = await createHostedVersionGeneration(tx, catalogueId, newId(route), 'draft');
    const write = createHostedVersionWrite<HostedVersionPointValue>(tx, empty);
    stageHostedVersionMaterializedNodes(write, nodes);
    stageHostedVersionMaterializedOccurrences(write, occurrences);
    stageHostedVersionMaterializedSiblingRoots(write, siblingRoots);
    stageHostedVersionSnapshotRoots(write, roots);
    const snapshot = await commitHostedVersionWrite(tx, write);
    await commitHostedVersionRevision(tx, {
      revisionId,
      revisionKind: 'structure',
      expectedDraftRevisionId,
      recordedTransactionId: newId(route),
      recordedAt: new Date().toISOString(),
      snapshot: { ...snapshot, generationKind: 'draft' },
    });
    await tx.query('COMMIT');
    return revisionId;
  } catch (error) {
    await tx.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    tx.release();
  }
}
