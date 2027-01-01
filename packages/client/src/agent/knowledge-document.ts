import {
  checkDocument,
  documentText,
  fromMarkdown,
  identifiableNodeNames,
  normalizeDocument,
  parseCanonicalStoredDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KnowledgeReference } from '../models.ts';
import { AgentError, closed, id } from './runtime.ts';

const bodyLimit = 2 * 1024 * 1024;
const publicConversationId = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
export const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });
export const localId = t.String({ minLength: 1, maxLength: 256 });
export const role = t.Union([
  t.Literal('cites'),
  t.Literal('about'),
  t.Literal('uses'),
  t.Literal('explains'),
  t.Literal('inspired-by'),
]);
export const revisionTarget = t.Object(
  { kind: t.Literal('revision'), documentId: id, revisionId: id, sha256, blockId: t.Optional(localId) },
  closed,
);
export const documentTarget = t.Object({ kind: t.Literal('document'), documentId: id }, closed);
const target = t.Union([
  t.Object({ kind: t.Literal('subject'), subjectId: id }, closed),
  t.Object(
    {
      kind: t.Literal('fact'),
      subjectId: id,
      property: t.String({ maxLength: 256, pattern: '^[a-zA-Z][a-zA-Z0-9_-]*:[a-zA-Z0-9_.-]+$' }),
      statementId: id,
      revision: t.Integer({ minimum: 1, maximum: 2147483647 }),
      release: t.String({ pattern: '^sha256:[0-9a-f]{64}$' }),
    },
    closed,
  ),
  documentTarget,
  revisionTarget,
  t.Object(
    {
      kind: t.Literal('conversation'),
      conversationId: publicConversationId,
      revisionId: publicConversationId,
      messageId: t.String({ pattern: '^[A-Za-z0-9_-]{1,80}$' }),
    },
    closed,
  ),
]);
const citation = t.Object(
  {
    id: t.String({
      pattern: '^[A-Za-z0-9_-]{1,80}$',
      description: 'Unique local name. Preserve it for the same source on revision.',
    }),
    label: text(256),
    role,
    sourceBlockId: t.Optional(localId),
    target,
  },
  closed,
);
const metadata = {
  title: text(512),
  language: t.Optional(t.Union([text(64), t.Null()])),
  licence: t.String({
    minLength: 1,
    maxLength: 128,
    description: 'Use the author-approved SPDX identifier or local LicenseRef.',
  }),
  subjectIds: t.Array(id, {
    maxItems: 64,
    uniqueItems: true,
    description: 'Complete Subject associations. Include the notebook Subject on creation.',
  }),
};
const blockIds = t.Array(localId, {
  uniqueItems: true,
  description:
    'One ID per identifiable Markdown node in depth-first order, excluding appended citations. Keep each existing paragraph’s ID when moving or editing it. Assign a new unique ID to each insertion.',
});
const markdownContent = t.Object(
  {
    ...metadata,
    markdown: text(bodyLimit),
    blockIds: t.Optional(blockIds),
    citations: t.Optional(
      t.Array(citation, {
        maxItems: 64,
        description:
          'Append native references. Use an optional sourceBlockId from knowledge_prepare. For public revision targets use sourceSha256 as sha256. For a fact use the Global statement ID and its own rezics revision and release. The fact label is always neutral.',
      }),
    ),
  },
  closed,
);
export const nativeReferences = t.Array(
  t.Object({ id: localId, role, sourceBlockId: t.Optional(localId), target: t.Union([target, t.Null()]) }, closed),
  { maxItems: 64 },
);
const nativeContent = t.Object(
  {
    ...metadata,
    body: t.Unknown({ description: 'Complete native REZICS document snapshot with stable block IDs.' }),
    references: nativeReferences,
  },
  closed,
);
export const knowledgeContent = t.Union([markdownContent, nativeContent]);
export const revisionContent = t.Union([
  t.Object({ ...markdownContent.properties, blockIds }, closed),
  nativeContent,
]);

/** The Markdown importer generates fresh block IDs. Replay of a command must send the same bytes. */
function stableMarkdown(markdown: string, profile: 'text' | 'blocks', ids?: readonly string[]) {
  if (new TextEncoder().encode(markdown).length > bodyLimit)
    throw new AgentError('Choose a shorter Knowledge document.');
  const imported = fromMarkdown(markdown, profile);
  let index = 0;
  const nextId = () => {
    index++;
    if (!ids) return 'block-' + index;
    const id = ids[index - 1];
    if (!id) throw new AgentError('Supply an ID for each Markdown block, including nested blocks.');
    return id;
  };
  function stable(node: DocumentNode): DocumentNode {
    return {
      ...node,
      ...(node.attrs?.id ? { attrs: { ...node.attrs, id: nextId() } } : {}),
      ...(node.content ? { content: node.content.map(stable) } : {}),
    };
  }
  const content = (imported.doc.content ?? []).map(stable);
  if (ids && ids.length !== index) throw new AgentError('The Markdown block count changed. Review the ID order.');
  return { imported, content };
}

