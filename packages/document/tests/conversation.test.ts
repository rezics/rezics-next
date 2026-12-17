// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { documentText, fromPlainText } from '../src/index.ts';
import {
  conversationSubjects,
  forkConversation,
  parseConversation,
  projectConversation,
  type Conversation,
  type ConversationSelection,
} from '../src/conversation.ts';

const model = '0193f000-0000-7000-8000-000000000010';
const person = '0193f000-0000-7000-8000-000000000011';
const link = { title: 'Private citation', url: 'https://example.com/private' };
const record: Conversation = {
  version: 'rezics-conversation-v1',
  title: 'Private debate',
  description: 'Private introduction',
  source: link.url,
  participants: [
    { id: 'founder', displayName: 'Private name', kind: 'human', subjectId: person },
    { id: 'bot', displayName: 'Private assistant', kind: 'agent', subjectId: person },
    { id: 'third', displayName: 'Private guest', kind: 'human' },
  ],
  messages: [
    { id: 'ask', participantId: 'founder', addressedTo: ['bot', 'third'], body: fromPlainText('A+B asks why.') },
    { id: 'wrong', parentId: 'ask', participantId: 'third', body: fromPlainText('Private guess') },
    {
      id: 'answer',
      participantId: 'bot',
      parentId: 'ask',
      replyTo: 'wrong',
      body: fromPlainText('Look here.'),
      generation: { modelSubjectId: model, provenance: 'imported', durationMs: 777 },
      createdAt: '2025-01-01T00:00:00Z',
      attachments: [link],
      references: [link],
      activities: [{ title: 'Private trace' }],
    },
  ],
};
const selection: ConversationSelection = {
  title: 'Research',
  anonymous: true,
  edited: false,
  messageIds: ['answer', 'ask'],
  replacements: [
    { find: 'A+B', replace: 'Someone' },
    { find: 'Someone', replace: 'Twice' },
  ],
};

test('selection rewrites private anchors and addressed recipients without filling gaps from hidden replies', () => {
  const input = structuredClone(record);
  const block = input.messages[2]!.body.doc.content![0]!;
  block.attrs = { id: 'Private block' };
  block.content![0]!.marks = [{ type: 'link', attrs: { href: link.url } }];
  const result = projectConversation(input, selection);
  const json = JSON.stringify(result);
  for (const privateText of ['Private', 'private', 'founder', 'bot', '777', person, '2025-01-01', 'wrong', 'third'])
    expect(json).not.toContain(privateText);
  expect(result.messages).toHaveLength(2);
  expect(projectConversation(result, { ...selection, messageIds: ['m1', 'm2'], replacements: [] })).toMatchObject({
    edited: true,
    excerpt: true,
  });
  expect(result.participants).toHaveLength(2);
  expect(documentText(result.messages[0]!.body)).toBe('Someone asks why.');
  expect(result.messages[0]!.addressedTo).toEqual(['p2']);
  expect(result.messages[1]!.parentId).toBe('m1');
  expect(result.messages[1]!.replyTo).toBeUndefined();
  expect([...conversationSubjects(result)]).toEqual([[model, new Set(['generatedBy'])]]);
  expect(block.attrs.id).toBe('Private block');
  expect(projectConversation(input, selection)).toEqual(result);
});

test('fork follows parent ancestry, even when a directed reply names the alternate answer', () => {
  const source = {
    id: crypto.randomUUID(),
    revisionId: crypto.randomUUID(),
    conversation: record,
    anonymous: false,
    edited: false,
    excerpt: false,
  };
  const fork = forkConversation(source, 'answer');
  expect(fork.messages.map((m) => m.id)).toEqual(['ask', 'answer']);
  expect(fork.messages[1]?.replyTo).toBeUndefined();
  expect(fork.forkOf).toEqual({ id: source.id, revisionId: source.revisionId, messageId: 'answer' });
  expect(fork.messages[1]?.attachments).toEqual([link]);
});

test('invalid order, generation attribution, local links and undeclared source data fail closed', () => {
  for (const patch of [
    { parentId: 'answer' },
    { replyTo: 'missing' },
    { addressedTo: ['missing'] },
    { participantId: 'founder' },
    { attachments: [{ ...link, url: 'file:///private' }] },
    { raw: 'hidden' },
  ]) {
    expect(() =>
      parseConversation({ ...record, messages: [...record.messages.slice(0, 2), { ...record.messages[2], ...patch }] }),
    ).toThrow();
  }
  expect(() => projectConversation(record, { ...selection, messageIds: ['ask', 'ask'] })).toThrow();
});

test('a replacement spans adjacent formatting runs without changing the surrounding words', () => {
  const draft = structuredClone(record);
  draft.messages[0]!.body.doc.content![0]!.content = [
    { type: 'text', text: 'A+' },
    { type: 'text', text: 'B asks', marks: [{ type: 'bold' }] },
    { type: 'text', text: ' why.' },
  ];
  const result = projectConversation(draft, selection);
  expect(documentText(result.messages[0]!.body)).toBe('Someone asks why.');
  expect(result.messages[0]!.body.doc.content![0]!.content![1]?.marks).toEqual([{ type: 'bold' }]);
});
