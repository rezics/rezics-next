// SPDX-License-Identifier: Apache-2.0
import type { Conversation, ConversationMessage } from './conversation.ts';
import { documentText } from './snapshot.ts';

export interface ConversationContextOptions {
  messageId: string;
  agentId?: string;
  include?: readonly string[];
  limit?: number;
  maxCharacters?: number;
}

function directedTo(message: ConversationMessage, agentId: string, messages: Map<string, ConversationMessage>) {
  return (
    message.addressedTo?.includes(agentId) ||
    (message.replyTo !== undefined && messages.get(message.replyTo)?.participantId === agentId)
  );
}

/** Select text from an already authorized read. This is a context budget, never an access decision. */
export function conversationContext(
  conversation: Conversation,
  { messageId, agentId, include = [], limit = 16, maxCharacters = 16000 }: ConversationContextOptions,
) {
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    include.length > 100 ||
    !Number.isInteger(maxCharacters) ||
    maxCharacters < 1 ||
    maxCharacters > 64000
  )
    throw new RangeError('Invalid context budget.');
  const participants = new Map(conversation.participants.map((person) => [person.id, person]));
  const messages = new Map(conversation.messages.map((message) => [message.id, message]));
  if (agentId !== undefined && participants.get(agentId)?.kind !== 'agent') throw new TypeError('Unknown agent.');
  if (!messages.has(messageId) || include.some((id) => !messages.has(id))) throw new TypeError('Unknown message.');

  const selected = new Set([messageId, ...include]);
  const visited = new Set<string>();
  let parent = messages.get(messageId)?.parentId;
  while (parent) {
    const message = messages.get(parent);
    if (!message || visited.has(parent)) throw new TypeError('Invalid branch.');
    visited.add(parent);
    const kind = participants.get(message.participantId)?.kind;
    if (
      kind === 'human' ||
      (agentId && (message.participantId === agentId || (kind === 'agent' && directedTo(message, agentId, messages))))
    )
      selected.add(parent);
    parent = message.parentId;
  }

  // Give explicitly selected turns first claim on space, then fill from recent ancestry.
  let remaining = maxCharacters;
  const visible = new Map<string, string>();
  let truncated = false;
  for (const id of selected) {
    if (!remaining || visible.size === limit) {
      truncated = true;
      break;
    }
    const text = documentText(messages.get(id)!.body);
    let end = Math.min(remaining, text.length);
    if (end < text.length) {
      if (/[\ud800-\udbff]/.test(text[end - 1]!)) end--;
      truncated = true;
    }
    visible.set(id, text.slice(0, end));
    remaining -= end;
  }
  return {
    truncated,
    messages: conversation.messages
      .filter((turn) => visible.has(turn.id))
      .map(({ id, participantId }) => ({
        id,
        participantId,
        displayName: participants.get(participantId)!.displayName,
        text: visible.get(id)!,
      })),
  };
}

/** Only a direct human request is a wake candidate. Automated speakers cannot trigger each other by default. */
export function shouldWakeConversationAgent(conversation: Conversation, messageId: string, agentId: string) {
  const messages = new Map(conversation.messages.map((message) => [message.id, message]));
  const target = messages.get(messageId);
  return (
    !!target &&
    conversation.participants.some((person) => person.id === agentId && person.kind === 'agent') &&
    conversation.participants.some((person) => person.id === target.participantId && person.kind === 'human') &&
    directedTo(target, agentId, messages)
  );
}
