import type { Conversation } from '@rezics/document/conversation';

export function presentation(conversation: Conversation) {
  const speakers = new Map(conversation.participants.map((p) => [p.id, p]));
  const messages = conversation.messages.map((message) => {
    const speaker = speakers.get(message.participantId)!;
    const model = message.generation;
    const details = [
      message.id,
      speaker.id,
      message.createdAt,
      message.addressedTo?.length && 'To ' + message.addressedTo.join(', '),
      model?.sourceModelName ?? model?.modelReleaseSubjectId ?? model?.modelSubjectId,
      model?.reasoningEffort,
      model?.durationMs != null && model.durationMs + ' ms',
      model?.inputTokens != null && model.inputTokens + ' input tokens',
      model?.outputTokens != null && model.outputTokens + ' output tokens',
    ]
      .filter(Boolean)
      .join(' · ');
    const edges = [
      ...(message.parentId ? [{ kind: 'Parent', id: message.parentId }] : []),
      ...(message.replyTo ? [{ kind: 'Reply to', id: message.replyTo }] : []),
    ];
    const links = [
      ...(message.references ?? []).map((link) => ({ kind: 'Source', ...link })),
      ...(message.attachments ?? []).map((link) => ({ kind: 'Attachment', ...link })),
    ];
    const activities = (message.activities ?? []).map((a) => [a.title, a.detail].filter(Boolean).join(' — '));
    return { id: message.id, speaker, details, edges, links, activities, doc: message.body.doc };
  });
  const info = [conversation.source, conversation.edited && 'Edited', conversation.excerpt && 'Excerpt']
    .filter(Boolean)
    .join(' · ');
  return {
    title: conversation.title,
    language: conversation.language,
    info,
    description: conversation.description,
    messages,
  };
}
export type Presentation = ReturnType<typeof presentation>;

export function xml(text: string) {
  return text
    .replace(/[^\t\r\n\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '�')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function fence(text: string, min = 3) {
  let length = min;
  for (const match of text.matchAll(/\x60+/g)) length = Math.max(length, match[0].length + 1);
  return '\x60'.repeat(length);
}
