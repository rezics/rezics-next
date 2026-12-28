import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDownIcon, HistoryIcon, LayersIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import {
  PracticeChoices,
  PracticeHeading,
  PracticeStart,
  selectionProgress,
  type Practice,
  type PracticeReturn,
} from './study-practice';
import { StudyBreak, type BreakAction } from './study-break';
import { StudySelection, StudyHint } from './study-selection';
import { StudySyncText, useReadingSync, useSyncText } from './reading-sync';
import { studySync } from './study-sync';
import { StudyTransfer } from './study-transfer';
import { changedDeck, editStudySet, type StudyChange } from './study-log';
import { StudyHolds } from './study-holds';
import { StudyLog } from './study-log-view';
import { StudyWindowPicker } from './study-window-picker';
import { answerLimit, sameRange, studyAnswer, type StudyRange } from './study-window';
import { StudyNavigation } from './study-navigation';
import { StudyQuestion, StudySource, StudyRatings, studyReference } from './study-content';
import type { PassageKey, PassageRead, PassageResult } from './passage-directory-read';
import {
  cardLimit,
  pauseDays,
  withoutPause,
  newCard,
  passageId,
  promptLimit,
  studyDeck,
  type Deck,
  type StudyCard,
  type StudySet,
} from './study-deck';

export type StudyAction = (target: PassageKey) => ReactNode;
type Props = {
  reader: string | null;
  enabled: boolean;
  admitted: boolean;
  locale: Locale;
  resume: PracticeReturn | undefined;
  returning: PassageKey | undefined;
  opening: boolean;
  dismissBookmark: () => void;
  request: (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;
  open: (target: PassageKey, failed: (failure: PassageResult) => void) => void;
  denied: () => void;
};
type Draft = {
  previous?: StudyCard;
  target: PassageKey;
  prompt: string;
  range?: StudyRange | undefined;
  browsing?: number | undefined;
};
type Undo = {
  deck: Deck;
  target: PassageKey | undefined;
  practice: Practice | undefined;
  imported?: ReadonlySet<string>;
};
const byDue = (a: StudyCard, b: StudyCard) => a.due - b.due;
const idOf = (card: StudyCard) => passageId(card.target);

export function useStudyCards({
  reader,
  enabled,
  admitted,
  locale,
  resume,
  returning,
  opening,
  dismissBookmark,
  request,
  open,
  denied,
}: Props) {
  const options = { locale };
  const [deck, setDeck] = useState<Deck>();
  const [storage, setStorage] = useState<'conflict' | 'unavailable' | 'admission'>();
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState(!!returning);
  const continuation = useRef(resume);
  const [practice, setPractice] = useState<Practice>();
  const [held, setHeld] = useState<ReadonlySet<string>>(() => new Set());
  const [selected, setSelected] = useState(returning && passageId(returning));
  const [now, setNow] = useState(Date.now);
  const [undo, setUndo] = useState<Undo>();
  const [draft, setDraft] = useState<Draft>();
  const [mode, setMode] = useState<'review' | 'remove' | 'replace' | 'transfer' | 'copied' | 'choose' | 'log' | 'held'>(
    'review',
  );
  const [source, setSource] = useState<PassageResult>();
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const warning = useRef<HTMLDivElement>(null);
  const recovery = useRef<HTMLButtonElement>(null);
  const focus = useRef(!!returning);
  const lifetime = useRef<AbortController | null>(null);
  const pending = useRef<AbortController | null>(null);
  const cards = deck?.cards ?? [];
  // Holds change the regular queue only. Dates, transfer and recall still use the full deck.
  const queue = cards.filter((card) => !held.has(idOf(card)));
  const current = practice
    ? cards.find((card) => idOf(card) === practice.remaining[0])
    : (cards.find((card) => idOf(card) === selected) ?? queue[0]);
  const onHold = !!current && held.has(idOf(current));
  const queuedDue = queue.filter((card) => card.due <= now).length;
  const due = cards.filter((card) => card.due <= now).length;
  const busy = saving || opening;
  const choosing = mode === 'choose' || mode === 'copied';
  const managing = mode === 'transfer' || choosing || mode === 'log' || mode === 'held';
  const editing = enabled && (!!draft || managing || saving);

  function hideSource() {
    pending.current?.abort();
    setLoading(false);
    setSource(undefined);
  }

  function pauseStudy() {
    hideSource();
    setMode('review');
    setExpanded(false);
  }

  function review(target?: PassageKey) {
    hideSource();
    setDraft(undefined);
    setMode('review');
    setSelected(target && passageId(target));
    setExpanded(true);
    setNow(Date.now());
    focus.current = true;
  }

  function release(target?: PassageKey) {
    const next = new Set(held);
    if (target) next.delete(passageId(target));
    else next.clear();
    setHeld(next);
    review(target);
  }

  function choose() {
    hideSource();
    setMode('choose');
    focus.current = true;
  }

  function move(next?: Practice) {
    setPractice(next);
    if ((!next || choosing || mode === 'log') && undo?.practice) setUndo({ ...undo, practice: undefined });
    review();
  }

  // A directory page change does not replace an in-progress question. Session changes unmount Directory.
  const ready = enabled && !!reader && (admitted || !!deck);
  useLayoutEffect(() => {
    if (!ready || !reader) {
      setPractice(undefined);
      setHeld(new Set());
      setDeck(undefined);
      setStorage(undefined);
      setSaving(false);
      setUndo(undefined);
      setDraft(undefined);
      setMode('review');
      hideSource();
      return;
    }
    const controller = new AbortController();
    lifetime.current = controller;
    void studyDeck(reader, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (result.state !== 'ready') return setStorage(result.state);
      setStorage(undefined);
      const saved = continuation.current;
      continuation.current = undefined;
      // A stale practice return must never silently switch to a graded question.
      if (saved && saved.version !== result.deck.version) return setStorage('conflict');
      if (saved) {
        setPractice(saved.round);
        setHeld(saved.held);
      }
      setDeck({ ...result.deck, cards: result.deck.cards.sort(byDue) });
      setNow(Date.now());
    });
    return () => {
      controller.abort();
      pending.current?.abort();
    };
  }, [ready, reader, revision]);

  const sync = useSyncText(reader, 'study');
  const control = useReadingSync(
    reader,
    studySync,
    !ready || busy || !!draft || !!practice || mode !== 'review',
    () => {
      // A refreshed deck cannot inherit a revealed answer or an Undo from a different version.
      hideSource();
      setUndo(undefined);
      setHeld(new Set());
      setRevision((n) => n + 1);
    },
  );

  const expires = deck?.paused?.expires;
  const upcoming = expires && expires > now ? Math.min(expires, cards[due]?.due ?? Infinity) : cards[due]?.due;
  useLayoutEffect(() => {
    const update = () => setNow(Date.now());
    const timer =
      upcoming === undefined
        ? undefined
        : window.setTimeout(update, Math.max(1, Math.min(86400000, upcoming - Date.now())));
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [upcoming, now]);

  useLayoutEffect(() => {
    if (!focus.current) return;
    if (!panel.current || (managing && storage && recovery.current)) {
      if (recovery.current) {
        focus.current = false;
        const active = document.activeElement;
        if (managing || active === document.body || active === document.getElementById('main-content'))
          recovery.current.focus();
      }
      return;
    }
    focus.current = false;
    const node =
      draft?.browsing !== undefined ? panel.current : (panel.current.querySelector('textarea') ?? panel.current);
    node.focus({ preventScroll: true });
    if (draft?.browsing !== undefined || mode === 'copied' || mode === 'log' || mode === 'held') {
      panel.current.scrollIntoView({ block: 'start' });
      return;
    }
    (node === panel.current || panel.current.clientHeight < window.innerHeight - 200
      ? panel.current
      : node
    ).scrollIntoView({ block: 'nearest' });
  });

  useLayoutEffect(() => {
    if (!storage || !expanded || mode !== 'review' || draft) return;
    recovery.current?.focus({ preventScroll: true });
    warning.current?.scrollIntoView({ block: 'start' });
  }, [storage, expanded, mode, draft]);

  async function reveal(target: PassageKey, range?: StudyRange, browsing?: number) {
    hideSource();
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    if (!draft && panel.current?.contains(document.activeElement)) focus.current = true;
    const start = browsing ?? range?.start ?? 0;
    const result = await request({ kind: 'study', target, start }, controller.signal);
    if (controller.signal.aborted) return;
    setLoading(false);
    if (result?.state === 'denied') return denied();
    setSource(studyAnswer(result ?? { state: 'unavailable' }, browsing === undefined ? range : undefined));
    if (panel.current?.contains(document.activeElement)) focus.current = true;
  }

  function edit(target: PassageKey, previous?: StudyCard) {
    review(previous?.target);
    const range = previous && idOf(previous) === passageId(target) ? previous.range : undefined;
    setDraft({ target, prompt: previous?.prompt ?? '', ...(previous && { previous }), range });
    void reveal(target, range);
  }

  function preview(question: Draft, range: StudyRange | undefined, browsing?: number) {
    setDraft({ ...question, range, browsing });
    focus.current = true;
    void reveal(question.target, range, browsing);
  }

  async function accessDeck(next?: Deck) {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || !reader || !deck || busy) return;
    setSaving(true);
    const result = await studyDeck(reader, signal, next);
    if (signal.aborted) return;
    setSaving(false);
    if (result.state !== 'ready') {
      if (managing) focus.current = true;
      setStorage(result.state);
      return false;
    }
    if (!next && result.deck.version !== deck.version) {
      focus.current = true;
      setStorage('conflict');
      return false;
    }
    setStorage(undefined);
    if (next) setDeck({ ...result.deck, cards: result.deck.cards.sort(byDue) });
    return true;
  }

  async function changeBreak(action: BreakAction) {
    const signal = lifetime.current?.signal;
    if (!deck || busy || !signal || signal.aborted) return;
    if (action === 'discard') {
      if (await accessDeck(withoutPause(deck))) review(current?.target);
      return;
    }
    hideSource();
    setSaving(true);
    const result = await request({ kind: 'list' }, signal);
    if (signal.aborted) return;
    setSaving(false);
    if (result?.state === 'denied') return denied();
    if (result?.state !== 'listed') return setStorage('admission');
    if (action === 'save' && practice && practice.selection?.kind !== 'due') {
      const { remaining, revisit, total } = practice;
      const paused = { remaining, revisit, total, removed: 0, expires: Date.now() + pauseDays * 86400000 };
      if (await accessDeck({ ...deck, paused })) move();
    } else if (action === 'resume' && deck.paused && (await accessDeck())) {
      const { remaining, revisit, total, expires } = deck.paused;
      if (expires <= Date.now()) return setNow(Date.now());
      move({ remaining, revisit, total, resumed: true });
    }
  }

  async function advance(next?: Practice) {
    if (
      next?.resumed &&
      !next.remaining.length &&
      !next.revisit.length &&
      deck?.paused &&
      !(await accessDeck(withoutPause(deck)))
    )
      return;
    move(next);
  }

  async function saveSet(original: string | undefined, next?: StudySet) {
    if (!deck || !(await accessDeck(editStudySet(deck, original, next)))) return false;
    if (undo) setUndo({ ...undo, deck: editStudySet(undo.deck, original, next, undo.imported) });
    return true;
  }

  async function record(enabled: boolean) {
    function update({ log: _log, ...rest }: Deck): Deck {
      return enabled ? { ...rest, log: [] } : rest;
    }
    if (!deck || !(await accessDeck(update(deck)))) return;
    if (undo) setUndo({ ...undo, deck: update(undo.deck) });
    focus.current = true;
  }

  async function commit(next: StudyCard[], target?: PassageKey, restore?: PassageKey, change?: StudyChange) {
    if (!deck) return;
    const updated = changedDeck(deck, next, change);
    const finished =
      practice?.resumed && !target && restore && practice.remaining.length === 1 && !practice.revisit.length;
    if (!(await accessDeck(finished ? withoutPause(updated) : updated))) return;
    const imported = change && 'imported' in change ? change.imported : undefined;
    if (held.size) {
      // A replaced question from a file can reuse the key. Don't transfer a hold across replacement or its undo.
      const replaced = change && 'undo' in change ? undo?.imported : imported;
      const present = new Set(next.map(idOf));
      setHeld(new Set([...held].filter((key) => present.has(key) && !replaced?.has(key))));
    }
    setUndo(restore || imported ? { deck, target: restore, practice, ...(imported && { imported }) } : undefined);
    if (practice) {
      // A replacement follows its new bookmark. Removal advances. Undo restores the prior round.
      const remaining = practice.remaining.slice(1);
      if (target) remaining.unshift(passageId(target));
      let selection = practice.selection;
      if (selection && restore) {
        const original = passageId(restore);
        const present = new Set(next.map(idOf));
        const keys = selection.keys.map((key) => (key === original && target ? passageId(target) : key));
        selection = { ...selection, keys: keys.filter((key) => present.has(key)) };
      }
      setPractice(restore ? { ...practice, remaining, selection } : undo?.practice);
    }
    review(target);
  }

  function save(question: Draft) {
    const prompt = question.prompt.trim();
    if (!prompt || source?.state !== 'answer' || question.browsing !== undefined) return;
    const { previous, target, range } = question;
    const same = previous && idOf(previous) === passageId(target);
    const reset = same && !sameRange(previous.range, range);
    const card = same && !reset ? { ...previous, prompt } : { ...newCard(target, prompt), ...(range && { range }) };
    void commit(
      [...cards.filter((item) => item !== previous), card],
      target,
      previous?.target,
      reset ? { reset: passageId(target) } : undefined,
    );
  }

  function reload() {
    setHeld(new Set());
    move();
    setUndo(undefined);
    setDeck(undefined);
    setStorage(undefined);
    setRevision((value) => value + 1);
  }

  const studyAction: StudyAction = (target) => {
    if (!deck || !ready || managing || (practice && expanded && mode !== 'replace')) return null;
    const existing = cards.find((card) => idOf(card) === passageId(target));
    const replacing = mode === 'replace';
    return (
      <Button
        size="sm"
        variant="outline"
        disabled={busy || !!draft || (replacing && !!existing)}
        onClick={() => {
          dismissBookmark();
          if (!expanded && practice) move();
          if (existing) review(target);
          else edit(target, replacing ? current : undefined);
        }}
      >
        {existing ? m.study_view() : replacing ? m.study_use() : m.study_add()}
      </Button>
    );
  };
  const target = draft?.target ?? current?.target;
  const answer = source?.state === 'answer' ? source : undefined;
  const readable = target && (
    <StudySource
      target={target}
      source={source}
      loading={loading}
      cards={cards}
      locale={locale}
      reveal={(key) => reveal(key, draft ? draft.range : current?.range, draft?.browsing)}
    />
  );
  const previousKey = undo?.target && !undo.imported && passageId(undo.target);
  const previous = previousKey && cards.find((card) => idOf(card) === previousKey);
  const cancel = () => review(draft?.previous?.target ?? current?.target);
  const full = cards.length >= cardLimit;
  const date = (time: number) => new Date(time).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const conflict = storage === 'conflict';
  const label = m.study_title({}, options);
  const selection = practice?.selection;
  const selectedSet = selection?.setName && deck?.sets?.find((set) => set.name === selection.setName);
  const members = selectedSet && new Set(selectedSet.keys);
  const roundName =
    selectedSet &&
    members &&
    selection &&
    members.size === selection.keys.length &&
    selection.keys.every((key) => members.has(key))
      ? selectedSet.name
      : undefined;
  const breakControls = deck &&
    !draft &&
    mode === 'review' &&
    practice?.selection?.kind !== 'due' &&
    (!practice || !!(practice.remaining.length + practice.revisit.length)) && (
      <StudyBreak
        deck={deck}
        practice={practice}
        now={now}
        locale={locale}
        busy={busy || conflict}
        change={changeBreak}
        exit={() => move()}
      />
    );
  const logButton = !practice && mode === 'review' && (
    <Button
      variant="ghost"
      size="sm"
      className="h-auto min-h-9 max-w-full px-1 py-1 whitespace-normal text-primary"
      disabled={busy || conflict}
      onClick={() => {
        hideSource();
        setMode('log');
        focus.current = true;
      }}
    >
      <HistoryIcon aria-hidden />
      {deck?.log ? m.study_log_active() : m.study_log_title()}
    </Button>
  );
  const studyPanel =
    !ready || (!deck && !storage) ? null : (
      <div className="min-w-0 text-sm wrap-anywhere">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            ref={toggle}
            aria-expanded={expanded}
            className="group flex min-h-10 max-w-full flex-wrap items-center gap-x-2 rounded-sm text-start font-medium text-primary focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            onClick={() => (expanded ? pauseStudy() : review(current?.target))}
            disabled={busy || editing}
          >
            <LayersIcon aria-hidden className="size-4" />
            {label}
            {cards.length > 0 && (
              <span className="font-normal text-muted-foreground">
                {practice?.selection || practice?.resumed
                  ? !expanded && selectionProgress(practice)
                  : m.study_count({ due, total: cards.length })}
                {!expanded && !practice && expires && expires > now && (
                  <> · {sync?.until.replace('{date}', date(expires)) ?? m.study_break_until({ date: date(expires) })}</>
                )}
                {!expanded && !practice && held.size > 0 && <> · {m.study_held({ count: held.size })}</>}
              </span>
            )}
            <ChevronDownIcon aria-hidden className="size-4 group-aria-expanded:rotate-180" />
          </button>
          {control}
        </div>
        {storage && (
          <div ref={warning} role="alert" className="flex scroll-my-24 flex-wrap items-center gap-2">
            {conflict
              ? (sync?.conflict ??
                (deck
                  ? mode === 'transfer'
                    ? m.study_transfer_changed()
                    : m.study_conflict()
                  : m.study_round_changed()))
              : storage === 'admission'
                ? m.library_passage_error()
                : m.study_storage()}
            {(conflict || !deck || mode === 'transfer') && (
              <Button ref={recovery} variant="outline" size="sm" disabled={busy} onClick={reload}>
                {m.study_reload()}
              </Button>
            )}
          </div>
        )}
        {expanded && deck && (
          <div
            ref={panel}
            tabIndex={-1}
            role="region"
            aria-label={label}
            className="max-w-2xl scroll-my-24 space-y-3 rounded-lg bg-muted/50 p-4 focus-visible:outline-2 focus-visible:outline-ring"
            onKeyDown={(event) => {
              if (event.defaultPrevented || event.key !== 'Escape' || event.nativeEvent.isComposing || busy) return;
              event.preventDefault();
              if (draft?.browsing !== undefined) preview(draft, draft.range);
              else if (draft || mode !== 'review') cancel();
              else {
                pauseStudy();
                toggle.current?.focus();
              }
            }}
          >
            {!practice && breakControls}
            {managing ? null : practice && !draft && mode === 'review' ? (
              <>
                {roundName && (
                  <h3 className="text-base font-semibold" dir="auto">
                    {roundName}
                  </h3>
                )}
                <PracticeHeading pause={breakControls} choose={choose} practice={practice} busy={busy} move={move} />
              </>
            ) : held.size && !draft && mode === 'review' ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span role="status" className="font-medium tabular-nums">
                  {queuedDue || !due ? m.study_queue_due({ count: queuedDue }) : m.study_hold_all()}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    hideSource();
                    setMode('held');
                    focus.current = true;
                  }}
                >
                  {m.study_held({ count: held.size })}
                </Button>
              </div>
            ) : (
              <p className="text-muted-foreground">{sync?.study ?? m.study_scope()}</p>
            )}
            {mode === 'held' ? (
              <StudyHolds
                cards={cards}
                held={held}
                busy={busy}
                locale={locale}
                request={request}
                denied={denied}
                date={date}
                cancel={cancel}
                release={release}
              />
            ) : mode === 'log' ? (
              <StudyLog
                deck={deck}
                current={current}
                locale={locale}
                busy={busy || conflict}
                cancel={cancel}
                record={record}
                open={review}
                start={move}
              />
            ) : choosing ? (
              <StudySelection
                cards={cards}
                held={held}
                sets={deck.sets ?? []}
                save={saveSet}
                copied={mode === 'copied'}
                initial={practice?.selection}
                locale={locale}
                now={now}
                busy={busy || conflict}
                request={request}
                denied={denied}
                cancel={cancel}
                start={async (round) => {
                  if (await accessDeck()) move(round);
                }}
              />
            ) : mode === 'transfer' && reader ? (
              <StudyTransfer
                deck={deck}
                reader={reader}
                locale={locale}
                request={request}
                denied={denied}
                busy={busy || conflict}
                cancel={cancel}
                conflict={() => {
                  focus.current = true;
                  setStorage('conflict');
                }}
                create={async (set) => {
                  if (await saveSet(undefined, set)) {
                    focus.current = true;
                    setMode('copied');
                  }
                }}
                apply={(next, target, imported) => void commit(next, target, current?.target, { imported })}
              />
            ) : draft?.browsing !== undefined ? (
              <StudyWindowPicker
                section={answer?.section && { ...answer, total: answer.section.total }}
                status={readable}
                start={draft.browsing}
                limit={answerLimit}
                move={(start) => preview(draft, draft.range, start)}
                cancel={() => preview(draft, draft.range)}
                choose={(start, end) => {
                  if (!answer?.section) return;
                  const range =
                    !start && end === Math.min(answerLimit, answer.section.total)
                      ? undefined
                      : { start, end, fingerprint: answer.section.fingerprint };
                  preview(draft, range);
                }}
              />
            ) : draft ? (
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  save(draft);
                }}
              >
                {readable}
                {(answer || source?.state === 'stale') && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      preview(
                        draft,
                        draft.range,
                        answer && draft.range ? Math.max(0, draft.range.end - answerLimit, draft.range.start - 160) : 0,
                      )
                    }
                  >
                    {m.study_window_choose()}
                  </Button>
                )}
                <label className="grid gap-1 font-medium">
                  {m.study_question()}
                  <Textarea
                    className="bg-background font-normal"
                    dir="auto"
                    maxLength={promptLimit}
                    value={draft.prompt}
                    readOnly={busy}
                    onChange={(event) => setDraft({ ...draft, prompt: event.target.value })}
                  />
                </label>
                {!draft.previous && full && <p role="status">{m.study_full({ limit: cardLimit })}</p>}
                {draft.previous &&
                  (idOf(draft.previous) !== passageId(draft.target) ? (
                    <p>{m.study_reset()}</p>
                  ) : (
                    !sameRange(draft.previous.range, draft.range) && <p role="status">{m.study_window_reset()}</p>
                  ))}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    disabled={busy || conflict || !answer || !draft.prompt.trim() || (!draft.previous && full)}
                  >
                    {m.study_save()}
                  </Button>
                  <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
                    {m.action_cancel()}
                  </Button>
                </div>
              </form>
            ) : current ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                  <span className="flex flex-wrap items-center gap-x-2">
                    {m.study_history({ reviews: current.reviews, misses: current.misses })}
                    {logButton}
                  </span>
                  <span>
                    {onHold && <>{m.study_hold_label()} · </>}
                    {current.due <= now ? m.study_due() : m.study_next({ date: date(current.due) })}
                  </span>
                </div>
                <StudyQuestion current={current} cards={cards} practice={!!practice} revealed={!!answer} />
                {mode !== 'review' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p>
                      {mode === 'remove' ? m.study_confirm() : m.study_choose()} {mode === 'remove' && sync?.changes}
                    </p>
                    <Button variant="outline" size="sm" disabled={busy} onClick={cancel}>
                      {m.action_cancel()}
                    </Button>
                    {mode === 'remove' && (
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={busy || conflict}
                        onClick={() =>
                          void commit(
                            cards.filter((item) => item !== current),
                            undefined,
                            current.target,
                          )
                        }
                      >
                        {m.library_remove()}
                      </Button>
                    )}
                  </div>
                ) : (
                  <>
                    {readable}
                    <div className="flex flex-wrap gap-2">
                      {!source && !loading && (
                        <Button onClick={() => void reveal(current.target, current.range)}>{m.study_reveal()}</Button>
                      )}
                      {!practice && onHold && (
                        <>
                          <Button variant="outline" disabled={busy} onClick={() => release(current.target)}>
                            {m.study_restore_card()}
                          </Button>
                          <Button variant="ghost" disabled={busy} onClick={() => review()}>
                            {m.study_practice_exit()}
                          </Button>
                        </>
                      )}
                      {!onHold && (!practice || practice.selection?.kind === 'due') && answer && current.due <= now && (
                        <StudyRatings
                          current={current}
                          locale={locale}
                          disabled={busy || conflict}
                          grade={({ rated, decision }) =>
                            void commit(
                              cards.map((item) => (item === current ? rated : item)),
                              undefined,
                              current.target,
                              { decision },
                            )
                          }
                        />
                      )}
                      {!practice && !onHold && current.due <= now && (
                        <Button
                          variant="outline"
                          className="h-auto min-h-9 max-w-full py-1 whitespace-normal"
                          disabled={busy}
                          onClick={() => {
                            setHeld(new Set(held).add(idOf(current)));
                            review();
                          }}
                        >
                          {m.study_hold()}
                        </Button>
                      )}
                      {practice && (
                        <PracticeChoices practice={practice} revealed={!!answer} busy={busy} move={advance} />
                      )}
                      {(practice?.selection || practice?.resumed) && !source && !loading && (
                        <StudyHint
                          key={idOf(current)}
                          card={current}
                          locale={locale}
                          request={request}
                          denied={denied}
                        />
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {answer && (
                        <Button
                          size="sm"
                          variant="outline"
                          aria-disabled={busy}
                          onClick={() => !busy && open(current.target, setSource)}
                        >
                          {m.library_passage_open()}
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => edit(current.target, current)}>
                        {m.study_edit()}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          hideSource();
                          setMode('replace');
                          focus.current = true;
                        }}
                      >
                        {m.study_change()}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          hideSource();
                          setMode('remove');
                          focus.current = true;
                        }}
                      >
                        {m.study_remove()}
                      </Button>
                    </div>
                    {!practice && cards.length > 1 && (
                      <StudyNavigation
                        key={idOf(current)}
                        cards={cards}
                        queue={queue}
                        current={current}
                        busy={busy}
                        review={review}
                        now={now}
                        date={date}
                      />
                    )}
                  </>
                )}
              </>
            ) : (
              !practice && (
                <>
                  <p>{held.size ? m.study_hold_scope() : m.study_empty()}</p>
                  {logButton}
                </>
              )
            )}
            {undo && (!practice || undo.practice) && !draft && mode === 'review' && (
              <div className="flex flex-wrap items-center gap-2" role="status">
                {undo.imported && <span>{m.study_transfer_saved({ count: undo.imported.size })}</span>}
                {previous && previous !== current && (
                  <span className="text-muted-foreground">
                    <bdi>{previous.prompt}</bdi> · {studyReference(previous.target, cards)} ·{' '}
                    {m.study_next({ date: date(previous.due) })}
                  </span>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || conflict}
                  onClick={() => void commit(undo.deck.cards, undo.target, undefined, { undo: undo.deck })}
                >
                  {m.study_undo()}
                </Button>
              </div>
            )}
            {!practice && !draft && mode === 'review' && (
              <div className="flex flex-wrap items-center gap-2">
                {(cards.length > 0 || !!deck.sets?.length) && (
                  <Button variant="outline" disabled={busy || conflict} onClick={choose}>
                    {m.study_set_choose()}
                  </Button>
                )}
                {cards.length > 0 && <PracticeStart cards={cards} busy={busy || conflict} move={move} />}
                <Button
                  variant="outline"
                  disabled={busy || conflict}
                  onClick={() => {
                    hideSource();
                    setMode('transfer');
                    focus.current = true;
                  }}
                >
                  {m.study_transfer_title()}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  return {
    studyAction,
    studyPanel: studyPanel && <StudySyncText.Provider value={sync}>{studyPanel}</StudySyncText.Provider>,
    studying: expanded,
    editing,
    pauseStudy,
    practice: deck && (practice || held.size) ? { round: practice, held, version: deck.version } : undefined,
  };
}
