import { createContext, useContext, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useViewingReactions } from './film-reactions';
import { formatJournalDate, type ProgressSessionJournal } from '@rezics/progress';
import { ListRowControl } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { fullDateTime } from '../../../threads/byline-time';
import { useLibraryWorkspaceAdmission } from '../../workspace/library-workspace-admission';
import { readOccurrenceJournal } from '../private-diary/occurrence-server';
import type { ProgressIndexWindowTarget } from './progress-index-windows';
import type { ProgressIndex } from './progress-reads';
import { displayLibraryTitle } from '../../title';

const reads = ['progress_session.list', 'progress_session.read', 'progress_session_journal.read'] as const;
type Row = ProgressIndex['sessions'][number];
type Choice = {
  id: string;
  startedAt: string;
  revision: number;
  journalRevision: number;
  version: string | null | undefined;
  label: string;
  date: string;
  cursor: string | null;
};
// Paging remounts the route. Pass only the two explicit selections through the staged
// move object in this runtime. The URL, browser history and query data stay date-free.
const moving = new WeakMap<
  ProgressIndexWindowTarget,
  {
    choices: Choice[];
    observation: object;
    admitted: () => boolean;
  }
>();

type Comparison = {
  stage: (target: ProgressIndexWindowTarget | undefined) => void;
  hasAnother: boolean;
  source: ProgressIndex;
  readPair: (signal: AbortSignal) => Promise<(ProgressSessionJournal | null)[]>;
  choices: Choice[];
  heading: RefObject<HTMLHeadingElement | null>;
  visible: (id: string) => boolean;
  read: (row: Row, signal: AbortSignal) => Promise<void>;
  remove: (id: string) => void;
};

export const ViewingDates = createContext<Comparison | null>(null);

function version(row: Row) {
  if (!row.versionSubjectId) return null;
  return row.versionSubject?.id === row.versionSubjectId ? row.versionSubject.id : undefined;
}

function eligible(row: Row, film: string) {
  return (
    row.state === 'completed' &&
    row.subjectId === film &&
    row.subject?.type === 'schema:Movie' &&
    row.subject.id === film &&
    row.allowedActions?.open.allowed === true
  );
}

