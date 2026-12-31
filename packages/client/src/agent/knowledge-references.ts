import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import { documentTarget, localId, revisionTarget, role, selectedBlock, sha256 } from './knowledge-document.ts';
import {
  address,
  changed,
  checkNext,
  checkPublication,
  cursor,
  invalid,
  metadata,
  owned,
  readDraft,
  readPublic,
} from './knowledge-read.ts';
import { closed, id, result, tool, type AgentContext } from './runtime.ts';

const selection = { revisionId: id, sha256 };
const publication = { ...selection, publicationId: id, projectionSha256: sha256 };
const savedHead = t.Object(selection, closed);
const publishedHead = t.Object(publication, closed);
const ownerSource = t.Object({ ...address, ...selection }, closed);
const publicSource = t.Object({ documentId: id, ...publication }, closed);
const occurrence = { id: localId, role, sourceBlockId: t.Optional(localId) };
const reference = t.Object({ ...occurrence, target: t.Union([documentTarget, revisionTarget]) }, closed);
const backlink = t.Object(
  {
    documentId: id,
    ...selection,
    title: t.String({ minLength: 1, maxLength: 512 }),
    references: t.Array(t.Object({ referenceId: localId, role, sourceBlockId: t.Optional(localId) }, closed), {
      maxItems: 64,
    }),
    copiedFromTarget: t.Boolean(),
  },
  closed,
);
const backlinks = t.Object(
  {
    target: t.Object({ documentId: id, ...selection, scope: t.Optional(t.Literal('live')) }, closed),
    sourceNotebookId: id,
    items: t.Array(backlink, { maxItems: 20 }),
    next: t.Union([t.String(), t.Null()]),
  },
  closed,
);
type Source = Static<typeof ownerSource> | Static<typeof publicSource>;
type Reference = Static<typeof reference>;
type Reading = Awaited<ReturnType<typeof readPublic>> | Awaited<ReturnType<typeof readDraft>>;

function describe(document: Reading, blockId?: string) {
  const { documentId, revisionId, title, sha256 } = document;
  return {
    documentId,
    revisionId,
    title,
    ...('notebookId' in document
      ? { notebookId: document.notebookId, sha256 }
      : {
          publicationId: document.publicationId,
          sha256: document.sourceSha256,
          bodySha256: sha256,
          projectionSha256: document.projectionSha256,
        }),
    ...(blockId && { block: selectedBlock(document.body, blockId) }),
  };
}

function sameTarget(left: Reference['target'], right: Reference['target']) {
  if (left.documentId !== right.documentId || left.kind !== right.kind) return false;
  return (
    left.kind === 'document' ||
    (right.kind === 'revision' &&
      left.revisionId === right.revisionId &&
      left.sha256 === right.sha256 &&
      left.blockId === right.blockId)
  );
}

function checkOccurrence(document: Reading, expected: Reference) {
  const item = document.references.find((entry) => entry.id === expected.id);
  if (
    !item ||
    item.role !== expected.role ||
    item.sourceBlockId !== expected.sourceBlockId ||
    (item.target?.kind !== 'revision' && item.target?.kind !== 'document') ||
    !sameTarget(item.target, expected.target)
  )
    changed('The selected reference, attachment or destination changed. Read the source again.');
}

async function checkedHead(context: AgentContext, source: Static<typeof ownerSource>, expected: Reference) {
  // An exact historical read would still find a citation that has since been removed.
  const head = await readDraft(context, source.notebookId, source.documentId);
  if (head.revisionId !== source.revisionId || head.sha256 !== source.sha256)
    changed('The referring document has changed. Refresh the source and select the reference again.');
  checkOccurrence(head, expected);
  return head;
}

