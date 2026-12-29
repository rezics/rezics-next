// SPDX-License-Identifier: Apache-2.0
import { Check } from 'typebox/schema';
import * as t from './schema-builders.ts';
import {
  CoreSnapshotSchema,
  normalizeDocument,
  parseDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from './snapshot.ts';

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
  /** The portable source may already be an edited selection. Preserve that disclosure on re-publication. */
  edited?: true;
  excerpt?: true;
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
    kind: t.Union([t.Literal('human'), t.Literal('agent'), t.Literal('tool'), t.Literal('unknown')]),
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
    // The shared wire schema checks the envelope. parseConversation checks the selected document profile.
    body: t.Unsafe<DocumentSnapshot>(CoreSnapshotSchema),
    createdAt: t.Optional(t.String({ maxLength: 64, pattern: '^\\d{4}-\\d{2}-\\d{2}T.*(Z|[+-]\\d{2}:\\d{2})$' })),
    generation: t.Optional(generation),
    subjectIds: subjects,
    references: links,
    attachments: links,
    activities: t.Optional(t.Array(t.Object({ title: label, detail: t.Optional(note) }, closed), { maxItems: 32 })),
  },
  closed,
);
export const conversationAppendSchema = t.Object(
  {
    expectedRevisionId: uuid,
    participants: t.Optional(t.Array(participant, { maxItems: 128 })),
    messages: t.Array(message, { minItems: 1, maxItems: 2000 }),
  },
  closed,
);

export const conversationSchema = t.Object(
  {
    version: t.Literal('rezics-conversation-v1'),
    title: label,
    description: t.Optional(note),
    edited: t.Optional(t.Literal(true)),
    excerpt: t.Optional(t.Literal(true)),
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
    !['image', 'media', 'video', 'mention', 'extensionBlock', 'extensionInline'].includes(node.type),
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
  // Adjacent Document text runs can split a single name across bold, italic or link marks.
  // Place replacement text in the first affected run, preserving other runs and their marks.
  function replaceRuns(parts: string[]): string[] {
    if (!pattern || parts.length === 0) return parts;
    const text = parts.join('');

    remaining -= text.length;
    requireValid(remaining >= 0, 'replacement size');
    const fragments: string[][] = parts.map(() => []);
    let position = 0;
    let run = 0;
    let end = parts[0]!.length;
    function advance(until: number, copy: boolean) {
      while (position < until) {
        const stop = Math.min(until, end);
        if (copy && stop > position) fragments[run]!.push(text.slice(position, stop));
        position = stop;
        if (position === end && run + 1 < parts.length) end += parts[++run]!.length;
      }
    }
    for (const match of text.matchAll(pattern)) {
      advance(match.index, true);
      const value = rules.get(match[0])!;
      remaining += match[0].length - value.length;
      requireValid(remaining >= 0, 'replacement size');
      fragments[run]!.push(value);
      advance(match.index + match[0].length, false);
    }
    advance(text.length, true);
    return fragments.map((group) => group.join(''));
  }
  function redact(text: string) {
    return replaceRuns([text])[0]!;
  }
  return { redact, replaceRuns };
}

function publicDocument(
  snapshot: DocumentSnapshot,
  { redact, replaceRuns }: ReturnType<typeof redactor>,
  anonymous: boolean,
) {
  let index = 0;
  const labels = new Map<string, string>();
  function project(node: DocumentNode): DocumentNode[] {
    if (node.text === '') return [];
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
    if (node.content) {
      const children = node.content;
      for (let start = 0; start < children.length;) {
        if (children[start]!.text === undefined) {
          start++;
          continue;
        }
        let end = start + 1;
        while (end < children.length && children[end]!.text !== undefined) end++;
        const parts = replaceRuns(children.slice(start, end).map((child) => child.text!));
        for (const [offset, text] of parts.entries()) children[start + offset]!.text = text;
        start = end;
      }
      node.content = children.flatMap(project);
    }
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
  const rules = redactor(selection);
  const { redact } = rules;
  const { anonymous } = selection;
  const ids = new Map(turns.map((m, i) => [m.id, anonymous ? 'm' + (i + 1) : m.id]));
  const used = new Set(turns.map((m) => m.participantId));
  const speakers = new Map<string, string>();
  const participants = input.participants
    .filter((p) => used.has(p.id))
    .map((p, i) => {
      const id = anonymous ? 'p' + (i + 1) : p.id;
      speakers.set(p.id, id);
      if (!anonymous) return { ...p, displayName: redact(p.displayName), ...(p.role ? { role: redact(p.role) } : {}) };
      if (p.kind === 'agent')
        return {
          id,
          kind: p.kind,
          displayName: 'Agent ' + (i + 1),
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
      body: publicDocument(m.body, rules, anonymous),
      ...(parentId && ids.has(parentId) ? { parentId: ids.get(parentId)! } : {}),
      ...(replyTo && ids.has(replyTo) ? { replyTo: ids.get(replyTo)! } : {}),
      ...(m.subjectIds ? { subjectIds: m.subjectIds } : {}),
      ...(generation
        ? {
            generation: {
              ...(!anonymous ? generation : {}),
              provenance: generation.provenance,
              ...(generation.modelSubjectId ? { modelSubjectId: generation.modelSubjectId } : {}),
              ...(generation.modelReleaseSubjectId ? { modelReleaseSubjectId: generation.modelReleaseSubjectId } : {}),
              ...(generation.applicationSubjectId ? { applicationSubjectId: generation.applicationSubjectId } : {}),
              ...(generation.sourceModelName ? { sourceModelName: redact(generation.sourceModelName) } : {}),
              ...(generation.reasoningEffort ? { reasoningEffort: redact(generation.reasoningEffort) } : {}),
            },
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
      ...(!anonymous && references
        ? { references: references.map((item) => ({ ...item, title: redact(item.title) })) }
        : {}),
      ...(!anonymous && attachments
        ? { attachments: attachments.map((item) => ({ ...item, title: redact(item.title) })) }
        : {}),
    };
  });
  return parseConversation({
    version: input.version,
    title: redact(selection.title),
    ...(input.edited || selection.edited || selection.replacements?.length ? { edited: true } : {}),
    ...(input.excerpt || turns.length < input.messages.length ? { excerpt: true } : {}),
    participants,
    messages,
    ...(input.language ? { language: input.language } : {}),
    ...(input.subjectIds ? { subjectIds: input.subjectIds } : {}),
    ...(!anonymous && input.source ? { source: redact(input.source) } : {}),
    ...(!anonymous && input.description ? { description: redact(input.description) } : {}),
    ...(!anonymous && input.forkOf ? { forkOf: input.forkOf } : {}),
  });
}

/** Only the selected ancestry enters the new working copy. Replies are independent of branch structure. */
export function forkConversation(source: PublishedConversation, messageId: string): Conversation {
  const input = parseConversation(source.conversation);
  const messageIds = branchIds(input.messages, messageId);
  const branch = projectConversation(input, { messageIds, anonymous: false, edited: false, title: input.title });
  return structuredClone(
    parseConversation({ ...branch, forkOf: { id: source.id, revisionId: source.revisionId, messageId } }),
  );
}

/** Parent history determines branch selection. A reply alone never includes the replied-to turn. */
export function branchIds(messages: readonly ConversationMessage[], leafId: string) {
  requireValid(
    messages.some((message) => message.id === leafId),
    'fork point',
  );
  const history = new Set([leafId]);
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (history.has(message.id) && message.parentId) history.add(message.parentId);
  }
  return messages.filter((message) => history.has(message.id)).map((message) => message.id);
}
