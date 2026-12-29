import { ActivityTime } from '@rezics/ui/relative-time';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { OwnDraftEntry, OwnDraftLocale } from './model';

export function draftTitle(entry: OwnDraftEntry, locale: OwnDraftLocale) {
  return entry.title?.trim() || m.own_drafts_no_title({}, { locale });
}

export function draftDestination(entry: OwnDraftEntry, locale: OwnDraftLocale) {
  return entry.board.title?.trim() || m.own_drafts_board_unavailable({}, { locale });
}

type Label = { id: string; title: string; context: string; savedAt: string };

/** Compare only visible titles and destinations. A timestamp is never an address. */
export function draftChoices<T>(rows: readonly T[], locale: OwnDraftLocale, label: (row: T) => Label) {
  const labels = rows.map(label);
  const key = (row: Label) => row.id;
  const byTitle = identityPeers(labels, key, (row) => [row.title]);
  const byContext = identityPeers(labels, key, (row) => [row.title, row.context]);
  const times = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'long', timeZone: 'UTC' });
  const dated = labels.map((row) => ({
    ...row,
    date: byContext.has(row.id) && Number.isFinite(Date.parse(row.savedAt)) ? times.format(new Date(row.savedAt)) : '',
  }));
  const byTime = identityPeers(
    dated,
    (row) => row.id,
    (row) => [row.title, row.context, row.date],
  );
  return rows.map((row, index) => {
    const { id, title, context, savedAt, date: instant } = dated[index]!;
    const peers = byTime.get(id);
    const date = peers && peers.length === byContext.get(id)?.length ? '' : instant;
    const reference = peers ? shortenIdentifier(id, peers) : '';
    const detail = [context, date, reference].filter(Boolean).join(' · ');
    return { row, title, context, savedAt, date, reference, detail, repeated: byTitle.has(id) };
  });
}

export function DraftSaveTime({
  choice,
  locale,
}: {
  choice: { savedAt: string; date: string; reference: string };
  locale: OwnDraftLocale;
}) {
  const { savedAt, date, reference } = choice;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2 text-sm text-muted-foreground tabular-nums">
      <span>
        {m.own_drafts_saved_at({}, { locale })}{' '}
        {date ? <time dateTime={savedAt}>{date}</time> : <ActivityTime value={savedAt} locale={locale} inspect />}
      </span>
      {reference && <bdi className="font-mono text-xs">{reference}</bdi>}
    </span>
  );
}
