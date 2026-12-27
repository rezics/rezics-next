import {
  documentText,
  fromMarkdown,
  normalizeDocument,
  parseCanonicalStoredDocument,
  serializeDocument,
  type DocumentNode,
} from '@rezics/document';
import { Type as t, type Static } from 'typebox';
import type { KnowledgeReference } from '../models.ts';
import { AgentError, closed, id } from './runtime.ts';

const bodyLimit = 2 * 1024 * 1024;
const publicConversationId = t.String({
  pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
});
const text = (maxLength: number) => t.String({ minLength: 1, maxLength, pattern: '\\S' });
export const sha256 = t.String({ pattern: '^[0-9a-f]{64}$' });

const citation = t.Object(
  {
    id: t.String({
      pattern: '^[A-Za-z0-9_-]{1,80}$',
      description: 'Unique local name. Preserve it for the same source on revision.',
    }),
    label: text(256),
    role: t.Union([
      t.Literal('cites'),
      t.Literal('about'),
      t.Literal('uses'),
      t.Literal('explains'),
      t.Literal('inspired-by'),
    ]),
    target: t.Union([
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
      t.Object({ kind: t.Literal('document'), documentId: id }, closed),
      t.Object(
        {
          kind: t.Literal('revision'),
          documentId: id,
          revisionId: id,
          sha256,
          blockId: t.Optional(text(256)),
        },
        closed,
      ),
      t.Object(
        {
          kind: t.Literal('conversation'),
          conversationId: publicConversationId,
          revisionId: publicConversationId,
          messageId: t.String({ pattern: '^[A-Za-z0-9_-]{1,80}$' }),
        },
        closed,
      ),
    ]),
  },
  closed,
);

export const knowledgeContent = t.Object(
  {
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
    markdown: text(bodyLimit),
    citations: t.Optional(
      t.Array(citation, {
        maxItems: 64,
        description:
          'Append native references. For revision targets use the public sourceSha256 as sha256. For a fact use the Global statement ID and its own rezics revision and release. The fact label is always neutral.',
      }),
    ),
  },
  closed,
);

/** The Markdown importer generates fresh block IDs. Replay of a command must send the same bytes. */
function stableMarkdown(markdown: string, profile: 'text' | 'blocks') {
  if (new TextEncoder().encode(markdown).length > bodyLimit)
    throw new AgentError('Choose a shorter Knowledge document.');
  const imported = fromMarkdown(markdown, profile);
  let index = 0;
  function stable(node: DocumentNode): DocumentNode {
    return {
      ...node,
      ...(node.attrs?.id ? { attrs: { ...node.attrs, id: 'block-' + ++index } } : {}),
      ...(node.content ? { content: node.content.map(stable) } : {}),
    };
  }
  return { imported, content: (imported.doc.content ?? []).map(stable) };
}

export function memoText(markdown: string) {
  const { imported, content } = stableMarkdown(markdown, 'text');
  const body = normalizeDocument({ ...imported, doc: { ...imported.doc, content } });
  if (!documentText(body).trim() || new TextEncoder().encode(serializeDocument(body)).length > bodyLimit)
    throw new AgentError('Provide nonblank memo text within the 2 MiB document limit.');
  return body;
}

export function prepareKnowledgeContent(input: Static<typeof knowledgeContent>) {
  const { markdown, citations = [], ...metadata } = input;
  if (new Set(citations.map((c) => c.id)).size !== citations.length)
    throw new AgentError('Give each Knowledge citation a distinct local ID.');
  const { imported, content } = stableMarkdown(markdown, 'blocks');
  const references: KnowledgeReference[] = [];
  for (const { label, ...reference } of citations) {
    references.push(reference);
    content.push({
      type: 'extensionBlock',
      attrs: {
        id: 'citation-' + reference.id,
        definition: 'rezics.knowledge.reference',
        version: '1',
        payload: { referenceId: reference.id },
        fallback: reference.target?.kind === 'fact' ? 'Catalogue fact' : label,
      },
    });
  }
  const body = normalizeDocument({ ...imported, doc: { ...imported.doc, content } });
  if (new TextEncoder().encode(serializeDocument(body)).length > bodyLimit)
    throw new AgentError('The prepared Knowledge document exceeds 2 MiB.');
  return { ...metadata, language: metadata.language ?? null, body, references };
}

type ReadDocument = { documentId: string; revisionId: string; canonicalBytes: string; sha256: string };

/** Verify the disclosed bytes. An exact public citation separately binds the immutable source digest. */
export async function unpackKnowledge<D extends ReadDocument>(value: D, documentId: string, revisionId?: string) {
  const { canonicalBytes, ...metadata } = value;
  if (value.documentId !== documentId || (revisionId !== undefined && value.revisionId !== revisionId))
    throw new AgentError('Knowledge document or revision differs from the requested selection.');
  if (canonicalBytes.length > Math.ceil(bodyLimit / 3) * 4) throw new AgentError('Knowledge response exceeds 2 MiB.');
  const bytes = Uint8Array.from(atob(canonicalBytes), (char) => char.charCodeAt(0));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), (part) => part.toString(16).padStart(2, '0')).join('');
  if (bytes.byteLength > bodyLimit || digest !== value.sha256)
    throw new AgentError('Knowledge document digest mismatch.');
  const body = parseCanonicalStoredDocument(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!body) throw new AgentError('Invalid canonical Knowledge document.');
  return { ...metadata, body };
}
