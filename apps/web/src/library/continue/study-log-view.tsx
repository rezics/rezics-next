import { useEffect, useRef, useState } from 'react';
import { ChevronRightIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import { useStudyText } from './reading-sync';
import type { PassageKey } from './passage-directory-read';
import { gradeLabel, studyReference } from './study-content';
import { logLimit, type Deck, type StudyCard } from './study-deck';
import { midnightAfter, reviewLog, type Period } from './study-log';
import { PracticeStart, round, type Practice } from './study-practice';

type Props = {
  deck: Deck;
  current: StudyCard | undefined;
  locale: Locale;
  busy: boolean;
  cancel: () => void;
  record: (enabled: boolean) => void;
  open: (target: PassageKey) => void;
  start: (practice: Practice) => void;
};

const pageSize = 6;
const control = 'h-auto min-h-9 max-w-full py-1 whitespace-normal';

export function StudyLog({ deck, current, locale, busy, cancel, record, open, start }: Props) {
  const sync = useStudyText();
  const { cards, log } = deck;
  const [confirm, setConfirm] = useState(false);
  const [only, setOnly] = useState(false);
  const [period, setPeriod] = useState<Period>('all');
  const [ranked, setRanked] = useState(false);
  const [page, setPage] = useState(1);
  const [now, setNow] = useState(Date.now);
  const summary = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setTimeout(update, Math.max(1, midnightAfter(now) - Date.now()));
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [now]);

  const title = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-lg font-semibold">{m.study_log_title()}</h3>
      <Button variant="ghost" className={control} onClick={cancel}>
        {m.study_practice_exit()}
      </Button>
    </div>
  );
  const scope = (
    <p className="text-muted-foreground">
      {sync?.log.replace('{count}', String(logLimit)) ?? m.study_log_scope({ limit: logLimit })}
    </p>
  );
  const selected = log && only && current ? [current] : cards;
  const { recent, missed, misses, questions, unlogged } = reviewLog(selected, log ?? [], period, now);
  const gap = unlogged && (
    <span className="block font-normal text-muted-foreground">
      {unlogged === 'misses' ? m.study_log_missing_misses() : m.study_log_missing_reviews()}
    </span>
  );
  const practiceTotals = (unlogged === 'misses' || ranked) && (
    <PracticeStart cards={selected} busy={busy} move={start} logMatches={missed.length} />
  );
  if (!log)
    return (
      <>
        {title}
        {scope}
        {gap}
        <div className="flex flex-wrap items-center gap-2">
          <Button className={control} disabled={busy} onClick={() => record(true)}>
            {m.study_log_enable()}
          </Button>
          {practiceTotals}
        </div>
      </>
    );

  const pages = Math.ceil((ranked ? missed.length : recent.length) / pageSize);
  const visible = Math.max(1, Math.min(page, pages));
  const offset = (visible - 1) * pageSize;
  const rows = ranked
    ? missed.slice(offset, offset + pageSize).map(({ card, latest, reviews, misses }) => ({
        card,
        entry: latest,
        counts: m.study_history({ reviews, misses }),
      }))
    : recent.slice(offset, offset + pageSize).map((row) => ({ ...row, counts: undefined }));
  const time = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' });
  const periods = { today: m.study_log_today(), week: m.study_log_week(), all: m.study_log_all() };
  function filter(label: string, active: boolean, select: () => void) {
    return (
      <Button
        size="sm"
        className={control}
        variant={active ? 'default' : 'ghost'}
        aria-pressed={active}
        onClick={() => {
          select();
          setPage(1);
        }}
      >
        {label}
      </Button>
    );
  }

  return (
    <>
      {title}
      {scope}
      <div className="flex flex-wrap items-center gap-1">
        {(['today', 'week', 'all'] as const).map((key) => (
          <span key={key}>{filter(periods[key], period === key, () => setPeriod(key))}</span>
        ))}
        {current && filter(m.study_log_current(), only, () => setOnly(!only))}
      </div>
      {only && current && (
        <p>
          <bdi>{current.prompt}</bdi> · {studyReference(current.target, cards)}
        </p>
      )}
      <p ref={summary} tabIndex={-1} role="status" className="scroll-mt-24 font-medium tabular-nums">
        {m.study_log_summary({ grades: recent.length, cards: questions, misses })}
        {gap}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        {filter(m.study_log_recent(), !ranked, () => setRanked(false))}
        {filter(m.study_log_missed(), ranked, () => setRanked(true))}
        <div className="flex flex-wrap items-center gap-1 empty:hidden">
          {!!missed.length && (
            <Button
              className={control}
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                const keys = missed.map(({ latest }) => latest.key);
                start(round(keys, { kind: 'missed', keys }));
              }}
            >
              {m.study_log_practice({ count: missed.length })}
            </Button>
          )}
          {practiceTotals}
        </div>
      </div>
      {rows.length ? (
        <ol className="divide-y">
          {rows.map(({ card, entry, counts }, index) => (
            <li key={offset + index}>
              <button
                type="button"
                disabled={busy}
                onClick={() => open(card.target)}
                className="flex w-full items-center gap-2 rounded-sm px-1 py-2 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
              >
                <span className="min-w-0 grow space-y-1">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    {counts && <span className="font-medium">{counts}</span>}
                    <span className={entry.grade === 'again' ? 'font-semibold text-primary' : 'font-medium'}>
                      {gradeLabel(entry.grade)}
                    </span>
                    <time className="text-muted-foreground tabular-nums" dateTime={new Date(entry.at).toISOString()}>
                      {time.format(entry.at)}
                    </time>
                  </span>
                  <bdi className="block">{card.prompt}</bdi>
                  <span className="block text-muted-foreground">{studyReference(card.target, cards)}</span>
                </span>
                <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ol>
      ) : unlogged === 'misses' ? null : (
        <p>{recent.length ? m.study_log_none_missed() : m.study_log_empty()}</p>
      )}
      {pages > 1 && (
        <CataloguePageNavigation
          page={visible}
          pages={pages}
          onPageChange={(next) => {
            setPage(next);
            summary.current?.focus({ preventScroll: true });
            summary.current?.scrollIntoView({ block: 'start' });
          }}
          labels={{
            navigation: m.study_log_title(),
            previous: m.library_import_previous_page(),
            next: m.library_next_page(),
            page: (number) => m.library_import_numbered_page({ number }),
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-2 border-t pt-2">
        {confirm && (
          <p role="alert">
            {m.study_log_confirm()} {sync?.changes}
          </p>
        )}
        <Button size="sm" variant="ghost" className={control} disabled={busy} onClick={() => setConfirm(!confirm)}>
          {confirm ? m.action_cancel() : m.study_log_clear()}
        </Button>
        {confirm && (
          <Button
            variant="destructive"
            className={control}
            disabled={busy}
            onClick={() => {
              setConfirm(false);
              record(false);
            }}
          >
            {m.study_log_clear()}
          </Button>
        )}
      </div>
    </>
  );
}
