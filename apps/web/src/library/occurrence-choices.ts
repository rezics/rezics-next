import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { getLocale } from '../paraglide/runtime.js';

/** Dates and the visible measure or state distinguish readings. Only ties need a short code. */
export function occurrenceChoices<T extends { id: string; startedAt: string }>(
  sessions: readonly T[],
  describe: (session: T) => string,
) {
  const dates = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  const named = sessions.map((session) => {
    const date = new Date(session.startedAt);
    const start = Number.isNaN(date.valueOf()) ? session.startedAt : dates.format(date);
    return { value: session.id, label: [start, describe(session)].filter(Boolean).join(' · ') };
  });
  const peers = identityPeers(
    named,
    (item) => item.value,
    (item) => [item.label],
  );
  return named.map((item) => {
    const group = peers.get(item.value);
    return group ? { ...item, label: item.label + ' · ' + shortenIdentifier(item.value, group) } : item;
  });
}
