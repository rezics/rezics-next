import { catalogueBytes, catalogueDigest } from '@rezics/definitions/catalogue';
import { checkDocument, serializeDocument } from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { checkReferences, nativeReferences, sha256 } from './knowledge-document.ts';
import { changed, nullableId, owned, uncertain } from './knowledge-read.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

export const destination = { key: id, notebookId: id, expectedStructureRevisionId: id, parentPlacementId: nullableId };
const newDocument = t.Object(
  { notebookId: id, documentId: id, revisionId: id, placementId: id, structureRevisionId: id },
  closed,
);

export function created(
  operation: string,
  status: number,
  value: unknown,
  notebookId: string,
  expectedStructureRevisionId: string,
  source?: { documentId: string; revisionId: string },
) {
  if (
    status !== 201 ||
    !Value.Check(newDocument, value) ||
    value.notebookId !== notebookId ||
    value.structureRevisionId === expectedStructureRevisionId ||
    value.documentId === source?.documentId ||
    value.revisionId === source?.revisionId
  )
    uncertain(operation);
  return value;
}

const identity = { documentId: id, revisionId: id, sha256 };
const authoring = t.Object({ ...identity, representation: t.Literal('authoring') }, closed);
const publication = t.Object(
  { ...identity, representation: t.Literal('public'), publicationId: id, sourceSha256: sha256 },
  closed,
);
const envelope = {
  version: t.Literal('knowledge-document-export-v1'),
  title: t.String({ minLength: 1, maxLength: 512 }),
  language: t.Union([t.String({ minLength: 1, maxLength: 64 }), t.Null()]),
  licence: t.String({ minLength: 1, maxLength: 128 }),
  subjectIds: t.Array(id, { maxItems: 64 }),
  snapshot: t.Unknown(),
  references: nativeReferences,
  sha256,
};
const document = t.Object(
  {
    ...envelope,
    representation: t.Literal('authoring'),
    selection: authoring,
    provenance: t.Union([authoring, publication, t.Null()]),
  },
  closed,
);
const publicDocument = t.Object(
  {
    ...envelope,
    representation: t.Literal('public'),
    selection: publication,
    provenance: t.Union([publication, t.Null()]),
  },
  closed,
);
const encoder = new TextEncoder();

function verifyExport(value: Static<typeof document> | Static<typeof publicDocument>) {
  const { sha256, ...payload } = value;
  if (!checkDocument(value.snapshot)) throw new AgentError('Invalid Knowledge export snapshot.');
  const bytes = encoder.encode(serializeDocument(value.snapshot));
  if (
    bytes.length > 2 * 1024 * 1024 ||
    catalogueDigest(bytes) !== 'sha256:' + value.selection.sha256 ||
    catalogueDigest(catalogueBytes(payload)) !== 'sha256:' + sha256
  )
    throw new AgentError('Invalid Knowledge export body size or digest.');
  checkReferences(value.snapshot, value.references);
}

function restoreInput(value: Static<typeof document>) {
  if (catalogueBytes(value).length > 3 * 1024 * 1024)
    throw new AgentError('The Knowledge authoring export exceeds 3 MiB.');
  verifyExport(value);
}

export function transferTools(context: AgentContext) {
  return [
    tool(
      'knowledge_public_export',
      'Return the public export of an exact publication after checking its identity and disclosed body. Use projectionSha256, sourceSha256 and sha256 from knowledge_get. Review again if the disclosed references or provenance change.',
      t.Object({ ...identity, publicationId: id, sourceSha256: sha256, projectionSha256: sha256 }, closed),
      async ({ documentId, revisionId, publicationId, sourceSha256, sha256, projectionSha256 }) => {
        const response = await context
          .kernel()
          .knowledge.documents({ id: documentId })
          .export.get({
            query: { revisionId, expectedPublicationId: publicationId, expectedProjectionSha256: projectionSha256 },
          });
        if (response.status === 412)
          changed('The public disclosure changed. Read the publication again before exporting.');
        const value = result(response);
        if (
          !Value.Check(publicDocument, value) ||
          value.selection.documentId !== documentId ||
          value.selection.revisionId !== revisionId ||
          value.selection.publicationId !== publicationId ||
          value.selection.sourceSha256 !== sourceSha256 ||
          value.selection.sha256 !== sha256
        )
          changed('The public export differs from the reviewed publication.');
        verifyExport(value);
        return { document: value };
      },
      { access: 'read', operations: ['knowledge_document.public_export'] },
    ),
    tool(
      'knowledge_export',
      'Return one approved private authoring export with its references and provenance. Use the exact revisionId and sha256 from knowledge_draft. Keep the result in the trusted host. No file is written.',
      t.Object({ notebookId: id, ...identity, exportConfirmed: t.Literal(true) }, closed),
      async ({ notebookId, documentId, revisionId, sha256 }) => {
        const value = result(await owned(context, notebookId, documentId).export.get({ query: { revisionId } }));
        if (
          !Value.Check(document, value) ||
          value.selection.documentId !== documentId ||
          value.selection.revisionId !== revisionId ||
          value.selection.sha256 !== sha256
        )
          changed('The authoring export differs from the selected document or revision.');
        verifyExport(value);
        return { document: value };
      },
      { access: 'private', operations: ['knowledge_document.own_export'] },
    ),
    tool(
      'knowledge_restore_preview',
      'With Knowledge portability access, preview one selected authoring export in an owned notebook. Send only the approved document object. Review the returned snapshot, reference count, licence, digest, destination and audience before restoring.',
      t.Object({ notebookId: id, document }, closed),
      async ({ notebookId, document }) => {
        restoreInput(document);
        const preview = result(
          await context.kernel().knowledge.notebooks({ id: notebookId }).documents.$restorePreview.post({ document }),
        );
        if (
          preview.sha256 !== document.sha256 ||
          preview.title !== document.title ||
          preview.licence !== document.licence ||
          preview.language !== document.language ||
          preview.referenceCount !== document.references.length ||
          !Value.Check(id, preview.structureRevisionId) ||
          !checkDocument(preview.snapshot) ||
          encoder.encode(serializeDocument(preview.snapshot)).length > 2 * 1024 * 1024
        )
          changed('The restore preview differs from the selected authoring export.');
        return { notebookId, ...preview };
      },
      { access: 'private', operations: ['knowledge_document.restore_preview'] },
    ),
    tool(
      'knowledge_restore_from_export',
      'Restore a reviewed authoring export as a new unpublished document. The destination notebook audience applies, including collaborators. Confirm that audience and placement, use the native preview sha256 and structureRevisionId, and retain the same document object and key on retries.',
      t.Object({ ...destination, document, sha256, restoreConfirmed: t.Literal(true) }, closed),
      async ({ key, notebookId, document, sha256, expectedStructureRevisionId, parentPlacementId }) => {
        if (document.sha256 !== sha256) changed('Use the exact export and digest reviewed in the restore preview.');
        restoreInput(document);
        const response = await context
          .kernel()
          .knowledge.notebooks({ id: notebookId })
          .documents.$restoreFromExport.post(
            { document, sha256, expectedStructureRevisionId, parentPlacementId },
            command(key),
          );
        return created(
          'Restore',
          response.status,
          result(response),
          notebookId,
          expectedStructureRevisionId,
          document.selection,
        );
      },
      { access: 'draft', operations: ['knowledge_document.restore_from_export'] },
    ),
  ];
}
