import { branchIds, parseConversation, projectConversation, type Conversation } from '@rezics/document/conversation';
import type { ConversationImport } from '@rezics/conversation-export';

export const scopes = {
  all: 'Entire conversation',
  branch: 'Branch through message',
  pair: 'Message and its parent',
  single: 'One message',
  chosen: 'Selected messages',
};
export type Plan = {
  scope: keyof typeof scopes;
  focus: string;
  chosen: Set<string>;
  title: string;
  anonymous: boolean;
  prompts: boolean;
  answers: boolean;
  models: boolean;
  citations: boolean;
  attachments: boolean;
  replacements: Array<{ find: string; replace: string }>;
};
export function plan(item: ConversationImport): Plan {
  const messages = item.conversation.messages;
  const current = messages.find((m) => m.id === item.currentId);
  // A provider's visible path can omit other replies and their attachments.
  const partial = current && branchIds(messages, current.id).length < messages.length;
  return {
    scope: partial ? 'branch' : 'all',
    focus: current?.id ?? messages.at(-1)!.id,
    chosen: new Set(),
    title: item.conversation.title,
    anonymous: false,
    prompts: true,
    answers: true,
    models: true,
    citations: true,
    attachments: true,
    replacements: [],
  };
}

export function selection(item: ConversationImport, options: Plan) {
  const input = item.conversation;
  const { scope, focus, chosen, answers, prompts } = options;
  const target = input.messages.find((m) => m.id === focus);
  if (!target) throw new Error('Choose a message.');
  const ids =
    scope === 'all'
      ? undefined
      : scope === 'chosen'
        ? chosen
        : new Set(
            scope === 'branch'
              ? branchIds(input.messages, focus)
              : scope === 'pair'
                ? [focus, target.parentId]
                : [focus],
          );
  const kind = new Map(input.participants.map((p) => [p.id, p.kind]));
  const eligible = (m: Conversation['messages'][number]) =>
    (prompts || kind.get(m.participantId) === 'agent') && (answers || kind.get(m.participantId) !== 'agent');
  const messageIds = input.messages.filter((m) => (!ids || ids.has(m.id)) && eligible(m)).map((m) => m.id);
  return { messageIds, eligible };
}

export function project(item: ConversationImport, options: Plan): ConversationImport {
  const input = item.conversation;
  const { anonymous, title, models, citations, attachments } = options;
  const { messageIds } = selection(item, options);
  if (!messageIds.length) throw new Error('Include at least one message.');
  if (!title.trim()) throw new Error('Enter a title.');
  const replacements = options.replacements.filter((rule) => rule.find);
  if (
    messageIds.length === input.messages.length &&
    title === input.title &&
    !anonymous &&
    !replacements.length &&
    models &&
    citations &&
    attachments
  )
    return item;
  const conversation = projectConversation(input, {
    title,
    messageIds,
    anonymous,
    replacements,
    edited: !models || !citations || !attachments || title !== input.title,
  });
  for (const turn of conversation.messages) {
    if (!models) delete turn.generation;
    if (!citations) delete turn.references;
    if (!attachments) delete turn.attachments;
  }
  const visible = new Set(messageIds);
  const media =
    anonymous || !attachments || replacements.length ? [] : item.media?.filter((m) => visible.has(m.messageId));
  return {
    conversation: parseConversation(conversation),
    warnings: item.warnings,
    ...(!anonymous && item.currentId && visible.has(item.currentId) ? { currentId: item.currentId } : {}),
    ...(media?.length ? { media } : {}),
  };
}
