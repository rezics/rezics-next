// SPDX-License-Identifier: Apache-2.0
import type { DocumentSnapshot } from './snapshot.ts';

export interface ConversationParticipant {
  id: string;
  kind: 'human' | 'agent' | 'tool' | 'unknown';
  displayName: string;
  subjectId?: string;
  role?: string;
}
export interface ConversationGeneration {
  modelSubjectId?: string;
  modelReleaseSubjectId?: string;
  applicationSubjectId?: string;
  sourceModelName?: string;
  reasoningEffort?: string;
  durationMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  provenance: 'imported' | 'declared';
}
export interface ConversationMessage {
  id: string;
  participantId: string;
  parentId?: string;
  replyTo?: string;
  addressedTo?: string[];
  body: DocumentSnapshot;
  createdAt?: string;
  generation?: ConversationGeneration;
  subjectIds?: string[];
  references?: { title: string; url: string }[];
  activities?: { title: string; detail?: string }[];
  attachments?: { title: string; url: string }[];
}
export interface Conversation {
  version: 'rezics-conversation-v1';
  title: string;
  description?: string;
  language?: string;
  source?: string;
  subjectIds?: string[];
  participants: ConversationParticipant[];
  messages: ConversationMessage[];
  forkOf?: { id: string; revisionId: string; messageId: string };
}
export interface ConversationSelection {
  messageIds: string[];
  anonymous: boolean;
  edited: boolean;
  title: string;
  replacements?: { find: string; replace: string }[];
}
export interface ConversationReceipt {
  id: string;
  revisionId: string;
  publicationId: string | null;
  publicId: string | null;
}
export interface ConversationDraft extends ConversationReceipt {
  conversation: Conversation;
}
export interface ConversationSummary {
  id: string;
  revisionId: string;
  title: string;
  messageCount: number;
}
export interface PublishedConversation {
  id: string;
  revisionId: string;
  conversation: Conversation;
  anonymous: boolean;
  edited: boolean;
  excerpt: boolean;
}

import { Check } from 'typebox/schema';
import * as t from './schema-builders.ts';
import { normalizeDocument, parseDocument, type DocumentNode } from './snapshot.ts';

const closed = { additionalProperties: false };
const key = t.String({ pattern: '^[A-Za-z0-9_-]{1,80}$' });
const uuid = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const label = t.String({ maxLength: 512, pattern: '\\S' });
const note = t.String({ maxLength: 8192 });
const subjects = t.Optional(t.Array(uuid, { maxItems: 64, uniqueItems: true }));
const links = t.Optional(
  t.Array(t.Object({ title: label, url: t.String({ maxLength: 2048 }) }, closed), { maxItems: 32 }),
);
const count = t.Optional(t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }));
const participant = t.Object(
  {
    id: key,
    kind: t.Union(['human', 'agent', 'tool', 'unknown'].map((k) => t.Literal(k))),
    displayName: label,
    subjectId: t.Optional(uuid),
    role: t.Optional(label),
  },
  closed,
);
const generation = t.Object(
  {
    modelSubjectId: t.Optional(uuid),
    modelReleaseSubjectId: t.Optional(uuid),
    applicationSubjectId: t.Optional(uuid),
    sourceModelName: t.Optional(label),
    provenance: t.Union([t.Literal('imported'), t.Literal('declared')]),
    reasoningEffort: t.Optional(label),
    durationMs: count,
    inputTokens: count,
    outputTokens: count,
  },
  closed,
);
const message = t.Object(
  {
    id: key,
    participantId: key,
    parentId: t.Optional(key),
    replyTo: t.Optional(key),
    addressedTo: t.Optional(t.Array(key, { maxItems: 32, uniqueItems: true })),
    body: t.Unknown(),
    createdAt: t.Optional(t.String({ maxLength: 64, pattern: '^\\d{4}-\\d{2}-\\d{2}T.*(Z|[+-]\\d{2}:\\d{2})$' })),
    generation: t.Optional(generation),
    subjectIds: subjects,
    references: links,
    attachments: links,
    activities: t.Optional(t.Array(t.Object({ title: label, detail: t.Optional(note) }, closed), { maxItems: 32 })),
  },
  closed,
);
export const conversationSchema = t.Object(
  {
    version: t.Literal('rezics-conversation-v1'),
    title: label,
    description: t.Optional(note),
    language: t.Optional(t.String({ maxLength: 64, pattern: '^[a-zA-Z]{1,8}(-[a-zA-Z0-9]{1,8})*$' })),
    source: t.Optional(label),
    subjectIds: subjects,
    participants: t.Array(participant, { minItems: 1, maxItems: 128 }),
    messages: t.Array(message, { minItems: 1, maxItems: 2000 }),
    forkOf: t.Optional(t.Object({ id: uuid, revisionId: uuid, messageId: key }, closed)),
  },
  closed,
);
export const conversationSelectionSchema = t.Object(
  {
    title: label,
    messageIds: t.Array(key, { minItems: 1, maxItems: 2000 }),
    anonymous: t.Boolean(),
    edited: t.Boolean(),
    replacements: t.Optional(
      t.Array(
        t.Object({ find: t.String({ minLength: 1, maxLength: 256 }), replace: t.String({ maxLength: 256 }) }, closed),
        { maxItems: 32 },
      ),
    ),
  },
  closed,
);
export const conversationByteLimit = 2 * 1024 * 1024;

