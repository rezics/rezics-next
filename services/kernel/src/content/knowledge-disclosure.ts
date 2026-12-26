import { normalizeDocument, type DocumentNode, type DocumentSnapshot } from '@rezics/document';
import {
  knowledgeMediaSource,
  parseKnowledgeMediaSource,
  type KnowledgeMediaSelection,
} from '@rezics/definitions/knowledge-media';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import { snapshot } from './reads.ts';
import { publicConversationTurnVisible } from './conversation-reads.ts';
import { publicFactReferenceVisible } from '../semantic/fact-reference.ts';
import { routeOf } from '../route/route.ts';
import type { AccountActor } from '../request/access.ts';
import { knowledgePublicSelection } from './knowledge-store.ts';
import type { ReadContext } from './model.ts';
import { knowledgeSubjectTargets, type KnowledgeDependencies } from './knowledge-model.ts';
import {
  KNOWLEDGE_REFERENCE_DEFINITION,
  knowledgeProvenanceOrNull,
  visitKnowledgeNodes,
  type KnowledgeReference,
  type KnowledgeReferenceTarget,
  type KnowledgeProvenance,
} from './knowledge-portable.ts';

type PendingPublication = Readonly<{
  actor: AccountActor;
  selection: Extract<KnowledgeMediaSelection, { representation: 'authoring' }>;
}>;

/** Metadata-only one-hop checks. These never load target bodies or follow their outgoing references. */
async function referenceVisible(
  deps: KnowledgeDependencies,
  target: KnowledgeReferenceTarget | null,
  context: ReadContext,
  expectedPublicationId?: string,
): Promise<boolean> {
  if (target === null) return false;
  if (target.kind === 'subject') {
    const visible = await prepareKnowledgeSubjectDisclosure(deps, [target.subjectId], context);
    return visible();
  }
  if (target.kind === 'fact') return publicFactReferenceVisible(deps, target, context.deadline);
  if (target.kind === 'conversation')
    return publicConversationTurnVisible(
      deps,
      target.conversationId,
      target.revisionId,
      target.messageId,
      context.deadline,
    );
  const route = routeOf(target.documentId);
  if (route === null) return false;
  const revisionId = target.kind === 'revision' ? target.revisionId : undefined;
  const selected = await snapshot(deps, target.documentId, context, (tx) =>
    knowledgePublicSelection(tx, route, target.documentId, revisionId),
  );
  const publication = selected.value;
  if (
    !publication ||
    (expectedPublicationId !== undefined && publication.publication_id !== expectedPublicationId) ||
    (target.kind === 'revision' &&
      (publication.revision_id !== target.revisionId ||
        publication.publication_sha256.toString('hex') !== target.sha256 ||
        (target.blockId !== undefined && !publication.block_ids.includes(target.blockId))))
  )
    return false;
  const subjects = knowledgeSubjectTargets(publication.subject_id, publication.subject_ids);
  const visible = await prepareKnowledgeSubjectDisclosure(deps, subjects, context);
  if (!(await visible())) return false;
  const final = await snapshot(deps, target.documentId, context, (tx) =>
    knowledgePublicSelection(tx, route, target.documentId, revisionId),
  );
  return (
    final.value?.publication_id === publication.publication_id &&
    final.value?.lifecycle_generation === publication.lifecycle_generation &&
    (await visible())
  );
}