async function inspect(
  context: AgentContext,
  source: Source,
  reference: Reference,
  targetNotebookId?: string,
  observedHead?: Static<typeof savedHead> | Static<typeof publishedHead>,
) {
  const { target } = reference;
  if (observedHead && target.kind !== 'document') invalid('Only a live reference has a prior observed head.');
  if (observedHead && !Value.Check(targetNotebookId ? savedHead : publishedHead, observedHead))
    invalid('Use the observed head from the selected private or public audience.');
  let origin: Reading;
  if ('notebookId' in source) {
    origin = await checkedHead(context, source, reference);
  } else {
    origin = await readPublic(context, source.documentId, source.revisionId);
    checkPublication(origin, source);
    checkOccurrence(origin, reference);
  }
  const edge = { source: describe(origin, reference.sourceBlockId), reference };
  const read = (revisionId?: string) =>
    targetNotebookId
      ? readDraft(context, targetNotebookId, target.documentId, revisionId)
      : readPublic(context, target.documentId, revisionId);
  if (target.kind === 'document') {
    const current = describe(await read());
    if (!observedHead) return { ...edge, current, state: 'live' };
    const same =
      current.revisionId === observedHead.revisionId &&
      current.sha256 === observedHead.sha256 &&
      (!('publicationId' in observedHead) ||
        ('publicationId' in current &&
          current.publicationId === observedHead.publicationId &&
          current.projectionSha256 === observedHead.projectionSha256));
    return { ...edge, current, state: same ? 'current' : 'different' };
  }

  // Only after admitting the pin and passage may we compare today's selection in that same audience.
  const cited = describe(await read(target.revisionId), target.blockId);
  if (cited.sha256 !== target.sha256) changed('The cited source digest differs. Check the exact revision.');
  const current = describe(await read());
  const same = current.revisionId === cited.revisionId;
  if (
    same &&
    (current.sha256 !== cited.sha256 ||
      ('publicationId' in current &&
        'publicationId' in cited &&
        (current.publicationId !== cited.publicationId || current.projectionSha256 !== cited.projectionSha256)))
  )
    changed('The disclosure changed while checking the citation. Review the source again.');
  return { ...edge, cited, current, state: same ? 'current' : 'different' };
}

