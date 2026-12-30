import { parseDocument, serializeDocument } from '@rezics/document';
import type { Actor } from '../request/access.ts';
import type { ReadContext } from './model.ts';
import { writeKnowledgeDocument } from './knowledge-commands.ts';
import { readKnowledgePrivateDocument, readKnowledgePublicDocument } from './knowledge-reads.ts';
import {
  KnowledgeCopySourceChangedError,
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
} from './knowledge-model.ts';
import { contextualizeKnowledgeCopyMedia } from './knowledge-media-membership.ts';
import {
  canonicalKnowledgeJson,
  knowledgeDigest,
  makeKnowledgeExport,
  remapKnowledgeCopy,
  type KnowledgeExport,
  type KnowledgeProvenance,
} from './knowledge-portable.ts';

type PublicSource =
  | Readonly<{
      representation: 'public';
      documentId: string;
      revisionId: string;
      expectedPublicationId: string;
      expectedProjectionSha256: string;
    }>
  | Readonly<{
      representation: 'public';
      documentId: string;
      revisionId?: string;
      expectedPublicationId?: never;
      expectedProjectionSha256?: never;
    }>;

export type KnowledgeSourceSelection =
  | (PublicSource & Readonly<{ revisionId: string }>)
  | Readonly<{
      representation: 'authoring';
      accountId: string;
      notebookId: string;
      documentId: string;
      revisionId: string;
    }>;
export type KnowledgeCopyInput = Readonly<{
  source: KnowledgeSourceSelection;
  expectedStructureRevisionId: string;
  parentPlacementId: string | null;
}>;

/** No implicit owner upgrade: even an author using the public address gets the public representation. */
export async function exportKnowledgeDocument(
  deps: KnowledgeDependencies,
  source: KnowledgeSourceSelection | PublicSource,
  context: ReadContext,
) {
  source = structuredClone(source);
  const result =
    source.representation === 'authoring'
      ? await readKnowledgePrivateDocument(
          deps,
          source.accountId,
          source.notebookId,
          source.documentId,
          context,
          source.revisionId,
        )
      : await readKnowledgePublicDocument(
          deps,
          source.documentId,
          source.revisionId === undefined ? {} : { revisionId: source.revisionId },
          context,
        );
  const document = result.value.document;
  if (
    source.representation === 'public' &&
    (source.expectedPublicationId !== undefined || source.expectedProjectionSha256 !== undefined) &&
    (!('projectionSha256' in document) ||
      document.publicationId !== source.expectedPublicationId ||
      document.projectionSha256 !== source.expectedProjectionSha256)
  )
    throw new KnowledgeCopySourceChangedError();
  const snapshot = parseDocument(JSON.parse(Buffer.from(document.canonicalBytes, 'base64').toString('utf8')));
  const canonical = serializeDocument(snapshot);
  const identity = {
    documentId: document.documentId,
    revisionId: document.revisionId,
    sha256: knowledgeDigest(canonical),
  };
  let selection: KnowledgeProvenance;
  if (source.representation === 'public') {
    if (!('sourceSha256' in document) || document.publicationId === null) throw new KnowledgeNotFoundError();
    selection = {
      ...identity,
      representation: 'public',
      publicationId: document.publicationId,
      sourceSha256: document.sourceSha256,
    };
  } else selection = { ...identity, representation: 'authoring' };
  const envelope = makeKnowledgeExport({
    representation: source.representation,
    selection,
    title: document.title,
    language: document.language,
    licence: document.licence,
    subjectIds: document.subjectIds,
    snapshot,
    references: document.references,
    provenance: document.provenance,
  });
  return { value: envelope, anchors: result.anchors };
}

export function serializeKnowledgeExport(envelope: KnowledgeExport): string {
  return canonicalKnowledgeJson(envelope);
}

export async function copyKnowledgeDocument(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  input: KnowledgeCopyInput,
  context: KnowledgeCommandContext,
) {
  input = structuredClone(input);
  context = { ...context };
  if (actor.kind !== 'account') throw new KnowledgeNotFoundError();
  // A committed receipt wins before prepare. Each fresh attempt checks the requested revision
  // and any reviewed public disclosure before opening the destination transaction.
  return writeKnowledgeDocument(deps, actor, notebookId, input, context, {
    kind: 'content.knowledge.document.copy',
    receiptInput: input,
    async prepare() {
      const selected = await exportKnowledgeDocument(deps, input.source, { actor, deadline: context.deadline });
      const source = selected.value.selection;
      const contextual = contextualizeKnowledgeCopyMedia(
        selected.value.snapshot,
        source.representation === 'public'
          ? {
              representation: 'public',
              documentId: source.documentId,
              revisionId: source.revisionId,
              sourceSha256: source.sourceSha256,
              publicationId: source.publicationId,
            }
          : {
              representation: 'authoring',
              documentId: source.documentId,
              revisionId: source.revisionId,
              sourceSha256: source.sha256,
            },
      );
      const copied = remapKnowledgeCopy(contextual, selected.value.references);
      return {
        input: {
          title: selected.value.title,
          language: selected.value.language,
          licence: selected.value.licence,
          subjectIds: selected.value.subjectIds,
          body: copied.snapshot,
          references: copied.references,
        },
        provenance: selected.value.provenance ?? selected.value.selection,
        ...(source.representation === 'authoring'
          ? { privateBasis: { documentId: source.documentId, revisionId: source.revisionId } }
          : {}),
      };
    },
  });
}
