import { footprintTargetHref } from '../footprint/target-href';
import { PickGame } from './game-backlog/selection';
import { NextSession } from './game-backlog/next-session';
import { BookOpenTextIcon, Gamepad2Icon, HistoryIcon, MonitorSmartphoneIcon } from 'lucide-react';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { subjectViewHref } from '../subject/subject-href';
import { progressAddressId } from './activity/progress/progress-address';
import { gameWork, gameRelease, gameShelfType, type gameShelfScope } from './playlog';
import type { PersonalLibraryEntry } from './shelf/entries-read';
import { shelfHref, type ShelfPresentationIntent } from './shelf/shelf-params';
import { displayLibraryTitle } from './title';

const link =
  'ui-touch-target relative z-20 inline-flex max-w-full items-center gap-1 rounded-sm font-medium text-destination hover:underline focus-visible:outline-2 focus-visible:outline-ring';

export function GameShelfNavigation({
  locale,
  view,
  scope,
  visualNovels = false,
}: {
  locale: string;
  view: ShelfPresentationIntent;
  scope: NonNullable<ReturnType<typeof gameShelfScope>>;
  visualNovels?: boolean;
}) {
  const history = useOperation('progress_session.list');
  if (!history && !scope.alternate && !visualNovels) return null;
  return (
    <nav aria-label={m.library_playlog()} className="flex min-w-0 flex-wrap items-center gap-x-5 text-sm">
      {visualNovels ? (
        <a className={link} href={shelfHref(locale, { type: gameWork })}>
          <Gamepad2Icon className="size-4" aria-hidden />
          {m.library_playlog_games()}
        </a>
      ) : history && view.type === gameWork ? (
        <a className={link} href={`/${locale}/library/visual-novels`}>
          <BookOpenTextIcon className="size-4" aria-hidden />
          {m.library_playlog_visual_novels()}
        </a>
      ) : null}
      {scope.alternate && (
        <a className={link} href={shelfHref(locale, { ...view, type: scope.alternate })}>
          <MonitorSmartphoneIcon className="size-4" aria-hidden />
          {scope.alternate === gameRelease ? m.library_playlog_releases() : m.library_playlog_games()}
        </a>
      )}
      {history && (
        <a className={link} href={`/${locale}/library/progress?profileId=${scope.profileId}`}>
          <HistoryIcon className="size-4" aria-hidden />
          {view.type === gameRelease ? m.library_playlog_release_history() : m.library_playlog_game_history()}
        </a>
      )}
      {history && view.type === gameRelease && <NextSession locale={locale} />}
    </nav>
  );
}

export function GamePlayLinks({
  entry,
  name,
  locale,
  isCurrent,
  progressAdmitted,
  measure,
}: {
  entry: PersonalLibraryEntry;
  name: string;
  locale: string;
  isCurrent: () => boolean;
  progressAdmitted: () => boolean;
  measure?: string | undefined;
}) {
  const readable = useOperation('progress_session.read');
  const { subject, subjectId } = entry;
  const activePlayId = entry.activeProgressSession?.activePlayId;
  if (!subject || subject.id !== subjectId || !gameShelfType(subject.type)) return null;
  const historyHref = footprintTargetHref(locale, subjectId, 'history');
  const session = readable && activePlayId && progressAddressId.test(activePlayId) ? activePlayId : null;
  const destination = (href: string, label: string, progress: boolean) => (
    <a
      href={href}
      className={link}
      aria-label={`${label} · ${name}`}
      data-shelf-credit={JSON.stringify([entry.incarnationId, subjectId, href])}
      onClick={(event) => {
        if (!isCurrent() || (progress && !progressAdmitted())) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
    >
      {label}
    </a>
  );
  return (
    <span
      className="flex min-w-0 flex-wrap items-center gap-x-3 text-[13px] empty:hidden [[data-slot=cover-card]_&]:justify-center"
      data-game-playlog=""
    >
      {progressAdmitted() &&
        progressAddressId.test(subjectId) &&
        destination(
          `/${locale}/library/progress${session ? '/' + session : '?subjectId=' + subjectId}`,
          session ? m.library_playlog_current() : m.library_playlog(),
          true,
        )}
      {measure && <span className="tabular-nums wrap-anywhere">{measure}</span>}
      {historyHref && destination(historyHref, m.library_playlog_time(), false)}
      {subject.type === gameRelease && progressAdmitted() && (
        <PickGame entry={entry} name={name} locale={locale} current={() => isCurrent() && progressAdmitted()} />
      )}
      {subject.type === gameWork &&
        destination(
          subjectViewHref(
            { id: subjectId, label: displayLibraryTitle(subject.label, locale).text },
            locale,
            'editions',
          ),
          m.library_playlog_choose(),
          false,
        )}
    </span>
  );
}
