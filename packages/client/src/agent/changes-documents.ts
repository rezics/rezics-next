import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient, KnowledgeReference } from '../index.ts';
import { closed, id, result } from './runtime.ts';
import { invalidPage, previous, quiet, review, validateWindow } from './changes-checkpoint.ts';

export async function manuscriptChanges(client: KernelClient, catalogueId: string, documentId: string, saved: unknown) {
  const priorRevisionId = previous(id, saved);
  const page = result(
    await client.manuscripts({ catalogueId }).documents({ documentId }).revisions.get({ query: { limit: 1 } }),
  );
  validateWindow(page.items, page.nextCursor, 1);
  const revisionId = page.headRevisionId;
  if (
    !Value.Check(id, revisionId) ||
    page.items.some((row) => row.catalogueId !== catalogueId || row.documentId !== documentId)
  )
    invalidPage();
  // The first row can be withheld or share a timestamp with another revision.
  if (!priorRevisionId || priorRevisionId === revisionId) return quiet(revisionId, !priorRevisionId, 'head');
  return review(revisionId, 'head_changed', [{ kind: 'manuscript' as const, priorRevisionId, revisionId }]);
}

function manifest(references: readonly KnowledgeReference[]) {
  if (!Array.isArray(references) || references.length > 64) invalidPage();
  const rows = new Map<string, KnowledgeReference>();
  for (const row of references) {
    if (
      typeof row.id !== 'string' ||
      !row.id ||
      row.id.length > 256 ||
      rows.has(row.id) ||
      typeof row.role !== 'string' ||
      row.target === undefined
    )
      invalidPage();
    rows.set(row.id, row);
  }
  return rows;
}

export async function knowledgeChanges(
  client: KernelClient,
  accountId: string,
  notebookId: string,
  documentId: string,
  saved: unknown,
) {
  const priorRevisionId = previous(id, saved);
  const source = client.accounts({ accountId }).knowledge.notebooks({ notebookId }).documents({ documentId });
  const page = result(await source.history.get({ query: { limit: 1 } }));
  validateWindow(page.revisions, page.next, 1);
  const revisionId = page.headRevisionId;
  if (page.documentId !== documentId || !Value.Check(id, revisionId)) invalidPage();
  if (!priorRevisionId || priorRevisionId === revisionId) return quiet(revisionId, !priorRevisionId, 'head');
  const pair = result(
    await source.compare.get({ query: { leftRevisionId: priorRevisionId, rightRevisionId: revisionId } }),
  );
  if (
    pair.documentId !== documentId ||
    pair.left.documentId !== documentId ||
    pair.right.documentId !== documentId ||
    pair.left.revisionId !== priorRevisionId ||
    pair.right.revisionId !== revisionId
  )
    invalidPage();
  const before = manifest(pair.left.references);
  const after = manifest(pair.right.references);
  // A local citation may survive a retarget, role edit or change of source block.
  const added = [...after.keys()].filter((key) => !before.has(key));
  const removed = [...before.keys()].filter((key) => !after.has(key));
  const changed = [...after.keys()].filter((key) => before.has(key) && !Value.Equal(before.get(key), after.get(key)));
  return review(revisionId, 'head_changed', [
    { kind: 'knowledge' as const, priorRevisionId, revisionId, added, removed, changed },
  ]);
}

const referencePosition = t.Object(
  { sourceVersionId: id, targetVersionId: id, relationId: t.Union([id, t.Null()]) },
  closed,
);

export async function memoChanges(
  client: KernelClient,
  accountId: string,
  sourceMemoId: string,
  targetMemoId: string,
  saved: unknown,
) {
  const prior = previous(referencePosition, saved);
  const { reference } = result(
    await client.accounts({ accountId }).knowledge.memos.$search.post({ reference: { sourceMemoId, targetMemoId } }),
  );
  if (!reference || reference.sourceMemoId !== sourceMemoId || reference.targetMemoId !== targetMemoId) invalidPage();
  const { sourceVersionId, targetVersionId, relationId } = reference;
  const current = { sourceVersionId, targetVersionId, relationId };
  if (!Value.Check(referencePosition, current)) invalidPage();
  if (!prior || Value.Equal(prior, current)) return quiet(current, !prior, 'head');
  const operation =
    relationId === prior.relationId
      ? 'endpoint_changed'
      : !relationId
        ? 'removed'
        : !prior.relationId
          ? 'added'
          : 'replaced';
  return review(current, 'reference_changed', [
    {
      kind: 'memo_reference' as const,
      operation,
      ...current,
      sourceChanged: sourceVersionId !== prior.sourceVersionId,
      targetChanged: targetVersionId !== prior.targetVersionId,
    },
  ]);
}
