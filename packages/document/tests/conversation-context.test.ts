// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { conversationContext, shouldWakeConversationAgent } from '../src/conversation-context.ts';
import { parseConversation } from '../src/conversation.ts';
import { fromPlainText } from '../src/index.ts';

test('independent agents read their own path and directed replies without waking each other', () => {
  const turn = (id: string, participantId: string, parentId?: string) => ({
    id,
    participantId,
    body: fromPlainText('Answer ' + id),
    ...(parentId ? { parentId } : {}),
  });
  const conversation = parseConversation({
    version: 'rezics-conversation-v1',
    title: 'Echo',
    participants: [
      { id: 'a', kind: 'agent', displayName: 'A' },
      { id: 'b', kind: 'agent', displayName: 'B' },
      { id: 'u', kind: 'human', displayName: 'U' },
    ],
    messages: [
      turn('1', 'u'),
      turn('2', 'a', '1'),
      turn('3', 'b', '2'),
      { ...turn('4', 'b', '3'), addressedTo: ['a'] },
      { ...turn('5', 'u', '4'), replyTo: '2' },
      turn('6', 'u', '1'),
    ],
  });
  const options = { messageId: '5', agentId: 'a' };
  const normal = conversationContext(conversation, options);
  expect(normal.messages.map((m) => m.id)).toEqual(['1', '2', '4', '5']);
  expect(normal.truncated).toBe(false);
  const budget = conversationContext(conversation, { ...options, limit: 2, include: ['3'] });
  expect(budget.messages.map((m) => m.id)).toEqual(['3', '5']);
  expect(budget.truncated).toBe(true);
  expect(shouldWakeConversationAgent(conversation, '4', 'a')).toBe(false);
  expect(shouldWakeConversationAgent(conversation, '5', 'a')).toBe(true);
  expect(shouldWakeConversationAgent(conversation, '5', 'b')).toBe(false);
  expect(conversationContext(conversation, { ...options, maxCharacters: 3 }).messages.map((m) => m.text)).toEqual([
    'Ans',
  ]);
});
