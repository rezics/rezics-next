import type { Conversation } from '@rezics/document/conversation';
import type { TranscriptFile } from './transcript-file';

export type Turn = { source: number; id: string; body: string };
type Exchange = { answer: Turn; prompt?: Turn; missing?: boolean };

// Resolve the nearest human on the original parent path before checking the
// selection. An excluded question must not be replaced with an earlier one.
export function exchanges(conversation: Conversation, { text, turns }: TranscriptFile) {
  const roles = new Map(conversation.participants.map(({ id, kind }) => [id, kind]));
  const included = new Map<string, Turn>();
  for (const { source, bodyStart, bodyEnd } of turns) {
    const { id } = conversation.messages[source - 1]!;
    // Skip just the generated heading. Lines that look like headings in the body are ordinary text.
    const body = text.slice(bodyStart, bodyEnd).trim();
    included.set(id, { source, id, body });
  }
  const nearest = new Map<string, string | undefined>();
  const shared = new Set<string>();
  const rows: Exchange[] = [];
  for (const { id, parentId, participantId } of conversation.messages) {
    const role = roles.get(participantId);
    const human = parentId && nearest.get(parentId);
    nearest.set(id, role === 'human' ? id : human);
    const answer = included.get(id);
    if (!answer) continue;
    const prompt = role === 'agent' && human && included.get(human);
    if (prompt) {
      shared.add(prompt.id);
      rows.push({ answer, prompt });
    } else rows.push({ answer, missing: role === 'agent' });
  }
  return { rows: rows.filter(({ answer }) => !shared.has(answer.id)), included };
}