function requireValid(ok: unknown, field: string): asserts ok {
  if (!ok) throw new TypeError('Invalid conversation ' + field);
}
function bound(value: unknown) {
  const json = JSON.stringify(value);
  requireValid(json && new TextEncoder().encode(json).length <= conversationByteLimit, 'size');
  const visit = (item: unknown, depth: number) => {
    requireValid(depth <= 80, 'depth');
    if (typeof item === 'string') requireValid(!item.includes('\0') && !/[\uD800-\uDFFF]/u.test(item), 'text');
    if (item && typeof item === 'object') for (const child of Object.values(item)) visit(child, depth + 1);
  };
  visit(value, 0);
}

function link(value: unknown) {
  requireValid(typeof value === 'string' && /^https?:\/\//i.test(value) && value.length <= 2048, 'URL');
  const url = new URL(value);
  requireValid(!url.username && !url.password, 'URL credentials');
}

function checkNode(node: DocumentNode) {
  // Imported records cannot claim native account mentions, opaque components or media grants.
  requireValid(
    !['image', 'media', 'mention', 'extensionBlock', 'extensionInline'].includes(node.type),
    'embedded resource',
  );
  for (const mark of node.marks ?? []) if (mark.type === 'link') link(mark.attrs?.href);
  node.content?.forEach(checkNode);
}

export type ConversationRole = 'about' | 'generatedBy' | 'participant' | 'application';
export function conversationSubjects(record: Conversation) {
  const edges = new Map<string, Set<ConversationRole>>();
  const add = (id: string | undefined, role: ConversationRole) => {
    if (!id) return;
    if (!edges.has(id)) edges.set(id, new Set());
    edges.get(id)!.add(role);
  };
  for (const id of record.subjectIds ?? []) add(id, 'about');
  for (const speaker of record.participants) add(speaker.subjectId, 'participant');
  for (const turn of record.messages) {
    for (const id of turn.subjectIds ?? []) add(id, 'about');
    add(turn.generation?.modelSubjectId, 'generatedBy');
    add(turn.generation?.modelReleaseSubjectId, 'generatedBy');
    add(turn.generation?.applicationSubjectId, 'application');
  }
  return edges;
}

export function parseConversation(value: unknown): Conversation {
  bound(value);
  requireValid(Check(conversationSchema, value), 'format');
  const record = value as Conversation;
  const speakers = new Map(record.participants.map((p) => [p.id, p.kind]));
  requireValid(speakers.size === record.participants.length, 'participant IDs');
  const seen = new Set<string>();
  for (const turn of record.messages) {
    requireValid(!seen.has(turn.id) && speakers.has(turn.participantId), 'message identity');
    for (const target of [turn.replyTo, turn.parentId])
      requireValid(target === undefined || seen.has(target), 'message order');
    requireValid(turn.addressedTo?.every((id) => speakers.has(id)) ?? true, 'addressed speaker');
    requireValid(!turn.generation || speakers.get(turn.participantId) === 'agent', 'generation speaker');
    requireValid(!turn.createdAt || Number.isFinite(Date.parse(turn.createdAt)), 'message time');
    for (const item of [...(turn.references ?? []), ...(turn.attachments ?? [])]) link(item.url);
    checkNode(parseDocument(turn.body).doc);
    seen.add(turn.id);
  }
  requireValid(conversationSubjects(record).size <= 64, 'Subject count');
  return record;
}

function redactor(selection: ConversationSelection) {
  // One pass, literal replacements. A replacement is never input to the next rule.
  const rules = new Map(selection.replacements?.map(({ find, replace }) => [find, replace]));
  let remaining = conversationByteLimit;
  const alternatives = [...rules.keys()].sort((a, b) => b.length - a.length).map((term) => RegExp.escape(term));
  const pattern = rules.size ? new RegExp(alternatives.join('|'), 'gu') : null;
  return (text: string) => {
    if (!pattern) return text;
    remaining -= text.length;
    requireValid(remaining >= 0, 'replacement size');
    return text.replace(pattern, (match) => {
      const value = rules.get(match)!;
      remaining += match.length - value.length;
      requireValid(remaining >= 0, 'replacement size');
      return value;
    });
  };
}

function publicDocument(snapshot: DocumentSnapshot, redact: (s: string) => string, anonymous: boolean) {
  let index = 0;
  const labels = new Map<string, string>();
  function project(node: DocumentNode): DocumentNode[] {
    if (node.text !== undefined) {
      node.text = redact(node.text);
      if (!node.text) return [];
    }
    if (anonymous) {
      if (node.type === 'doc') delete node.attrs;
      if (node.marks) node.marks = node.marks.filter((mark) => !mark.attrs || !Object.keys(mark.attrs).length);
      if (node.attrs) {
        if (node.attrs.id) node.attrs.id = 'b' + ++index;
        if (typeof node.attrs.label === 'string') {
          if (!labels.has(node.attrs.label)) labels.set(node.attrs.label, 'n' + (labels.size + 1));
          node.attrs.label = labels.get(node.attrs.label)!;
        }
        for (const name of ['lang', 'language', 'dir']) delete node.attrs[name];
      }
    }
    if (typeof node.attrs?.rt === 'string') node.attrs.rt = redact(node.attrs.rt);
    if (node.content) node.content = node.content.flatMap(project);
    return [node];
  }
  const copy = structuredClone(snapshot);
  project(copy.doc);
  return normalizeDocument(copy);
}

/** Preserve source order even for an unordered selection. Never splice through an omitted parent. */
export function projectConversation(input: Conversation, selection: ConversationSelection): Conversation {
  parseConversation(input);
  bound(selection);
  requireValid(Check(conversationSelectionSchema, selection), 'selection');
  const chosen = new Set(selection.messageIds);
  const turns = input.messages.filter((m) => chosen.has(m.id));
  requireValid(turns.length === selection.messageIds.length, 'selection IDs');
  const redact = redactor(selection);
  const { anonymous } = selection;
  const ids = new Map(turns.map((m, i) => [m.id, anonymous ? 'm' + (i + 1) : m.id]));
  const used = new Set(turns.map((m) => m.participantId));
  const speakers = new Map<string, string>();
  const participants = input.participants
    .filter((p) => used.has(p.id))
    .map((p, i) => {
      const id = anonymous ? 'p' + (i + 1) : p.id;
      speakers.set(p.id, id);
      if (!anonymous) return { ...p, displayName: redact(p.displayName) };
      if (p.kind === 'agent')
        return {
          id,
          kind: p.kind,
          displayName: 'Agent ' + (i + 1),
          ...(p.subjectId ? { subjectId: p.subjectId } : {}),
        };
      return { id, kind: p.kind, displayName: (p.kind === 'tool' ? 'Tool ' : 'Participant ') + (i + 1) };
    });
  const messages = turns.map((m) => {
    const { parentId, replyTo, createdAt, activities, references, attachments, generation } = m;
    return {
      id: ids.get(m.id)!,
      participantId: speakers.get(m.participantId)!,
      ...(m.addressedTo
        ? { addressedTo: m.addressedTo.flatMap((target) => (speakers.has(target) ? [speakers.get(target)!] : [])) }
        : {}),
      body: publicDocument(m.body, redact, anonymous),
      ...(parentId && ids.has(parentId) ? { parentId: ids.get(parentId)! } : {}),
      ...(replyTo && ids.has(replyTo) ? { replyTo: ids.get(replyTo)! } : {}),
      ...(m.subjectIds ? { subjectIds: m.subjectIds } : {}),
      ...(generation
        ? {
            generation: anonymous
              ? {
                  provenance: generation.provenance,
                  ...(generation.modelSubjectId ? { modelSubjectId: generation.modelSubjectId } : {}),
                  ...(generation.modelReleaseSubjectId
                    ? { modelReleaseSubjectId: generation.modelReleaseSubjectId }
                    : {}),
                  ...(generation.applicationSubjectId ? { applicationSubjectId: generation.applicationSubjectId } : {}),
                  ...(generation.sourceModelName ? { sourceModelName: redact(generation.sourceModelName) } : {}),
                  ...(generation.reasoningEffort ? { reasoningEffort: redact(generation.reasoningEffort) } : {}),
                }
              : generation,
          }
        : {}),
      ...(!anonymous && createdAt ? { createdAt } : {}),
      ...(!anonymous && activities
        ? {
            activities: activities.map((a) => ({
              title: redact(a.title),
              ...(a.detail ? { detail: redact(a.detail) } : {}),
            })),
          }
        : {}),
      ...(!anonymous && references ? { references } : {}),
      ...(!anonymous && attachments ? { attachments } : {}),
    };
  });
  return parseConversation({
    version: input.version,
    title: redact(selection.title),
    participants,
    messages,
    ...(input.language ? { language: input.language } : {}),
    ...(input.subjectIds ? { subjectIds: input.subjectIds } : {}),
    ...(!anonymous && input.source ? { source: input.source } : {}),
    ...(!anonymous && input.description ? { description: redact(input.description) } : {}),
    ...(!anonymous && input.forkOf ? { forkOf: input.forkOf } : {}),
  });
}

/** Only the selected ancestry enters the new working copy. Replies are independent of branch structure. */
export function forkConversation(source: PublishedConversation, messageId: string): Conversation {
  const input = parseConversation(source.conversation);
  const byId = new Map(input.messages.map((m) => [m.id, m]));
  let turn = byId.get(messageId);
  requireValid(turn, 'fork point');
  const messageIds: string[] = [];
  while (turn) {
    messageIds.push(turn.id);
    turn = turn.parentId ? byId.get(turn.parentId) : undefined;
  }
  const branch = projectConversation(input, { messageIds, anonymous: false, edited: false, title: input.title });
  return structuredClone(
    parseConversation({ ...branch, forkOf: { id: source.id, revisionId: source.revisionId, messageId } }),
  );
}
