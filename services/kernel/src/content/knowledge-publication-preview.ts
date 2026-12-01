import { parseDocument, serializeDocument } from '@rezics/document';
import { RevisionPreconditionError } from './commands.ts';
import { projectKnowledgePublicBody, projectKnowledgePublicProvenance } from './knowledge-disclosure.ts';
import { KnowledgeNotFoundError, knowledgeSubjectTargets, type KnowledgeDependencies } from './knowledge-model.ts';
import { canonicalKnowledgeJson, knowledgeDigest } from './knowledge-portable.ts';
import { readKnowledgePrivateRevision } from './knowledge-reads.ts';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import type { ReadContext } from './model.ts';
import { snapshot } from './reads.ts';

type Selection = Readonly<{
  expectedHeadRevisionId: string;
  expectedPublicationId: string | null;
  revisionId: string;
}>;

type CurrentSelection = Readonly<{
  head_revision_id: string;
  current_publication_id: string | null;
  lifecycle_generation: string;
  subject_id: string;
  body_sha256: Buffer;
}>;

function requireObservation(
  row: Pick<CurrentSelection, 'head_revision_id' | 'current_publication_id'>,
  input: Selection,
) {
  if (
    row.head_revision_id !== input.expectedHeadRevisionId ||
    row.current_publication_id !== input.expectedPublicationId
  ) {
    throw new RevisionPreconditionError();
  }
}

/** Prospective projection uses the owner's exact revision without changing its current publication. */
export async function readKnowledgePublicationPreview(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  input: Selection,
  context: ReadContext,
) {
  const expected = { ...input };
  const readContext = { actor: context.actor, deadline: context.deadline };
  if (readContext.actor.kind !== 'account') throw new KnowledgeNotFoundError();

  const initial = await readKnowledgePrivateRevision(
    deps,
    accountId,
    notebookId,
    documentId,
    readContext,
    expected.revisionId,
    'account:update',
  );
  const row = initial.value;
  requireObservation(row, expected);
  const sourceSha256 = row.body_sha256.toString('hex');
  if (knowledgeDigest(row.canonical_bytes) !== sourceSha256)
    throw new Error('Knowledge revision digest does not match its immutable body');

  const anonymous = { actor: { kind: 'anonymous' as const }, deadline: readContext.deadline };
  const visible = await prepareKnowledgeSubjectDisclosure(
    deps,
    knowledgeSubjectTargets(row.subject_id, row.subject_ids),
    anonymous,
  );
  if (!(await visible())) throw new KnowledgeNotFoundError();

  const projected = await projectKnowledgePublicBody(
    deps,
    parseDocument(JSON.parse(row.canonical_bytes.toString('utf8'))),
    row.reference_manifest,
    readContext.deadline,
    undefined,
    {
      actor: readContext.actor,
      selection: { representation: 'authoring', documentId, revisionId: row.revision_id, sourceSha256 },
    },
  );
  const canonical = serializeDocument(projected.snapshot);
  const provenance = await projectKnowledgePublicProvenance(deps, row.copy_provenance, readContext.deadline);

  const current = await snapshot(deps, documentId, readContext, async (client) => {
    if (!(await initial.check(client))) return null;
    const result = await client.query<CurrentSelection>(
      `SELECT d.head_revision_id,d.current_publication_id,d.lifecycle_generation::text,n.subject_id,r.body_sha256
       FROM content.knowledge_document d
       JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
       JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=$5
       WHERE d.route=$1 AND d.document_id=$2 AND n.notebook_id=$3 AND n.owner_account_id=$4
         AND NOT d.account_erased AND NOT n.account_erased
         AND content.knowledge_document_eligible(d.route,d.document_id)`,
      [row.route, documentId, notebookId, accountId, row.revision_id],
    );
    return result.rows[0] ?? null;
  });
  if (!current.value || !(await visible())) throw new KnowledgeNotFoundError();
  requireObservation(current.value, expected);
  if (current.value.subject_id !== row.subject_id || !Buffer.from(current.value.body_sha256).equals(row.body_sha256))
    throw new RevisionPreconditionError();

  const document = {
    documentId,
    revisionId: row.revision_id,
    title: row.title,
    language: row.language,
    sha256: knowledgeDigest(canonical),
    sourceSha256,
    licence: row.licence,
    subjectIds: [...row.subject_ids],
    references: [...projected.references],
    provenance,
    subjectId: row.subject_id,
  };
  const { expectedHeadRevisionId, expectedPublicationId } = expected;
  const previewSha256 = knowledgeDigest(
    canonicalKnowledgeJson({
      policy: 'knowledge-publication-preview-v1',
      accountId,
      notebookId,
      expectedHeadRevisionId,
      expectedPublicationId,
      generation: current.value.lifecycle_generation,
      authorId: null,
      document,
    }),
  );
  return {
    value: {
      document: { ...document, canonicalBytes: Buffer.from(canonical).toString('base64') },
      expectedHeadRevisionId,
      expectedPublicationId,
      previewSha256,
    },
    anchors: [initial.anchor, current.anchor],
    lifecycleGeneration: current.value.lifecycle_generation,
  };
}
