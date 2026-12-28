import { accountLabel } from './identity';
import type { Member, Message } from './model';

export type HistorySpeaker = { accountId: string; label: string };

function visibleLabel(label: string) {
  return label.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** A former speaker can still have readable messages without a current member label. */
export function historySpeakers(
  messages: readonly Message[],
  members: readonly Member[] | undefined,
  viewerAccountId: string,
  self: string,
  reserved: string[],
): HistorySpeaker[] {
  const candidates = new Map<string, string>();
  const labels = new Set([self, ...reserved].map(visibleLabel));
  const ambiguous = new Set<string>();
  for (const member of members ?? []) {
    if (member.accountId === viewerAccountId || member.membership !== 'active') continue;
    if (!member.name.trim() && !member.handle?.trim()) continue;
    const label = accountLabel(member);
    const key = visibleLabel(label);
    if (labels.has(key)) ambiguous.add(key);
    labels.add(key);
    candidates.set(member.accountId, label);
  }

  // Bound the extra set by current members, even across years of membership changes.
  const speaking = new Set<string>();
  for (const { senderAccountId, body } of messages) {
    if (body && senderAccountId && candidates.has(senderAccountId)) speaking.add(senderAccountId);
  }
  const choices = [{ accountId: viewerAccountId, label: self }];
  for (const [accountId, label] of candidates) {
    if (speaking.has(accountId) && !ambiguous.has(visibleLabel(label))) choices.push({ accountId, label });
  }
  return choices;
}

export type HistoryMatch = { id: string; start: number; end: number };

// Keep only the neighbouring positions, even for a single character in a long history.
export function findLoadedHistory(
  messages: readonly Message[],
  text: string,
  selected: HistoryMatch | null,
  speakers: readonly HistorySpeaker[],
  speaker: HistorySpeaker | 'lost' | null,
) {
  if (
    speaker === 'lost' ||
    (speaker !== null && !speakers.some((item) => item.accountId === speaker.accountId && item.label === speaker.label))
  )
    return { lost: true, count: 0, position: 0, previous: null, next: null };
  let count = 0;
  let position = 0;
  let first: HistoryMatch | null = null;
  let last: HistoryMatch | null = null;
  let previous: HistoryMatch | null = null;
  let next: HistoryMatch | null = null;
  if (text.trim() && messages.some(({ body }) => body && body.length >= text.length)) {
    const literal = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    for (const { id, body, senderAccountId } of messages) {
      if (!body || (speaker && senderAccountId !== speaker.accountId)) continue;
      for (const match of body.matchAll(literal)) {
        const start = match.index;
        const end = start + match[0].length;
        count++;
        const current = { id, start, end };
        if (position && !next) next = current;
        if (selected?.id === id && selected.start === start && selected.end === end) {
          position = count;
          previous = last;
        }
        last = current;
        first ??= last;
      }
    }
  }
  return { lost: false, count, position, previous: previous ?? last, next: next ?? first };
}
