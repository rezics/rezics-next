import { ActivityTime } from '@rezics/ui/relative-time';
import { m } from '../../paraglide/messages.js';
import type { OwnDraftEntry, OwnDraftLocale } from './model';

export function draftTitle(entry: OwnDraftEntry, locale: OwnDraftLocale) {
  return entry.title?.trim() || m.own_drafts_no_title({}, { locale });
}

export function draftDestination(entry: OwnDraftEntry, locale: OwnDraftLocale) {
  return entry.board.title?.trim() || m.own_drafts_board_unavailable({}, { locale });
}

export function DraftSaveTime({
  choice,
  locale,
}: {
  choice: { at: string; date: string; reference: string };
  locale: OwnDraftLocale;
}) {
  const { at: savedAt, date, reference } = choice;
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
