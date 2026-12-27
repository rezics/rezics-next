import type { PersonalDirectoryPage } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers } from '@rezics/ui/short-identifier';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, LockKeyhole } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageContent } from '../../shell/page-content';
import { PageHeading } from '../../shell/page-heading';
import { meaningExcerpt } from '../question-presentation';
import { OWN_VOTES_PREDECESSOR_LIMIT } from '../own-votes/inventory';
import type { PersonalState, QuestionAction, QuestionResult } from './actions';
import { AnswerList } from './answers';
import type { Inventory, Selection } from './native';

export type PersonalPort = {
  current: () => boolean;
  writable: boolean;
  read: (selection: Selection, signal: AbortSignal) => Promise<Inventory>;
  exact: (
    targetId: string,
    action: Extract<QuestionAction, { kind: 'answer' | 'read' }>,
    signal: AbortSignal,
  ) => Promise<QuestionResult>;
};

type Position = { cursor: string | null; previous: (string | null)[] };
type Directory = Position & { state: PersonalState; prefix: string };
type Visit = {
  directory: Directory;
  answers: (Position & { questionId: string }) | null;
  focus?: string;
};
const first: Position = { cursor: null, previous: [] };
const start: Visit = { directory: { ...first, state: 'active', prefix: '' }, answers: null };
const back = 'inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground hover:underline';

export function PersonalQuestionsPage({ port, locale }: { port: PersonalPort; locale: string }) {
  const [visit, setVisit] = useState({ number: 0, address: start });
  const { directory, answers } = visit.address;
  const position = answers ?? directory;
  const move = (address: Visit) => {
    if (port.current()) setVisit({ number: visit.number + 1, address });
  };
  const turn = (position: Position) =>
    move(
      answers
        ? { directory, answers: { ...answers, ...position } }
        : { directory: { ...directory, ...position }, answers: null },
    );
  const [locked, setLocked] = useState(false);
  return (
    <PageContent className="mx-auto w-full min-w-0 max-w-3xl space-y-5 px-4 py-5 wrap-anywhere">
      <header className="space-y-2">
        {answers ? (
          <button
            className={back}
            disabled={locked}
            onClick={() => move({ directory, answers: null, focus: answers.questionId })}
          >
            <ArrowLeft aria-hidden className="size-4" />
            {m.rating_personal_title()}
          </button>
        ) : (
          <Link to="/library/ratings" className={back}>
            <ArrowLeft aria-hidden className="size-4" />
            {m.library_my_ratings_heading()}
          </Link>
        )}
        {!answers && <PageHeading>{m.rating_personal_title()}</PageHeading>}
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
          {answers ? m.rating_personal_only() : m.rating_personal_privacy()}
        </p>
      </header>
      <Window
        key={visit.number}
        visit={visit.address}
        port={port}
        locale={locale}
        move={move}
        focus={visit.number > 0}
        lock={setLocked}
        locked={locked}
        turn={turn}
        position={position}
      />
    </PageContent>
  );
}

type Move = (visit: Visit) => void;

