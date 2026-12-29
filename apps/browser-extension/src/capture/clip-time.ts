import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Entry } from './saved';

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const instant = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'long' });

export function clipTime(value: string) {
  return instant.format(new Date(value));
}

/** Compare only the visible page and use the event that actually ordered this list. */
export function clipDates(entries: Entry[], later = false) {
  const key = (item: Entry) => item.id;
  const date = (item: Entry) => (later && item.reading ? item.reading.added : item.captured);
  const identity = (item: Entry) => [item.title, item.site, item.address, item.mode, item.passage.slice(0, 48)];
  const byDay = identityPeers(entries, key, (item) => [...identity(item), day.format(new Date(date(item)))]);
  const byTime = identityPeers(entries, key, (item) => [...identity(item), clipTime(date(item))]);
  return entries.map((item) => {
    const at = date(item);
    const peers = byTime.get(item.id);
    const when = byDay.has(item.id) ? clipTime(at) : day.format(new Date(at));
    const reference = peers ? shortenIdentifier(item.id, peers) : '';
    return { at, when, reference };
  });
}
