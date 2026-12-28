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