function Window({
  visit, port, locale, move, focus, locked, lock, turn, position,
}: {
  visit: Visit;
  port: PersonalPort;
  locale: string;
  move: Move;
  focus: boolean;
  locked: boolean;
  lock: (locked: boolean) => void;
  turn: (position: Position) => void;
  position: Position;
}) {
  const { directory, answers } = visit;
  const [result, setResult] = useState<Inventory | { kind: 'saved-denied' } | null>(null);
  const region = useRef<HTMLElement>(null);
  const selected = useRef<HTMLButtonElement>(null);
  // Changing account observation, address or input replaces this window and its private response.
  const [source] = useState(() => port);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (!source.current()) return;
    const input = position.cursor ? { cursor: position.cursor } : {};
    const selection: Selection = answers
      ? { kind: 'answers', input: { questionId: answers.questionId, ...input } }
      : { kind: 'directory', input: { state: directory.state, prefix: directory.prefix, ...input } };
    void source.read(selection, signal).then(
      (response) => {
        if (!signal.aborted && source.current()) setResult(response);
      },
      () => {
        if (!signal.aborted && source.current()) setResult({ kind: 'unavailable' });
      },
    );
    return () => controller.abort();
  }, [source, position, answers, directory]);
  useLayoutEffect(() => {
    if (focus && result) (selected.current ?? region.current)?.focus();
  }, [focus, result]);

  if (!result) return <p role="status">{m.library_my_ratings_preparing()}</p>;
  const next = 'page' in result ? result.page.next : null;
  const { cursor, previous } = position;
  return (
    <section ref={region} tabIndex={-1} className="min-w-0 space-y-4 scroll-mt-24">
      {result.kind === 'directory' ? (
        <Directory
          address={directory}
          page={result.page}
          move={move}
          selected={selected}
          focus={visit.focus}
        />
      ) : result.kind === 'answers' ? (
        <AnswerList
          page={result.page}
          port={port}
          locale={locale}
          lock={lock}
          reload={() => move(visit)}
          deny={(saved) => setResult({ kind: saved ? 'saved-denied' : 'denied' })}
        />
      ) : result.kind === 'saved-denied' ? (
        <p role="status">{m.rating_personal_saved_no_access()}</p>
      ) : result.kind === 'denied' ? (
        <p role="alert">{m.library_my_ratings_denied()}</p>
      ) : (
        <div className="space-y-2">
          <p role="alert">
            {result.kind === 'invalid' ? m.library_my_ratings_invalid_cursor() : m.library_my_ratings_unavailable()}
          </p>
          {result.kind === 'invalid' ? (
            <Button onClick={() => cursor ? turn(first) : move(start)}>{m.library_label_first_page()}</Button>
          ) : (
            <Button onClick={() => move(visit)}>{m.library_my_ratings_retry_page()}</Button>
          )}
        </div>
      )}
      {('page' in result || result.kind === 'unavailable') && (
        <div className="flex flex-wrap items-center gap-2">
          {cursor && previous.at(-1) !== null && (
            <Button variant="ghost" disabled={locked} onClick={() => turn(first)}>{m.library_label_first_page()}</Button>
          )}
          {previous.length > 0 && (
            <Button
              variant="outline"
              disabled={locked}
              onClick={() => turn({ cursor: previous.at(-1)!, previous: previous.slice(0, -1) })}
            >
              {m.library_label_previous_page()}
            </Button>
          )}
          {next && (
            <Button variant="outline" disabled={locked} onClick={() => turn({
              cursor: next,
              previous: [...previous, cursor].slice(-OWN_VOTES_PREDECESSOR_LIMIT),
            })}>
              {m.library_next_page()}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function Directory({ address, page, move, selected, focus }: {
  address: Directory;
  page: PersonalDirectoryPage;
  move: Move;
  selected: RefObject<HTMLButtonElement | null>;
  focus: string | undefined;
}) {
  const [prefix, setPrefix] = useState(address.prefix);
  const valid = !prefix.includes('\0') && [...prefix].length <= 64 && [...prefix.normalize('NFKC')].length <= 64;
  const choose = (state: PersonalState, prefix: string) => move({ directory: { state, prefix, ...first }, answers: null });
  const peers = identityPeers(page.questions, (q) => q.id, (q) => [q.label]);
  return (
    <>
      <div className="flex flex-wrap gap-1">
        {(['active', 'retired'] as const).map((state) => (
          <Button
            key={state}
            variant={state === address.state ? 'secondary' : 'ghost'}
            aria-pressed={state === address.state}
            onClick={() => choose(state, address.prefix)}
          >
            {state === 'active' ? m.rating_personal_active() : m.rating_personal_retired()}
          </Button>
        ))}
      </div>
      <form
        role="search"
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) choose(address.state, prefix);
        }}
      >
        <label className="min-w-0 flex-1 basis-48 space-y-1 text-sm font-medium">
          <span>{m.rating_personal_prefix()}</span>
          <Input
            type="search"
            autoComplete="off"
            spellCheck={false}
            value={prefix}
            aria-invalid={!valid}
            onChange={(event) => setPrefix(event.target.value)}
          />
        </label>
        <Button type="submit" disabled={!valid}>{m.nav_search()}</Button>
        {address.prefix && (
          <Button type="button" variant="ghost" onClick={() => choose(address.state, '')}>{m.header_search_clear()}</Button>
        )}
      </form>
      {!valid && <p role="alert">{m.rating_personal_prefix_limit()}</p>}
      {page.questions.length === 0 ? (
        <p role="status">
          {address.prefix || address.cursor
            ? m.rating_personal_no_match()
            : address.state === 'active' ? m.rating_personal_start() : m.rating_personal_retired_empty()}
        </p>
      ) : (
        <ol className="divide-y">
          {page.questions.map((question) => (
            <li key={question.id} className="flex items-start gap-2 py-1">
              <button
                ref={question.id === focus ? selected : undefined}
                className="group flex min-w-0 flex-1 scroll-mt-24 items-center justify-between gap-2 py-3 text-start"
                onClick={() => move({ directory: address, answers: { questionId: question.id, ...first } })}
              >
                <span className="min-w-0 space-y-1">
                  <span className="block font-medium group-hover:underline">{question.label}</span>
                  <span className="block text-sm text-muted-foreground">{meaningExcerpt(question.meaning)}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
              </button>
              {peers.has(question.id) && (
                <span className="pt-3">
                  <ResourceIdentifier
                    label={m.rating_population_source_question()}
                    value={question.id}
                    peers={peers.get(question.id)!}
                  />
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