// Only explicit choices survive a page move. Never store a journal, session or date in window history.
export function useViewingDates(
  page: ProgressIndex | undefined,
  cursor: string | null,
  visit: string,
  move: ProgressIndexWindowTarget | undefined,
  current: () => boolean,
): Comparison | null {
  const { store, value } = useLibraryWorkspaceAdmission(reads);
  const viewer = value.subject;
  const token = viewer && store.headers(viewer)?.['x-csrf-token'];
  const heading = useRef<HTMLHeadingElement>(null);
  const scope =
    token &&
    value.allowed.every(Boolean) &&
    page?.state === 'completed' &&
    page.selectedSubject?.type === 'schema:Movie' &&
    page.selectedSubject.id === page.subjectId &&
    !page.staleContinuation &&
    !page.cursorRestarted
      ? JSON.stringify([visit, value.viewer, value.dispatch])
      : null;
  const [saved, save] = useState<{ scope: string | null; choices: Choice[] }>(() => {
    const incoming = move && move.to === cursor ? moving.get(move) : undefined;
    return {
      scope,
      choices:
        scope && incoming && incoming.observation === value.observation && incoming.admitted() ? incoming.choices : [],
    };
  });
  useLayoutEffect(() => {
    if (move && move.to === cursor) moving.delete(move);
  }, [move, cursor]);
  const visible = (id: string) => page?.sessions.some((row) => row.id === id) ?? false;
  const choices =
    scope && saved.scope === scope && page
      ? saved.choices.filter((choice) => {
          const row = page.sessions.find((item) => item.id === choice.id);
          if (!row) return choice.cursor !== cursor;
          return (
            eligible(row, page.subjectId) &&
            row.revision === choice.revision &&
            row.startedAt === choice.startedAt &&
            version(row) === choice.version
          );
        })
      : [];
  if (scope !== saved.scope || choices.length !== saved.choices.length) save({ scope, choices });
  if (!scope || !page || !token) return null;
  const admitted = (signal: AbortSignal) =>
    !signal.aborted && current() && store.read() === value && store.headers(viewer)?.['x-csrf-token'] === token;
  async function readJournal(sessionId: string, signal: AbortSignal) {
    const result = await readOccurrenceJournal({ data: { sessionId }, signal }).catch(() => null);
    if (!admitted(signal) || result?.kind === 'retired') throw new Error('Viewing access changed');
    if (result?.kind !== 'ready') return null;
    if (result.viewer !== viewer || result.csrfToken !== token) throw new Error('Viewing owner changed');
    return result.journal.sessionId === sessionId ? result.journal : null;
  }
  return {
    source: page,
    async readPair(signal) {
      if (!admitted(signal) || choices.length !== 2) throw new Error('No current viewing pair');
      const journals = await Promise.all(choices.map((choice) => readJournal(choice.id, signal)));
      if (!admitted(signal)) throw new Error('Viewing access changed');
      return journals;
    },
    stage(target) {
      if (target && choices.length && value.observation && current()) {
        moving.set(target, { choices, observation: value.observation, admitted: () => store.read() === value });
      }
    },
    hasAnother: !!cursor || !!page.next || page.sessions.filter((row) => eligible(row, page.subjectId)).length > 1,
    choices,
    heading,
    visible,
    remove: (id) => save({ scope, choices: choices.filter((item) => item.id !== id) }),
    async read(row, signal) {
      if (!admitted(signal) || !eligible(row, page.subjectId) || choices.length >= 2) return;
      const journal = await readJournal(row.id, signal);
      if (!admitted(signal)) return;
      if (!journal) throw new Error('Viewing date unavailable');
      const linked = version(row);
      const choice: Choice = {
        id: row.id,
        startedAt: row.startedAt,
        revision: row.revision,
        journalRevision: journal.revision,
        cursor,
        version: linked,
        label:
          linked && row.versionSubject
            ? displayLibraryTitle(row.versionSubject.label, getLocale()).text
            : row.versionSubjectId
              ? m.library_diary_film_unavailable()
              : m.library_diary_film_none(),
        date: formatJournalDate(journal.finishDate) || m.library_diary_reported_not_reported(),
      };
      save((previous) =>
        previous.scope === scope && previous.choices.length < 2 && !previous.choices.some((item) => item.id === row.id)
          ? { scope, choices: [...previous.choices, choice] }
          : previous,
      );
    },
  };
}

function reveal(node: HTMLElement | null) {
  node?.focus({ preventScroll: true });
  node?.scrollIntoView({ block: 'center' });
}

export function CompareViewing({ row, label }: { row: Row; label: string }) {
  const comparison = useContext(ViewingDates);
  const pending = useRef<AbortController | null>(null);
  const [status, setStatus] = useState<'ready' | 'pending' | 'failed'>('ready');
  useLayoutEffect(() => () => pending.current?.abort(), []);
  if (!comparison || !eligible(row, row.subjectId)) return null;
  const selected = comparison.choices.find((choice) => choice.id === row.id);
  const full = comparison.choices.length === 2;
  const action =
    !comparison.hasAnother && status !== 'failed'
      ? m.library_diary_film_date()
      : selected || full
        ? m.library_film_dates_show()
        : status === 'failed'
          ? m.library_progress_retry()
          : m.library_film_dates_add();
  async function inspect() {
    if (!comparison || pending.current) return;
    if (selected || full) return reveal(comparison.heading.current);
    const request = new AbortController();
    pending.current = request;
    setStatus('pending');
    try {
      await comparison.read(row, request.signal);
      if (!request.signal.aborted) setStatus('ready');
    } catch {
      if (!request.signal.aborted) setStatus('failed');
    } finally {
      pending.current = null;
    }
  }
  return (
    <ListRowControl className="flex flex-wrap items-center gap-x-3 text-sm">
      {selected ? (
        <span>
          {m.library_diary_film_date()} · {selected.date}
        </span>
      ) : status === 'failed' ? (
        <span role="status">{m.library_diary_reported_unavailable()}</span>
      ) : null}
      <Button
        variant="link"
        className="ui-control px-0"
        data-viewing-date={row.id}
        aria-label={[action, label].join(' · ')}
        aria-busy={status === 'pending'}
        aria-disabled={status === 'pending'}
        onClick={inspect}
      >
        {status === 'pending' ? m.library_film_dates_loading() : action}
      </Button>
    </ListRowControl>
  );
}

