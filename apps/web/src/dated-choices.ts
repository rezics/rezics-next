import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';

type Label = { id: string; title: string; context: string; at: string };

/** Compare only visible titles and context. A timestamp is never an address. */
export function datedChoices<T>(rows: readonly T[], locale: string, label: (row: T) => Label) {
  const labels = rows.map(label);
  const key = (row: Label) => row.id;
  const byTitle = identityPeers(labels, key, (row) => [row.title]);
  const byContext = identityPeers(labels, key, (row) => [row.title, row.context]);
  const times = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' });
  const dated = labels.map((row) => ({
    ...row,
    date: byContext.has(row.id) && Number.isFinite(Date.parse(row.at)) ? times.format(new Date(row.at)) : '',
  }));
  const byTime = identityPeers(
    dated,
    (row) => row.id,
    (row) => [row.title, row.context, row.date],
  );
  return rows.map((row, index) => {
    const { id, title, context, at, date: instant } = dated[index]!;
    const peers = byTime.get(id);
    // The same timestamp on every candidate adds no distinction. Keep it on demand.
    const date = peers && peers.length === byContext.get(id)?.length ? '' : instant;
    const reference = peers ? shortenIdentifier(id, peers) : '';
    const detail = [context, date, reference].filter(Boolean).join(' · ');
    return { row, title, context, at, date, reference, detail, repeated: byTitle.has(id) };
  });
}