export function memoText(markdown: string) {
  const { imported, content } = stableMarkdown(markdown, 'text');
  const body = normalizeDocument({ ...imported, doc: { ...imported.doc, content } });
  if (!documentText(body).trim() || new TextEncoder().encode(serializeDocument(body)).length > bodyLimit)
    throw new AgentError('Provide nonblank memo text within the 2 MiB document limit.');
  return body;
}

const definition = 'rezics.knowledge.reference';
const payload = t.Object({ referenceId: localId }, closed);

/** A manifest entry names exactly one managed component. Walk content only, never extension payloads. */
export function checkReferences(body: DocumentSnapshot, entries: readonly KnowledgeReference[]) {
  const remaining = new Set(entries.map((entry) => entry.id));
  if (remaining.size !== entries.length) throw new AgentError('Give each Knowledge citation a distinct local ID.');
  const anchors = new Set(entries.map((entry) => entry.sourceBlockId).filter((key) => key !== undefined));
  function visit(node: DocumentNode) {
    if (identifiableNodeNames.has(node.type)) anchors.delete(node.attrs!.id as string);
    if ((node.type === 'extensionBlock' || node.type === 'extensionInline') && node.attrs?.definition === definition) {
      const data = node.attrs.payload;
      if (node.attrs.version !== '1' || !Value.Check(payload, data) || !remaining.delete(data.referenceId))
        throw new AgentError('Each Knowledge citation needs one matching native reference.');
    }
    for (const child of node.content ?? []) visit(child);
  }
  visit(body.doc);
  if (remaining.size || anchors.size) throw new AgentError('Knowledge citation or source block is missing.');
}

export function selectedBlock(body: DocumentSnapshot, blockId: string) {
  function find(node: DocumentNode): DocumentNode | undefined {
    if (identifiableNodeNames.has(node.type) && node.attrs?.id === blockId) return node;
    for (const child of node.content ?? []) {
      const match = find(child);
      if (match) return match;
    }
    return undefined;
  }
  const block = find(body.doc);
  if (!block)
    throw new AgentError('The selected passage is unavailable in this revision. Review the exact citation.', {
      code: 'selection_changed',
      next: 'restart_selection',
    });
  return block;
}

function renderMarkdown(input: Static<typeof markdownContent>) {
  const { markdown, citations = [], blockIds, ...metadata } = input;
  const { imported, content } = stableMarkdown(markdown, 'blocks', blockIds);
  const assigned = new Set(blockIds);
  const references: KnowledgeReference[] = [];
  for (const { label, ...reference } of citations) {
    if (assigned.has('citation-' + reference.id)) throw new AgentError('A block ID collides with a citation ID.');
    references.push(reference);
    content.push({
      type: 'extensionBlock',
      attrs: {
        id: 'citation-' + reference.id,
        definition,
        version: '1',
        payload: { referenceId: reference.id },
        fallback: reference.target.kind === 'fact' ? 'Catalogue fact' : label,
      },
    });
  }
  const body = normalizeDocument({ ...imported, doc: { ...imported.doc, content } });
  return { ...metadata, body, references };
}

export function prepareKnowledgeContent(input: Static<typeof knowledgeContent>) {
  const { body, references, ...metadata } = 'markdown' in input ? renderMarkdown(input) : input;
  if (!checkDocument(body)) throw new AgentError('Provide a valid native Knowledge document.');
  if (new TextEncoder().encode(serializeDocument(body)).length > bodyLimit)
    throw new AgentError('The prepared Knowledge document exceeds 2 MiB.');
  checkReferences(body, references);
  return { ...metadata, language: metadata.language ?? null, body, references };
}

type ReadDocument = {
  documentId: string;
  revisionId: string;
  canonicalBytes: string;
  sha256: string;
  references: readonly KnowledgeReference[];
};

/** Verify the disclosed bytes. An exact public citation separately binds the immutable source digest. */
export async function unpackKnowledge<D extends ReadDocument>(value: D, documentId: string, revisionId?: string) {
  const { canonicalBytes, ...metadata } = value;
  if (
    value.documentId !== documentId ||
    !Value.Check(id, value.revisionId) ||
    (revisionId !== undefined && value.revisionId !== revisionId)
  )
    throw new AgentError('Knowledge document or revision differs from the requested selection.');
  if (canonicalBytes.length > Math.ceil(bodyLimit / 3) * 4) throw new AgentError('Knowledge response exceeds 2 MiB.');
  const bytes = Uint8Array.from(atob(canonicalBytes), (char) => char.charCodeAt(0));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), (part) => part.toString(16).padStart(2, '0')).join('');
  if (bytes.byteLength > bodyLimit || digest !== value.sha256)
    throw new AgentError('Knowledge document digest mismatch.');
  const body = parseCanonicalStoredDocument(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!body) throw new AgentError('Invalid canonical Knowledge document.');
  if (!Value.Check(nativeReferences, value.references)) throw new AgentError('Invalid Knowledge references.');
  checkReferences(body, value.references);
  return { ...metadata, body };
}