/** Public reads and prepublication review apply one disclosure projection. */
export async function projectKnowledgePublicBody(
  deps: KnowledgeDependencies,
  snapshot: DocumentSnapshot,
  references: readonly KnowledgeReference[],
  deadline: number,
  mediaContext?: Extract<KnowledgeMediaSelection, { representation: 'public' }>,
  pending?: PendingPublication,
): Promise<Readonly<{ snapshot: DocumentSnapshot; references: readonly KnowledgeReference[] }>> {
  const context = { actor: { kind: 'anonymous' as const }, deadline };
  const pendingSelection = pending?.selection;
  const pendingBlocks = new Set<string>();
  if (pendingSelection) {
    visitKnowledgeNodes(snapshot.doc, (node) => {
      if (typeof node.attrs?.id === 'string') pendingBlocks.add(node.attrs.id);
    });
  }
  const isPendingTarget = (target: KnowledgeReferenceTarget | null) =>
    pendingSelection !== undefined &&
    target !== null &&
    (target.kind === 'document' || target.kind === 'revision') &&
    target.documentId === pendingSelection.documentId &&
    (target.kind === 'document' ||
      (target.revisionId === pendingSelection.revisionId &&
        target.sha256 === pendingSelection.sourceSha256 &&
        (target.blockId === undefined || pendingBlocks.has(target.blockId))));
  const permitted: KnowledgeReference[] = [];
  for (const reference of references) {
    permitted.push({
      ...reference,
      target:
        isPendingTarget(reference.target) || (await referenceVisible(deps, reference.target, context))
          ? reference.target
          : null,
    });
  }
  const facts = new Set(
    permitted.filter((reference) => reference.target?.kind === 'fact').map((reference) => reference.id),
  );
  const available = new Set(
    permitted.filter((reference) => reference.target !== null).map((reference) => reference.id),
  );
  const ownMediaContext = mediaContext === undefined ? undefined : structuredClone(mediaContext);
  const mediaLocations = new Map<string, { mediaId: string; selection: KnowledgeMediaSelection }>();
  const mediaLocation = (node: DocumentNode) => {
    const parsed = parseKnowledgeMediaSource(node.attrs?.src);
    if (!parsed || parsed.selection?.representation === 'authoring') return null;
    const selection = parsed.selection ?? ownMediaContext ?? pendingSelection;
    if (!selection) return null;
    return {
      mediaId: parsed.mediaId,
      selection,
      source: knowledgeMediaSource(parsed.mediaId, selection.representation === 'public' ? selection : undefined),
    };
  };
  const collectMedia = (node: DocumentNode): void => {
    if (node.type === 'image' || node.type === 'media') {
      const location = mediaLocation(node);
      if (location && mediaLocations.size < 32) mediaLocations.set(location.source, location);
    }
    for (const child of node.content ?? []) collectMedia(child);
  };
  collectMedia(snapshot.doc);
  const mediaGroups = new Map<string, { selection: KnowledgeMediaSelection; ids: Set<string> }>();
  for (const { mediaId, selection } of mediaLocations.values()) {
    const key = JSON.stringify([
      selection.representation,
      selection.documentId,
      selection.revisionId,
      selection.sourceSha256,
      selection.publicationId,
    ]);
    let group = mediaGroups.get(key);
    if (!group) {
      group = { selection, ids: new Set() };
      mediaGroups.set(key, group);
    }
    group.ids.add(mediaId);
  }
  const availableMedia = new Set<string>();
  const groups = [...mediaGroups.values()];
  if (groups.length) {
    const { readKnowledgeMediaAvailability } = await import('./knowledge-media.ts');
    // A document has at most 32 managed source entries; release every source checkout between windows.
    for (let start = 0; start < groups.length; start += 4)
      await Promise.all(
        groups.slice(start, start + 4).map(async (group) => {
          const selection = group.selection;
          const ids = await readKnowledgeMediaAvailability(
            deps,
            selection.representation === 'authoring' && pending ? pending.actor : context.actor,
            [...group.ids],
            selection,
            deadline,
          );
          for (const id of ids) {
            availableMedia.add(knowledgeMediaSource(id, selection.representation === 'public' ? selection : undefined));
          }
        }),
      );
  }
  const rewrite = (node: DocumentNode): DocumentNode => {
    if (
      (node.type === 'extensionBlock' || node.type === 'extensionInline') &&
      node.attrs!.definition === KNOWLEDGE_REFERENCE_DEFINITION
    ) {
      const referenceId = (node.attrs!.payload as { referenceId: string }).referenceId;
      // A fact is inspected afresh. Even a copied public document must never carry an old value as its label.
      if (facts.has(referenceId)) return { ...node, attrs: { ...node.attrs, fallback: 'Catalogue fact' } };
      if (!available.has(referenceId)) return { ...node, attrs: { ...node.attrs, fallback: 'Unavailable reference' } };
    }
    if (node.type === 'image' || node.type === 'media') {
      const location = mediaLocation(node);
      if (location && availableMedia.has(location.source))
        return { ...node, attrs: { ...node.attrs, src: location.source } };
      return {
        type: 'paragraph',
        attrs: { id: node.attrs!.id! },
        content: [{ type: 'text', text: 'Unavailable media' }],
      };
    }
    return { ...node, ...(node.content ? { content: node.content.map(rewrite) } : {}) };
  };
  return { snapshot: normalizeDocument({ ...snapshot, doc: rewrite(snapshot.doc) }), references: permitted };
}

/** A copied public locator is still target metadata and must remain currently disclosable. */
export async function projectKnowledgePublicProvenance(
  deps: KnowledgeDependencies,
  provenance: KnowledgeProvenance | null,
  deadline: number,
): Promise<KnowledgeProvenance | null> {
  provenance = knowledgeProvenanceOrNull(provenance);
  if (provenance?.representation !== 'public') return null;
  const context = { actor: { kind: 'anonymous' as const }, deadline };
  const route = routeOf(provenance.documentId);
  if (route === null) return null;
  const selected = await snapshot(deps, provenance.documentId, context, (tx) =>
    knowledgePublicSelection(tx, route, provenance.documentId, provenance.revisionId),
  );
  if (
    selected.value?.revision_id !== provenance.revisionId ||
    selected.value.publication_id !== provenance.publicationId ||
    selected.value.publication_sha256.toString('hex') !== provenance.sourceSha256
  )
    return null;
  // The exported representation digest may differ from the immutable source digest.
  // Currentness and Subject eligibility belong to this exact selected revision,
  // never the source's newer live revision.
  return (await referenceVisible(
    deps,
    {
      kind: 'revision',
      documentId: provenance.documentId,
      revisionId: provenance.revisionId,
      sha256: provenance.sourceSha256,
    },
    context,
    provenance.publicationId,
  ))
    ? provenance
    : null;
}
