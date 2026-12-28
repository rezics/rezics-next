import type { PersonalDefinition, PersonalDirectoryPage } from '@rezics/client';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, ChevronRight, LockKeyhole, Plus } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useOperation, useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { readPersonalInventory } from '../../ratings/personal-questions/inventory';
import { DefinitionTextField } from '../../ratings/question-management/definition';
import { ResourceIdentifier } from '../../resource-identifier';
import { useSession } from '../../session/query';
import { RatingControlView } from './rating-control-view';
import type { SubjectPersonalLease } from './subject-personal-reader';
import { WorkQuestionSearch } from './work-question-search';
import {
  personalQuestionAction,
  type PersonalQuestion,
  type PersonalState,
  type QuestionAction,
  type QuestionResult,
} from '../../ratings/personal-questions/actions';

type QuestionRead =
  | Extract<QuestionAction, { kind: 'read' }>
  | { kind: 'read'; prefix: string; state: PersonalState; cursor?: string; questionId?: never };
type ReadResult = QuestionResult | { kind: 'directory'; page: PersonalDirectoryPage };
type ListPage = { questions: (PersonalDefinition | PersonalQuestion)[]; next: string | null };

export type PersonalRetry = {
  credential: string;
  bindingKey: string;
  action: Exclude<QuestionAction, { kind: 'read' }>;
  question: PersonalQuestion | null;
};
type Props = {
  binding: SubjectPersonalLease;
  returnTo: string;
  retry: RefObject<PersonalRetry | null>;
  disabled: boolean;
  children: ReactNode;
};

export function PersonalQuestions(props: Props) {
  const session = useSession();
  const available = useOperationAdmission('rating.personal_questions');
  if (
    available !== 'available' ||
    session.state !== 'signed-in' ||
    session.subject !== props.binding.reader ||
    !session.csrfToken ||
    !props.binding.isCurrent()
  )
    return props.children;
  return <Visit {...props} key={props.binding.key} credential={session.csrfToken} />;
}

function MyQuestionsLink() {
  const directory = useOperation('rating.personal_directory');
  const answers = useOperation('rating.personal_answers');
  if (!directory || !answers) return null;
  return (
    <Link
      to="/library/ratings/questions"
      className={buttonVariants({ variant: 'outline', className: 'ui-control min-h-11 w-full' })}
    >
      <LockKeyhole aria-hidden />
      {m.rating_personal_title()}
      <ChevronRight aria-hidden className="ms-auto rtl:rotate-180" />
    </Link>
  );
}