export function referenceTools(context: AgentContext) {
  // Both workflows begin with an owned head. Public target checks are an optional second authority.
  const publicTargets = context.allows('knowledge_document.public_read');
  const ownerReads = ['knowledge_document.private_read', ...(publicTargets ? ['knowledge_document.public_read'] : [])];
  return [
    tool(
      'knowledge_backlinks',
      'Find current sources in one owned sourceNotebookId (defaults to the target notebook). Use the exact target revisionId and sha256 for citations and copies, or scope live for document links only. Continue after empty pages with next as cursor until null. Restart a stale search. Check the source head again before relying on an occurrence.',
      t.Object(
        {
          ...address,
          sourceNotebookId: t.Optional(id),
          scope: t.Optional(t.Literal('live')),
          revisionId: t.Optional(id),
          sha256: t.Optional(sha256),
          cursor,
        },
        closed,
      ),
      async ({ notebookId, documentId, sourceNotebookId = notebookId, scope, revisionId, sha256: digest, ...page }) => {
        if (scope ? revisionId || digest : !revisionId || !digest)
          invalid('Choose either scope live or the target revisionId and sha256 together.');
        const data = result(
          await owned(context, notebookId, documentId).backlinks.get({
            query: { sourceNotebookId, limit: 20, ...page, ...(scope ? { scope } : { revisionId: revisionId! }) },
          }),
        );
        if (
          !Value.Check(backlinks, data) ||
          data.target.documentId !== documentId ||
          data.target.scope !== scope ||
          (!scope && (data.target.revisionId !== revisionId || data.target.sha256 !== digest)) ||
          data.sourceNotebookId !== sourceNotebookId ||
          new Set(data.items.map((item) => item.documentId)).size !== data.items.length ||
          data.items.some(
            ({ copiedFromTarget, references }) =>
              (scope && copiedFromTarget) ||
              (!copiedFromTarget && !references.length) ||
              new Set(references.map((entry) => entry.referenceId)).size !== references.length,
          )
        )
          changed('Unexpected Knowledge backlink selection. Review the target and source notebook again.');
        checkNext(data.next, page.cursor);
        return data;
      },
      { access: 'private', operations: ['knowledge_document.backlinks'] },
    ),
    tool(
      'knowledge_reference',
      'Check one reviewed document reference from an owned head. Pass the source notebookId, documentId, revisionId, sha256 and its full reference. ' +
        (publicTargets
          ? 'Set targetNotebookId for a private target or omit it for a public check. '
          : 'Supply the owned targetNotebookId. ') +
        'Compare the cited passage with current identity, or a live link with its observedHead. Never follows a second link.',
      t.Object(
        {
          source: ownerSource,
          reference,
          targetNotebookId: publicTargets ? t.Optional(id) : id,
          observedHead: t.Optional(publicTargets ? t.Union([savedHead, publishedHead]) : savedHead),
        },
        closed,
      ),
      ({ source, reference, targetNotebookId, observedHead }) =>
        inspect(context, source, reference, targetNotebookId, observedHead),
      { access: 'private', operations: ownerReads },
    ),
    tool(
      'knowledge_public_reference',
      'Check one public Research citation. Pin the referring publication and projection from knowledge_get, using sourceSha256 as source.sha256. Pass one full disclosed document reference. Check the exact target and its passage before comparing today’s public selection. For live references optionally include an earlier observedHead.',
      t.Object({ source: publicSource, reference, observedHead: t.Optional(publishedHead) }, closed),
      ({ source, reference, observedHead }) => inspect(context, source, reference, undefined, observedHead),
      { access: 'read', operations: ['knowledge_document.public_read'] },
    ),
    tool(
      'knowledge_prepare_repair',
      'Prepare a private revision changing only one exact citation in an unshared notebook. Use the current referring source and its reviewed reference. ' +
        (publicTargets
          ? 'Select a replacement private revision or exact public disclosure. '
          : 'Select a replacement private revision. ') +
        'Omit blockId only to cite the whole document. Review the returned revision before knowledge_revise. This saves nothing.',
      t.Object(
        {
          source: ownerSource,
          reference: t.Object({ ...occurrence, target: revisionTarget }, closed),
          replacement: publicTargets ? t.Union([ownerSource, publicSource]) : ownerSource,
          blockId: t.Optional(localId),
        },
        closed,
      ),
      async ({ source, reference, replacement, blockId }) => {
        const { documentId, revisionId, sha256 } = replacement;
        const target = { kind: 'revision' as const, documentId, revisionId, sha256, ...(blockId && { blockId }) };
        if (sameTarget(reference.target, target)) invalid('Choose a different revision or passage.');
        const head = await checkedHead(context, source, reference);
        const book = await metadata(context, source.notebookId);
        if (!book.unshared) changed('Choose an unshared notebook for a private revision.');
        if (book.title !== head.placement.notebookTitle || book.subjectId !== head.placement.notebookSubjectId)
          changed('The notebook changed during review. Check the source placement again.');
        let selected: Reading;
        if ('notebookId' in replacement) {
          selected = await readDraft(context, replacement.notebookId, documentId, revisionId);
          if (selected.sha256 !== sha256) changed('The replacement digest differs from the reviewed revision.');
        } else {
          selected = await readPublic(context, documentId, revisionId);
          checkPublication(selected, replacement);
        }
        const { title, body, licence, language, subjectIds, placement } = head;
        return {
          previous: reference,
          replacement: describe(selected, blockId),
          revision: {
            documentId: head.documentId,
            expectedHeadRevisionId: head.revisionId,
            unsharedDestination: {
              notebookId: head.notebookId,
              placementId: placement.placementId,
              structureRevisionId: placement.structureRevisionId,
              metadataRevisionId: book.metadataRevisionId,
            },
            content: {
              title,
              body,
              licence,
              language,
              subjectIds,
              references: head.references.map((entry) => (entry.id === reference.id ? { ...entry, target } : entry)),
            },
          },
        };
      },
      { access: 'private', operations: [...ownerReads, 'knowledge_notebook.metadata'] },
    ),
  ];
}
