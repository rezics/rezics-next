import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import {
  documentTextOutsideSpoilers,
  identifiableNodeNames,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { ChangeCheck } from './agent/changes.ts';
import type { KnowledgeReference } from './models.ts';

const closed = { additionalProperties: false };
const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const revision = { revisionId: id, sha256: t.String({ pattern: '^[0-9a-f]{64}$' }) };
export const knowledgeReviewHead = t.Object({ notebookId: id, documentId: id, ...revision }, closed);
const selection = t.Object(
  { target: knowledgeReviewHead, previous: t.Object(revision, closed), source: knowledgeReviewHead },
  closed,
);

/** Private selection only. Never accept a proposed relationship, passage, decision or write. */
export type KnowledgeReviewSelection = Static<typeof selection>;
export function parseKnowledgeReview(text: string): KnowledgeReviewSelection | null {
  if (text.length > 1024) return null;
  try {
    const value = parseCatalogueJson(new TextEncoder().encode(text), 1024);
    return Value.Check(selection, value) &&
      value.previous.revisionId !== value.target.revisionId &&
      value.source.documentId !== value.target.documentId
      ? value
      : null;
  } catch {
    return null;
  }
}

type Save = { documentId: string; revisionId: string; sha256?: string; title: string; body: DocumentSnapshot };
type Source = Save & { notebookId: string; references?: readonly KnowledgeReference[] };

export function sameKnowledgeSave(expected: KnowledgeReviewSelection['target'], save: Omit<Save, 'title' | 'body'>) {
  return (
    save.documentId === expected.documentId &&
    save.revisionId === expected.revisionId &&
    save.sha256 === expected.sha256
  );
}

// Index only the selected anchors in a single walk. Never treat a similar phrase as the same block.
function passages(body: DocumentSnapshot, ids: Set<string>) {
  const found = new Map<string, string>();
  let opening = '';
  function visit(node: DocumentNode) {
    const id = node.attrs?.id;
    if (typeof id === 'string' && identifiableNodeNames.has(node.type) && (!opening || ids.has(id))) {
      const text = ['paragraph', 'heading', 'codeBlock'].includes(node.type)
        ? documentTextOutsideSpoilers({ ...body, doc: { type: 'doc', content: [node] } })
            .join(' … ')
            .trim()
        : '';
      const excerpt = text.length > 280 ? text.slice(0, 280).replace(/[\uD800-\uDBFF]$/, '') + '…' : text;
      if (ids.has(id)) found.set(id, excerpt);
      if (!opening) opening = excerpt;
    }
    for (const child of node.content ?? []) visit(child);
  }
  visit(body.doc);
  return { opening, found };
}

/** Only use native verified private reads. A null locator cannot establish which document it names. */
export function reviewKnowledgeReferences(
  input: KnowledgeReviewSelection,
  source: Source,
  previous: Save,
  current: Save,
) {
  if (
    !Value.Check(selection, input) ||
    input.previous.revisionId === input.target.revisionId ||
    input.source.documentId === input.target.documentId ||
    source.notebookId !== input.source.notebookId ||
    !sameKnowledgeSave(input.source, source) ||
    !sameKnowledgeSave({ ...input.target, ...input.previous }, previous) ||
    !sameKnowledgeSave(input.target, current) ||
    !source.references ||
    source.references.length > 64 ||
    new Set(source.references.map((entry) => entry.id)).size !== source.references.length
  )
    return null;

  const sourceIds = new Set<string>();
  const targetIds = new Set<string>();
  let withheld = 0;
  const matches = source.references.flatMap((entry, index) => {
    const { target } = entry;
    if (!target) withheld++;
    if ((target?.kind !== 'document' && target?.kind !== 'revision') || target.documentId !== current.documentId)
      return [];
    if (entry.sourceBlockId) sourceIds.add(entry.sourceBlockId);
    if (target.kind === 'revision' && target.blockId) targetIds.add(target.blockId);
    return [{ reference: { ...entry, target }, number: index + 1 }];
  });
  const citing = passages(source.body, sourceIds);
  const earlier = passages(previous.body, targetIds);
  const latest = passages(current.body, targetIds);

  const items = matches.map(({ reference, number }) => {
    const { target, sourceBlockId } = reference;
    // An unattached citation says nothing about the first paragraph of the citing note.
    const sourceText = sourceBlockId ? citing.found.get(sourceBlockId) : '';
    const occurrence = { reference, number, sourceText };
    if (sourceText === undefined) return { ...occurrence, state: 'unresolved' as const };
    if (target.kind === 'document')
      return { ...occurrence, state: 'live' as const, previousText: earlier.opening, currentText: latest.opening };
    const { blockId } = target;
    const currentText = blockId ? latest.found.get(blockId) : latest.opening;
    if (target.revisionId === current.revisionId && target.sha256 === current.sha256 && currentText !== undefined)
      return { ...occurrence, state: 'current' as const, currentText };
    const previousText = blockId ? earlier.found.get(blockId) : earlier.opening;
    if (target.revisionId !== previous.revisionId || target.sha256 !== previous.sha256 || previousText === undefined)
      return { ...occurrence, state: 'unresolved' as const };
    return { ...occurrence, state: 'frozen' as const, previousText, currentText };
  });
  return {
    selection: input,
    sourceTitle: source.title,
    previousTitle: previous.title,
    currentTitle: current.title,
    items,
    withheld,
  };
}

export type KnowledgeReview = NonNullable<ReturnType<typeof reviewKnowledgeReferences>>;

/** Accept a typed changes_check result. Only the two saves and chosen source coordinates go to the tool. */
export async function reviewKnowledgeChange(
  host: { call(name: string, input: unknown): Promise<unknown> },
  change: ChangeCheck,
  source: KnowledgeReviewSelection['source'],
): Promise<KnowledgeReview> {
  const [item] = change.items;
  if (
    change.scope.kind !== 'knowledge' ||
    change.state !== 'review' ||
    change.reason !== 'head_changed' ||
    change.items.length !== 1 ||
    item?.kind !== 'knowledge'
  )
    throw new Error('Choose one Knowledge head change for citation review.');
  const { notebookId, documentId, revisionId, sha256 } = source;
  return (await host.call('knowledge_review_references', {
    scope: change.scope,
    priorRevisionId: item.priorRevisionId,
    revisionId: item.revisionId,
    source: { notebookId, documentId, revisionId, sha256 },
  })) as KnowledgeReview;
}