function Visit({ binding, returnTo, retry, disabled, children, credential }: Props & { credential: string }) {
  const directory = useOperation('rating.personal_directory');
  const create = useOperationAdmission('rating.personal_question_create');
  const manage = useOperationAdmission('rating.personal_question_lifecycle');
  const edit = useOperationAdmission('rating.personal_answer_set');
  const { locale, subjectId } = binding;
  const options = { locale: locale as never };
  const original =
    retry.current?.credential === credential && retry.current.bindingKey === binding.key ? retry.current : null;
  const [step, setStep] = useState<'overall' | 'list' | 'create' | 'answer'>(
    original ? (original.question ? 'answer' : 'create') : 'overall',
  );
  const [section, setSection] = useState<PersonalState>('active');
  const [undo, setUndo] = useState(false);
  const [page, setPage] = useState<ListPage>();
  const [prefix, setPrefix] = useState('');
  const [cursor, setCursor] = useState<string>();
  const [question, setQuestion] = useState<PersonalQuestion | null>(original?.question ?? null);
  const [label, setLabel] = useState(original?.action.kind === 'create' ? original.action.label : '');
  const [meaning, setMeaning] = useState(original?.action.kind === 'create' ? original.action.meaning : '');
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState<'clear' | 'retire' | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState<{
    read: QuestionRead;
    acknowledged: boolean;
  }>();
  const [denied, setDenied] = useState<'denied' | 'saved-denied' | null>(null);
  const active = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const initial = useRef(true);
  useLayoutEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    if (directory || !prefix) return;
    // Directory access can end while book answers remain available. Discard only the directory visit.
    setPage(undefined);
    setCursor(undefined);
    setPrefix('');
    if (step === 'list') {
      active.current?.abort();
      active.current = null;
      setPending(false);
      setReload({ read: { kind: 'read', state: section }, acknowledged: false });
    }
  }, [directory, prefix, section, step]);
  useLayoutEffect(() => {
    if (initial.current) {
      initial.current = false;
      return;
    }
    if (step === 'overall') trigger.current?.focus();
    else heading.current?.focus();
  }, [step, cursor, question, section, denied]);
  useLayoutEffect(() => {
    if (confirm) cancel.current?.focus();
    else if (previousFocus.current) {
      previousFocus.current.focus();
      previousFocus.current = null;
    }
  }, [confirm]);

  async function request(action: QuestionRead | PersonalRetry['action'], signal: AbortSignal): Promise<ReadResult> {
    const expected = { expectedReader: binding.reader, expectedCredential: credential };
    const headers = { 'X-CSRF-Token': credential };
    if (action.kind === 'read' && 'prefix' in action) {
      if (!directory) return { kind: 'unavailable' };
      // The private directory returns definitions only. Read one book answer after an explicit choice.
      const input = { state: action.state, prefix: action.prefix, ...(action.cursor && { cursor: action.cursor }) };
      const result = await readPersonalInventory({
        data: { ...expected, selection: { kind: 'directory', input } },
        headers,
        signal,
      });
      if (result.kind === 'denied') return { kind: 'denied' };
      if (result.kind !== 'directory' || result.page.next === action.cursor) return { kind: 'unavailable' };
      return result;
    }
    const result = await personalQuestionAction({
      data: { ...expected, targetId: subjectId, action },
      signal,
      headers,
    });
    if (action.kind === 'read' && result.kind === 'page' && result.page.next === action.cursor)
      return { kind: 'unavailable' };
    return result;
  }

  async function send(action: QuestionRead | PersonalRetry['action'], acknowledged = false) {
    if (!binding.isCurrent() || active.current || disabled) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setNotice('');
    previousFocus.current = null;
    setConfirm(null);
    setUndo(false);
    setReload(undefined);
    if (action.kind !== 'read') retry.current = { credential, bindingKey: binding.key, action, question };
    let result: ReadResult;
    try {
      result = await request(action, controller.signal);
    } catch {
      result = { kind: action.kind === 'read' ? 'unavailable' : 'uncertain' };
    }
    if (controller.signal.aborted || !binding.isCurrent()) return;
    active.current = null;
    setPending(false);
    if (result.kind === 'uncertain') return;
    retry.current = null;
    if (result.kind === 'denied' || result.kind === 'saved-denied') {
      setDenied(acknowledged ? 'saved-denied' : result.kind);
      setQuestion(null);
      setPage(undefined);
      setCursor(undefined);
      setPrefix('');
      setSection('active');
      setStep('list');
      setLabel('');
      setMeaning('');
      return;
    }
    if (result.kind === 'saved') {
      setQuestion(result.current);
      setStep('answer');
      if (!result.current) {
        setNotice(m.rating_personal_saved({}, options));
        setReload({ read: { kind: 'read', questionId: result.questionId }, acknowledged: true });
      } else if (action.kind === 'lifecycle') {
        const lifecycle = result.current.lifecycle;
        const matches = lifecycle.revision === action.expectedLifecycleRevision + 1 && lifecycle.state === action.state;
        setUndo(matches && action.state === 'retired');
        if (!matches) setNotice(m.rating_personal_state_changed({}, options));
        else if (action.state === 'active') setNotice(m.rating_personal_restored({}, options));
        setSection('active');
        setCursor(undefined);
      } else if (action.kind === 'answer') {
        const current = result.current.answer;
        const matches = current?.revision === (action.expectedRevision ?? 0) + 1 && current.units === action.units;
        setNotice(
          !matches
            ? m.rating_personal_replaced({}, options)
            : action.units === null
              ? m.library_my_ratings_cleared({}, options)
              : m.library_my_ratings_saved({}, options),
        );
      }
      return;
    }
    if ((result.kind === 'page' || result.kind === 'directory') && action.kind === 'read') {
      if (result.kind === 'page' && action.questionId) {
        setQuestion(result.page.questions[0]!);
        setStep('answer');
      } else {
        setPage(result.page);
        setCursor(action.cursor);
        setStep('list');
        setQuestion(null);
      }
      return;
    }
    if (action.kind === 'read') {
      setNotice(
        acknowledged ? m.rating_personal_saved({}, options) : m.subject_rating_control_unavailable({}, options),
      );
      setReload({ read: action, acknowledged });
    } else if ((action.kind === 'answer' || action.kind === 'lifecycle') && result.kind === 'conflict') {
      setNotice(m.rating_conflict_notice({}, options));
      setReload({ read: { kind: 'read', questionId: action.questionId }, acknowledged: false });
    } else setNotice(m.rating_personal_failed({}, options));
  }

  function list(next?: string, state: PersonalState = section, search = directory ? prefix : '') {
    if (!binding.isCurrent() || disabled) return;
    // Replacing the query can supersede only a list read. An editor keeps its own pending write.
    if (step === 'list' && active.current) {
      active.current.abort();
      active.current = null;
    }
    setSection(state);
    setPrefix(search);
    setStep('list');
    setQuestion(null);
    setPage(undefined);
    void send({ kind: 'read', state, ...(search && { prefix: search }), ...(next && { cursor: next }) });
  }
  function save(units: number | null) {
    if (!question || (question.targetChanged && units !== null)) return;
    void send({
      kind: 'answer',
      questionId: question.id,
      expectedRevision: question.answer?.revision ?? null,
      expectedLifecycleRevision: question.lifecycle.revision,
      units,
      key: crypto.randomUUID(),
    });
  }

  function transition(state: PersonalState) {
    if (!question || manage !== 'available') return;
    void send({
      kind: 'lifecycle',
      questionId: question.id,
      state,
      expectedLifecycleRevision: question.lifecycle.revision,
      key: crypto.randomUUID(),
    });
  }

  function ask(reason: 'clear' | 'retire') {
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setConfirm(reason);
  }

  const locked = pending || !!original;
  const answer = question?.answer;
  const retired = question?.lifecycle.state === 'retired';
  const retiredList = section === 'retired';
  const backToOverall = denied || question?.targetChanged || (step === 'list' && !retiredList);
  const paged = !!cursor || !!page?.next;
  const sameName = page?.questions.filter((item) => item.label === question?.label).map((item) => item.id) ?? [];
  return (
    <>
      <div hidden={step !== 'overall'}>
        {children}
        <Button
          ref={trigger}
          type="button"
          variant="outline"
          className="ui-control mt-3 min-h-11 w-full"
          disabled={disabled}
          onClick={() => list(undefined, 'active')}
        >
          <LockKeyhole aria-hidden />
          {m.rating_personal_title({}, options)}
          <ChevronRight aria-hidden className="ms-auto" />
        </Button>
      </div>
      {step !== 'overall' && (
        <div className="min-w-0 space-y-3 wrap-anywhere" aria-busy={pending}>
          <Button
            type="button"
            variant="ghost"
            className="ui-control min-h-11"
            disabled={locked}
            onClick={() => {
              if (backToOverall) {
                setStep('overall');
                setDenied(null);
                setNotice('');
                setReload(undefined);
                setPage(undefined);
                setCursor(undefined);
                setPrefix('');
              } else if (step === 'list') list(undefined, 'active');
              else list(cursor);
            }}
          >
            <ArrowLeft aria-hidden />
            {backToOverall
              ? m.rating_personal_back({}, options)
              : step === 'answer' && retiredList
                ? m.rating_personal_retired({}, options)
                : m.rating_personal_title({}, options)}
          </Button>
          <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
            {denied === 'saved-denied'
              ? m.rating_personal_saved_no_access({}, options)
              : step === 'create'
                ? m.rating_personal_add({}, options)
                : (question?.label ??
                  (retiredList ? m.rating_personal_retired({}, options) : m.rating_personal_title({}, options)))}
          </h3>
          {denied === 'saved-denied' ? (
            <MyQuestionsLink />
          ) : denied ? (
            <p role="alert">{m.subject_rating_control_unavailable({}, options)}</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">{m.rating_personal_privacy({}, options)}</p>
              {question && (
                <div className="space-y-1">
                  <p className="whitespace-pre-wrap text-sm" dir="auto">
                    {question.meaning}
                  </p>
                  {(paged || sameName.length > 1) && (
                    <ResourceIdentifier
                      label={m.rating_population_source_question({}, options)}
                      value={question.id}
                      peers={sameName}
                    />
                  )}
                </div>
              )}
              {notice && (
                <p role="status" className="text-sm">
                  {notice}
                </p>
              )}
              {pending && (
                <p role="status" className="text-sm">
                  {original
                    ? m.subject_rating_control_saving({}, options)
                    : m.subject_rating_control_reading({}, options)}
                </p>
              )}
              {step === 'list' && directory && (
                <fieldset disabled={disabled} className="min-w-0">
                  <WorkQuestionSearch
                    key={section}
                    value={prefix}
                    submit={(value) => list(undefined, section, value)}
                  />
                </fieldset>
              )}
              {original && !pending ? (
                <div className="space-y-2">
                  <p role="status">{m.realm_question_action_uncertain({}, options)}</p>
                  <p>
                    {original.action.kind === 'create'
                      ? original.action.label
                      : original.action.kind === 'lifecycle'
                        ? original.action.state === 'active'
                          ? m.realm_question_restore({}, options)
                          : m.realm_question_retire({}, options)
                        : original.action.units === null
                          ? m.subject_rating_control_original_clear({}, options)
                          : m.subject_rating_control_original_save(
                              { score: String(original.action.units), max: '10' },
                              options,
                            )}
                  </p>
                  {original.action.kind === 'create' && (
                    <p className="whitespace-pre-wrap text-sm">{original.action.meaning}</p>
                  )}
                  <Button type="button" className="ui-control" onClick={() => void send(original.action)}>
                    {m.subject_section_retry({}, options)}
                  </Button>
                </div>
              ) : reload ? (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    className="ui-control"
                    onClick={() => void send(reload.read, reload.acknowledged)}
                  >
                    {reload.read.questionId
                      ? m.library_my_ratings_review_original({}, options)
                      : m.library_my_ratings_retry_page({}, options)}
                  </Button>
                  {reload.read.cursor && (
                    <Button type="button" variant="outline" className="ui-control" onClick={() => list()}>
                      {m.rating_population_restart({}, options)}
                    </Button>
                  )}
                </div>
              ) : step === 'list' && page ? (
                <>
                  {!retiredList && create === 'available' && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pending}
                      className="ui-control min-h-11 w-full"
                      onClick={() => {
                        setLabel('');
                        setMeaning('');
                        setQuestion(null);
                        setStep('create');
                      }}
                    >
                      <Plus aria-hidden />
                      {m.rating_personal_add({}, options)}
                    </Button>
                  )}
                  {page.questions.length === 0 && (prefix || paged || retiredList) && (
                    <p role="status">
                      {prefix || paged
                        ? m.rating_personal_no_match({}, options)
                        : m.rating_personal_retired_empty({}, options)}
                    </p>
                  )}
                  <ul className="divide-y">
                    {page.questions.map((item) => {
                      const peers = page.questions.filter((row) => row.label === item.label).map((row) => row.id);
                      return (
                        <li key={item.id} className="min-w-0 py-1">
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={pending}
                            className="h-auto min-h-11 w-full justify-between rounded-md px-1 py-2 text-start whitespace-normal"
                            onClick={() => {
                              if (!('answer' in item)) {
                                void send({ kind: 'read', questionId: item.id });
                                return;
                              }
                              setQuestion(item);
                              setStep('answer');
                            }}
                          >
                            <span className="min-w-0 space-y-1">
                              <bdi className="block">{item.label}</bdi>
                              <span className="line-clamp-2 text-sm font-normal text-muted-foreground" dir="auto">
                                {item.meaning}
                              </span>
                            </span>
                            {'answer' in item && (
                              <span className="shrink-0 tabular-nums">
                                {item.answer?.units == null ? '—' : item.answer.units + ' / 10'}
                              </span>
                            )}
                            <ChevronRight aria-hidden />
                          </Button>
                          {(paged || peers.length > 1) && (
                            <ResourceIdentifier
                              label={m.rating_population_source_question({}, options)}
                              value={item.id}
                              peers={peers}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap gap-2">
                    {cursor && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        className="ui-control"
                        onClick={() => list()}
                      >
                        {m.rating_population_restart({}, options)}
                      </Button>
                    )}
                    {page.next && (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={pending}
                        className="ui-control"
                        onClick={() => list(page.next!)}
                      >
                        {m.rating_population_next({}, options)}
                      </Button>
                    )}
                  </div>
                  {!retiredList && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control min-h-11 text-muted-foreground"
                      disabled={pending}
                      onClick={() => list(undefined, 'retired')}
                    >
                      {m.rating_personal_retired({}, options)}
                      <ChevronRight aria-hidden />
                    </Button>
                  )}
                </>
              ) : step === 'create' ? (
                <>
                  <DefinitionTextField field="label" personal value={label} disabled={pending} onChange={setLabel} />
                  <DefinitionTextField
                    field="meaning"
                    personal
                    value={meaning}
                    disabled={pending}
                    onChange={setMeaning}
                  />
                  <p className="text-sm tabular-nums">
                    {m.rating_native_scale({ min: '0', max: '10', step: '1' }, options)}
                  </p>
                  <Button
                    type="button"
                    className="ui-control min-h-11 w-full"
                    disabled={
                      pending ||
                      create !== 'available' ||
                      !label.trim() ||
                      !meaning.trim() ||
                      [...label].length > 200 ||
                      [...meaning].length > 2000
                    }
                    onClick={() => void send({ kind: 'create', label, meaning, key: crypto.randomUUID() })}
                  >
                    {m.rating_personal_add({}, options)}
                  </Button>
                </>
              ) : (
                step === 'answer' &&
                question && (
                  <>
                    <div hidden={confirm !== null} className="min-w-0 space-y-2">
                      {retired || question.targetChanged ? (
                        <>
                          {question.targetChanged ? (
                            answer?.units != null && (
                              <p role="status" className="text-sm">
                                {edit === 'available'
                                  ? m.library_my_ratings_clear_only({}, options)
                                  : m.subject_rating_control_unavailable({}, options)}
                              </p>
                            )
                          ) : (
                            <p role="status" className="text-sm">
                              {m.rating_personal_retired_detail({}, options)}
                            </p>
                          )}
                          <p className="font-medium tabular-nums">
                            {m.rating_personal_heading({}, options)} ·{' '}
                            {answer?.units == null
                              ? m.subject_rating_control_unrated({}, options)
                              : answer.units + ' / 10'}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {!question.targetChanged && manage === 'available' && (
                              <Button
                                className="ui-control min-h-11"
                                type="button"
                                disabled={locked}
                                onClick={() => transition('active')}
                              >
                                {undo ? m.rw_personal_undo({}, options) : m.realm_question_restore({}, options)}
                              </Button>
                            )}
                            {answer?.units != null && edit === 'available' && (
                              <Button
                                type="button"
                                variant="ghost"
                                className="ui-control min-h-11"
                                disabled={locked}
                                onClick={() => ask('clear')}
                              >
                                {m.library_my_ratings_clear({}, options)}
                              </Button>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          {edit !== 'available' ? (
                            <p role="status">
                              {answer?.units == null
                                ? m.subject_rating_control_unrated({}, options)
                                : answer.units + ' / 10'}{' '}
                              · {m.subject_rating_control_unavailable({}, options)}
                            </p>
                          ) : (
                            <RatingControlView
                              key={question.id + '-' + answer?.revision + '-' + question.lifecycle.revision}
                              question={{ ...question, revision: 1 }}
                              subjectId={subjectId}
                              returnTo={returnTo}
                              locale={locale}
                              state={{ kind: 'ready', units: answer?.units ?? null, audience: 'private' }}
                              nativeFallback={false}
                              personalQuestion
                              discrete
                              inDialog
                              pending={pending}
                              failure={null}
                              onSet={save}
                              onClear={() => ask('clear')}
                            />
                          )}
                          {manage === 'available' && (
                            <Button
                              className="ui-control min-h-11 text-muted-foreground"
                              variant="ghost"
                              type="button"
                              disabled={locked}
                              onClick={() => ask('retire')}
                            >
                              {m.realm_question_retire({}, options)}
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                    {confirm && (
                      <>
                        <p>
                          {confirm === 'retire' ? (
                            m.rating_personal_retire_detail({}, options)
                          ) : (
                            <>
                              {m.library_my_ratings_confirm_clear_title({}, options)} · {answer?.units} / 10
                            </>
                          )}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            ref={cancel}
                            type="button"
                            variant="outline"
                            className="ui-control min-h-11"
                            onClick={() => setConfirm(null)}
                          >
                            {m.action_cancel({}, options)}
                          </Button>
                          <Button
                            type="button"
                            className="ui-control min-h-11"
                            disabled={locked || (confirm === 'retire' ? manage : edit) !== 'available'}
                            onClick={() => (confirm === 'retire' ? transition('retired') : save(null))}
                          >
                            {confirm === 'retire'
                              ? m.realm_question_retire({}, options)
                              : m.library_my_ratings_confirm_clear({}, options)}
                          </Button>
                        </div>
                      </>
                    )}
                  </>
                )
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
