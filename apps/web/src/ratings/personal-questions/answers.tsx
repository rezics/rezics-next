import type { PersonalAnswer, PersonalAnswersPage } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers } from '@rezics/ui/short-identifier';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { subjectHref } from '../../subject/subject-href';
import { OwnVotesDeparture } from '../own-votes/departure';
import type { QuestionAction, QuestionResult } from './actions';
import { UncertainPersonalAnswer } from './uncertain-answer';
import type { PersonalPort } from './page';

type Clear = Extract<QuestionAction, { kind: 'answer' }>;
type Decision = {
  row: PersonalAnswer;
  command: Clear;
  deferRead?: boolean | undefined;
  state: 'confirm' | 'sending' | 'uncertain' | 'review' | 'checking';
};
type Props = {
  page: PersonalAnswersPage;
  port: PersonalPort;
  locale: string;
  lock: (locked: boolean) => void;
  initialNotice: string | undefined;
  reload: (message: string) => void;
  deny: (acknowledged: boolean) => void;
};

function title(row: PersonalAnswer) {
  return row.subject.label?.value || m.subject_value_unlabelled();
}

export function AnswerList({ page, port, locale, lock, reload, deny, initialNotice }: Props) {
  const describedBy = useId();
  const { question } = page;
  const [rows, setRows] = useState(page.answers);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const cancel = useRef<HTMLButtonElement>(null);
  const lastAsked = useRef<PersonalAnswer | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const recovery = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    if (decision?.state === 'confirm') cancel.current?.focus();
    else if (decision?.state === 'uncertain' || decision?.state === 'review') recovery.current?.focus();
    else if (notice) status.current?.focus();
    else if (!decision) trigger.current?.focus();
  }, [decision, notice]);

  function ask(row: PersonalAnswer) {
    if (!port.current() || !port.writable || !page.canClear || active.current || decision) return;
    lastAsked.current = row;
    setNotice(null);
    lock(true);
    setDecision({
      row,
      state: 'confirm',
      command: Object.freeze({
        kind: 'answer' as const,
        key: crypto.randomUUID(),
        units: null,
        questionId: question.id,
        expectedRevision: row.revision,
        expectedLifecycleRevision: question.lifecycle.revision,
      }),
    });
  }

  function dismiss() {
    if (decision?.state !== 'confirm' || active.current) return;
    setDecision(null);
    lock(false);
  }

  async function clear(original: Decision) {
    if (!port.current() || active.current || !port.writable || !page.canClear) return;
    const controller = new AbortController();
    active.current = controller;
    const review = original.state === 'review';
    lock(true);
    setDecision({ ...original, state: review ? 'checking' : 'sending' });
    let result: QuestionResult;
    try {
      result = await port.exact(
        original.row.targetId,
        review ? { kind: 'read', questionId: question.id } : original.command,
        controller.signal,
      );
    } catch {
      result = { kind: review ? 'unavailable' : 'uncertain' };
    }
    if (controller.signal.aborted || !port.current()) return;
    active.current = null;
    if (result.kind === 'uncertain') {
      setDecision({ ...original, state: 'uncertain', deferRead: result.deferRead });
      return;
    }
    if (result.kind === 'denied' || result.kind === 'saved-denied') {
      lock(false);
      deny(review || result.kind === 'saved-denied');
      return;
    }
    const current = result.kind === 'saved' ? result.current : result.kind === 'page' ? result.page.questions[0] : null;
    const answer = current?.answer;
    if (result.kind === 'conflict' || result.kind === 'rejected') {
      lock(false);
      reload(result.kind === 'conflict' ? m.rating_conflict_notice() : m.rating_personal_clear_refused());
      return;
    } else if (current?.id !== question.id || !answer || answer.revision <= original.row.revision) {
      // An acknowledged clear still needs its exact tombstone. A retry here is a read only.
      lock(false);
      setDecision({ ...original, state: 'review' });
      return;
    } else if (answer.units === null && answer.revision === original.row.revision + 1) {
      if (current.lifecycle.revision !== question.lifecycle.revision || (rows.length === 1 && page.next)) {
        lock(false);
        reload(m.library_my_ratings_cleared());
        return;
      }
      setRows((before) => before.filter((row) => row.targetId !== original.row.targetId));
      setNotice(m.library_my_ratings_cleared());
    } else {
      lock(false);
      reload(m.rating_personal_clear_changed());
      return;
    }
    lock(false);
    setDecision(null);
  }

  const peers = identityPeers(
    rows,
    (row) => row.targetId,
    (row) => [title(row)],
  );
  const number = new Intl.NumberFormat(locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const pending = decision?.state === 'sending' || decision?.state === 'checking';
  return (
    <>
      <OwnVotesDeparture
        owner={page}
        dirty={false}
        locked={pending || decision?.state === 'uncertain'}
        isCurrent={port.current}
      />
      <div className="space-y-2">
        <PageHeading className="text-2xl sm:text-3xl">{question.label}</PageHeading>
        <p className="whitespace-pre-wrap">{question.meaning}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {question.lifecycle.state === 'retired' && <span>{m.library_my_ratings_retired_label()}</span>}
          <ResourceIdentifier label={m.rating_population_source_question()} value={question.id} />
          {rows.length > 0 && (!page.canClear || !port.writable) && (
            <span>{m.library_my_ratings_read_only_label()}</span>
          )}
        </div>
      </div>
      {notice && (
        <p className="scroll-mt-24" ref={status} role="status" tabIndex={-1}>
          {notice}
        </p>
      )}
      {rows.length === 0 ? (
        <p role="status">{page.next ? m.library_my_ratings_sparse() : m.library_my_ratings_empty()}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {m.rating_personal_order({ count: number.format(rows.length) })}
          </p>
          <ol className="divide-y">
            {rows.map((row, index) => {
              const scoreId = describedBy + '-score-' + index;
              const itemId = describedBy + '-item-' + index;
              const selected = decision?.row === row ? decision : null;
              const merged = row.targetState === 'merged';
              const references = peers.get(row.targetId);
              return (
                <li key={row.targetId} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <span id={scoreId} className="text-lg font-semibold tabular-nums">
                      {number.format(row.units)}
                      <span className="text-sm font-normal text-muted-foreground"> / {number.format(10)}</span>
                    </span>
                    <div id={itemId} className="min-w-0 flex-1 basis-32">
                      {merged && <p className="text-sm text-muted-foreground">{m.rating_personal_merged()}</p>}
                      <a
                        className="font-medium hover:underline"
                        lang={row.subject.label?.language}
                        href={subjectHref({ id: row.subject.id, label: '' }, locale).href}
                        rel="noreferrer"
                        target="_blank"
                      >
                        {title(row)}
                      </a>
                      <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                        <time dateTime={row.at}>{date.format(new Date(row.at))}</time>
                        {(merged || !!references || selected) && (
                          <span>
                            {m.rating_personal_original()}{' '}
                            <ResourceIdentifier
                              label={m.rating_personal_original()}
                              value={row.targetId}
                              {...(references && { peers: references })}
                            />
                          </span>
                        )}
                      </div>
                      {row.targetState === 'retyped' && (
                        <p className="text-sm">{m.library_my_ratings_target_changed()}</p>
                      )}
                    </div>
                    {page.canClear && port.writable && !selected && (
                      <Button
                        ref={row === lastAsked.current ? trigger : undefined}
                        variant="ghost"
                        aria-describedby={itemId + ' ' + scoreId}
                        disabled={!!decision}
                        onClick={() => ask(row)}
                      >
                        {m.library_my_ratings_clear()}
                      </Button>
                    )}
                  </div>
                  {selected && (
                    <div
                      className="space-y-2 rounded-md bg-muted/60 p-3"
                      role="group"
                      aria-label={m.library_my_ratings_confirm_clear_title()}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && !event.defaultPrevented) dismiss();
                      }}
                    >
                      {selected.state === 'confirm' ? (
                        <>
                          <p className="font-medium">{m.library_my_ratings_confirm_clear_title()}</p>
                          <p className="text-sm whitespace-pre-wrap">
                            {question.label} · {question.meaning}
                          </p>
                          <p className="text-sm">
                            {merged ? m.rating_personal_clear_merged() : m.library_my_ratings_confirm_clear_text()}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button ref={cancel} variant="outline" onClick={dismiss}>
                              {m.action_cancel()}
                            </Button>
                            <Button
                              variant="destructive"
                              aria-describedby={itemId + ' ' + scoreId}
                              onClick={() => void clear(selected)}
                            >
                              {m.library_my_ratings_confirm_clear()}
                            </Button>
                          </div>
                        </>
                      ) : pending ? (
                        <p role="status">
                          {selected.state === 'checking'
                            ? m.library_my_ratings_reviewing()
                            : m.library_my_ratings_clearing()}
                        </p>
                      ) : (
                        <>
                          <p role="alert">
                            {selected.state === 'review'
                              ? m.library_my_ratings_readback_unavailable()
                              : m.subject_rating_control_uncertain()}
                          </p>
                          {selected.state === 'review' ? (
                            <Button ref={recovery} onClick={() => void clear(selected)}>
                              {m.library_my_ratings_review_original()}
                            </Button>
                          ) : (
                            <UncertainPersonalAnswer
                              ref={recovery}
                              deferRead={selected.deferRead}
                              current={port.current}
                              read={(signal) =>
                                port.exact(row.targetId, { kind: 'read', questionId: question.id }, signal)
                              }
                              denied={() => {
                                lock(false);
                                deny(false);
                              }}
                              retry={() => void clear(selected)}
                              label={m.subject_rating_control_retry_clear()}
                            />
                          )}
                        </>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}
    </>
  );
}