export function ViewingDateComparison() {
  const comparison = useContext(ViewingDates);
  const reactions = useViewingReactions(comparison);
  const count = comparison?.choices.length ?? 0;
  const previous = useRef(count);
  useLayoutEffect(() => {
    if (count > previous.current && comparison) {
      const heading = comparison.heading.current;
      heading?.focus({ preventScroll: true });
      heading?.parentElement?.scrollIntoView({ block: 'center' });
    }
    previous.current = count;
  }, [comparison, count]);
  if (!comparison || !count) return null;
  const [first, second] = comparison.choices;
  return (
    <section className="space-y-2 border-b pb-4">
      <h3
        tabIndex={-1}
        ref={comparison.heading}
        className="font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        {m.library_diary_reported_finish()}
      </h3>
      {count === 1 && comparison.hasAnother ? (
        <p className="text-sm">{m.library_film_dates_another()}</p>
      ) : first?.version && second?.version ? (
        <p className="text-sm">
          {first.version === second.version ? m.library_film_dates_same() : m.library_film_dates_different()}
        </p>
      ) : null}
      {reactions.controls}
      <ol className={count === 2 ? 'grid gap-3 sm:grid-cols-2' : undefined}>
        {comparison.choices.map((choice, index) => {
          const started = fullDateTime(choice.startedAt, getLocale());
          const label = [choice.label, choice.date, started].join(' · ');
          return (
            <li key={choice.id} className="min-w-0 space-y-1 border-s-2 ps-3 text-sm wrap-anywhere">
              <p className="text-lg font-semibold tabular-nums">{choice.date}</p>
              <div className="flex flex-wrap items-center gap-x-2">
                <bdi>{choice.label}</bdi>
                <ResourceIdentifier label={m.library_progress_address_session()} value={choice.id} />
              </div>
              <p className="text-muted-foreground">
                {m.library_diary_recorded_start()} · <time dateTime={choice.startedAt}>{started}</time>
              </p>
              {reactions.render(choice, index)}
              <div className="flex flex-wrap items-center gap-x-4">
                {comparison.visible(choice.id) ? (
                  <a
                    className="ui-control inline-flex items-center underline underline-offset-4"
                    href={`/${getLocale()}/library/progress/${encodeURIComponent(choice.id)}`}
                    aria-label={[m.library_diary_open_occurrence(), label].join(' · ')}
                  >
                    {m.library_diary_open_occurrence()}
                  </a>
                ) : (
                  <span className="text-muted-foreground">{m.library_film_dates_away()}</span>
                )}
                <Button
                  variant="link"
                  className="ui-control px-0"
                  aria-label={[m.library_remove(), label].join(' · ')}
                  onClick={() => {
                    comparison.remove(choice.id);
                    reveal(
                      document.querySelector<HTMLElement>(`[data-viewing-date="${CSS.escape(choice.id)}"]`) ??
                        (count > 1
                          ? comparison.heading.current
                          : document.getElementById('progress-index-sessions-heading')),
                    );
                  }}
                >
                  {m.library_remove()}
                </Button>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
