import {
  advance,
  choiceMemoryKey,
  compileChapter,
  decision,
  firstOnPage,
  hasTrialProgress,
  isChoiceHint,
  InvalidMove,
  passage,
  saveLimits,
  reviseStory,
  SaveRejected,
  type SaveChange,
  start,
  type Chapter,
  type ChoiceOption,
  type Passage,
  type SavePage,
  type Visit,
} from '@rezics/narrata';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { BookLanguagePreference } from '../books/reader/languages';
import { ReaderFailure, type ChapterData, type GamebookSource, type ReaderScope, type SaveRequest } from './contract';

type Preference = BookLanguagePreference | undefined;
export type ChapterRead =
  | (ChapterData & { program: Chapter })
  | (Omit<ChapterData, 'document'> & { document: null; program: Pick<Chapter, 'choices'> });
export type Stop = { step: number; visit: Visit };
export type Reading = Stop & {
  chapter: ChapterRead;
  passage: Passage;
  /** Null withholds a previous choice. An empty array needs no caption. */
  selection: ChoiceOption[] | null;
  /** Only the last confirmed fork travels through forced steps in this reading session. */
  forkAnswer?: { step: number; selected: readonly string[] } | undefined;
  replyUnavailable?: true;
  timeline: Timeline;
  preference: Preference;
};
type UnavailableStep = Pick<Reading, 'timeline' | 'preference'> & { parent: number };
export type ReaderState = {
  reading?: Reading;
  unavailableStep?: UnavailableStep;
  busy?: 'loading' | 'saving';
  problem?: ReaderFailure['kind'];
  refresh?: boolean;
  progress?: 'checking' | 'unchanged' | 'changed' | 'unavailable' | 'readOnly';
  retrySelection?: readonly string[];
  conflict?: { server: SavePage; local: number };
};
const empty: SavePage = {
  count: 0,
  cursor: 0,
  visits: [],
  writable: false,
  first: 0,
  lastRelease: null,
  generation: 0,
  revision: 0,
};

/** Only a single revision can contribute to this history. Parent links, unlike a range of
 * insertion numbers, distinguish a revisit from continuing along a discarded branch. */
export class Timeline {
  private pages = new Map<number, Promise<SavePage>>();
  constructor(
    readonly page: SavePage,
    private readonly source: Pick<GamebookSource, 'read' | 'hints'>,
    private readonly entryId: string,
  ) {
    this.pages.set(page.first, Promise.resolve(page));
  }

  async at(step: number): Promise<Visit> {
    if (!Number.isInteger(step) || step < 0 || step > this.page.count) throw new ReaderFailure('unavailable');
    if (step === 0) return start(this.entryId);
    const first = firstOnPage(step);
    let pending = this.pages.get(first);
    if (!pending) {
      pending = this.source
        .read(step)
        .then((next) => {
          if (
            next.generation !== this.page.generation ||
            next.epoch !== this.page.epoch ||
            next.revision !== this.page.revision ||
            next.cursor !== this.page.cursor ||
            next.count !== this.page.count
          )
            throw new ReaderFailure('conflict');
          return next;
        })
        .catch((error) => {
          this.pages.delete(first);
          throw error;
        });
      if (this.pages.size >= 8) this.pages.delete(this.pages.keys().next().value!);
      this.pages.set(first, pending);
    }
    const visit = (await pending).visits[step - first];
    if (!visit || visit.parent >= step) throw new ReaderFailure('unavailable');
    return visit;
  }

  async *path(limit = saveLimits.visits + 1, fromStep = this.page.cursor): AsyncGenerator<Stop> {
    let step = fromStep;
    for (let index = 0; index < limit; index++) {
      const visit = await this.at(step);
      yield { step, visit };
      if (!step) break;
      step = visit.parent;
    }
  }

  async confirmed(keys: ReadonlySet<string>, signal: AbortSignal) {
    const selected = new Set<string>();
    const { cursor, first, revision, generation } = this.page;
    if (!cursor || !keys.size || signal.aborted) return selected;
    const missing = new Set(keys);
    let step = cursor;
    while (step && !signal.aborted && missing.size) {
      if (this.source.hints && step < first) {
        const query = [...missing].filter(isChoiceHint);
        for (let i = 0; i < query.length && !signal.aborted; i += 24) {
          const ask = query.slice(i, i + 24);
          const chosen = await this.source.hints(ask, generation, revision, signal);
          for (const key of chosen) if (ask.includes(key)) selected.add(key);
        }
        break;
      }
      const visit = await this.at(step);
      for (const id of visit.selected) {
        if (missing.delete(id)) selected.add(id);
        if (visit.chosenAt) {
          const exact = choiceMemoryKey(visit.chosenAt, id);
          if (missing.delete(exact)) selected.add(exact);
        }
      }
      step = visit.parent;
    }
    return signal.aborted ? new Set<string>() : selected;
  }

  async history(last: number): Promise<Stop[]> {
    const end = Math.min(this.page.count, last);
    const steps = Array.from({ length: Math.min(end + 1, saveLimits.page) }, (_, i) => end - i);
    return Promise.all(steps.map(async (step) => ({ step, visit: await this.at(step) })));
  }
}

/** Share chapter reads only within a single presentation, never across account, language or release changes. */
export function chapterReader(
  source: Pick<GamebookSource, 'chapter' | 'program'>,
  preference: Preference,
  initial?: ChapterRead,
) {
  const cache = new Map<string, Promise<ChapterRead>>();
  if (initial) cache.set((initial.document ? 'text/' : '') + initial.occurrenceId, Promise.resolve(initial));
  return (id: string, withText = false) => {
    const key = withText ? 'text/' + id : id;
    const found = cache.get('text/' + id) ?? cache.get(key);
    if (found) return found;
    const load = async (): Promise<ChapterRead> => {
      if (withText) {
        const data = await source.chapter(id, preference);
        return { ...data, program: compileChapter(data.document) };
      }
      const { choices, ...data } = await source.program(id, preference);
      return { ...data, document: null, program: { choices } };
    };
    const pending = load().catch((error) => {
      if (cache.get(key) === pending) cache.delete(key);
      throw error;
    });
    if (cache.size >= 12) cache.delete(cache.keys().next().value!);
    cache.set(key, pending);
    return pending;
  };
}

/** Replies and labels always come from an admitted parent in the current reading language. */
export async function selectedOptions(
  read: ReturnType<typeof chapterReader>,
  parent: Visit | undefined,
  visit: Visit,
): Promise<ChoiceOption[] | null> {
  if (!visit.selected.length) return [];
  const occurrence = parent?.position.occurrenceId ?? visit.chosenAt;
  if (!occurrence) return [];
  const previous = await read(occurrence).catch((error) => {
    if (problem(error) === 'denied') return null;
    throw error;
  });
  if (previous === null) return null;
  // Option IDs are unique within a compiled chapter. A bookmark does not need to page
  // through unrelated history to find its label, even when the parent was a long way back.
  const choices = previous.program.choices;
  const options = (
    parent
      ? choices[parent.position.point]
      : choices.find((choice) => choice.options.some((option) => option.id === visit.selected[0]))
  )?.options;
  return options?.filter((option) => visit.selected.includes(option.id)) ?? [];
}

async function readStop(
  timeline: Timeline,
  read: ReturnType<typeof chapterReader>,
  preference: Preference,
  play: boolean,
): Promise<Reading> {
  const step = timeline.page.cursor;
  const visit = await timeline.at(step);
  const chapter = await read(visit.position.occurrenceId, play);
  const view =
    chapter.document !== null ? passage(chapter.program, visit) : { ...decision(chapter.program, visit), blocks: [] };
  const reading: Reading = { timeline, step, visit, chapter, passage: view, selection: [], preference };
  if (!play || !step || !visit.selected.length) return reading;
  const parent = visit.chosenAt ? undefined : await timeline.at(visit.parent);
  try {
    reading.selection = await selectedOptions(read, parent, visit);
  } catch (error) {
    if (problem(error) !== 'unavailable') throw error;
    // The destination is already admitted and the choice has been saved.
    // Keep that visit on screen while the previous chapter is temporarily unavailable.
    return { ...reading, selection: null, replyUnavailable: true };
  }
  return reading;
}

function confirmedFork(origin: Reading, next: Reading, kind: SaveChange['change']['kind']) {
  const prior = origin.forkAnswer;
  if (kind === 'revisit') return prior?.step === next.step ? prior : undefined;
  const { parent, lastFork, chosenAt, selected } = next.visit;
  if (kind !== 'visit' || parent !== origin.step) return;
  if (lastFork !== parent) return prior?.step === lastFork ? prior : undefined;
  if (chosenAt === origin.chapter.occurrenceId) return { step: parent, selected };
}

function problem(error: unknown): ReaderFailure['kind'] {
  if (error instanceof ReaderFailure) return error.kind;
  if (error instanceof InvalidMove && error.reason === 'limit') return 'limit';
  if (error instanceof SaveRejected) return error.reason === 'invalid' ? 'unavailable' : error.reason;
  return 'unavailable';
}

export class GamebookSession {
  private state: ReaderState = { busy: 'loading' };
  private listeners = new Set<() => void>();
  // Restoring this device's step uses the latest account head while the older visit stays on screen.
  private pending: { origin: Reading | UnavailableStep; request: SaveRequest } | undefined;
  private observation: AbortController | undefined;
  private disposed = false;
  private opening = 0;
  constructor(
    readonly scope: ReaderScope,
    readonly source: GamebookSource,
    private readonly mode: 'play' | 'contents' | 'guest' = 'play',
  ) {}
  get anchorKey() {
    return this.source.anchorKey;
  }
  get pendingKind() {
    return this.pending?.request.input.change.kind;
  }
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  dispose() {
    this.disposed = true;
    this.observation?.abort();
    this.opening++;
    this.listeners.clear();
  }
  private show(state: ReaderState) {
    if (this.disposed) return;
    this.observation?.abort();
    this.observation = undefined;
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  private async interrupted(prior: ReaderState, error: unknown) {
    const state: ReaderState = { ...prior, problem: 'uncertain', refresh: true };
    const pending = this.pending;
    if (this.disposed || this.source.trial || !pending || !this.source.status) {
      this.show(state);
      return;
    }
    const { generation, expectedRevision } = pending.request.input;
    const controller = new AbortController();
    const { signal } = controller;
    this.show({ ...state, progress: 'checking' });
    this.observation = controller;
    try {
      const delay = error instanceof ReaderFailure && error.retryAfter ? Math.max(0, error.retryAfter - Date.now()) : 0;
      await nextVisibleRead(signal, delay);
      signal.throwIfAborted();
      const save = await this.source.status(signal);
      if (signal.aborted) return;
      // The head can change for unrelated reasons. Only the original operation can verify a save.
      const progress = !save.writable
        ? 'readOnly'
        : save.generation === generation && save.revision === expectedRevision
          ? 'unchanged'
          : save.generation > generation || (save.generation === generation && save.revision > expectedRevision)
            ? 'changed'
            : 'unavailable';
      this.show({ ...state, progress });
    } catch (cause) {
      if (signal.aborted) return;
      if (problem(cause) === 'denied') {
        this.pending = undefined;
        this.show({ problem: 'denied', refresh: true });
      } else this.show({ ...state, progress: 'unavailable' });
    }
  }
  async open(
    preference: Preference = this.state.reading?.preference ??
      this.state.unavailableStep?.preference ??
      this.scope.preference,
  ) {
    if (this.disposed || this.state.busy === 'saving') return;
    const { reading } = this.state;
    const opening = ++this.opening;
    this.pending = undefined;
    this.show({ busy: 'loading', ...(reading && { reading }) });
    let unavailableStep: UnavailableStep | undefined;
    try {
      const page = this.mode === 'guest' ? empty : await this.source.read();
      if (this.opening !== opening) return;
      if (!preference && page.language) preference = { language: page.language, preferredLanguages: [] };
      const timeline = new Timeline(page, this.source, this.scope.gamebookEntryId);
      const current = page.cursor > 0 && page.visits[page.cursor - page.first];
      if (current && page.writable) unavailableStep = { timeline, preference, parent: current.parent };
      const next = await readStop(timeline, chapterReader(this.source, preference), preference, this.mode === 'play');
      if (this.opening === opening) this.show({ reading: next });
    } catch (error) {
      if (this.opening !== opening) return;
      const kind = problem(error);
      // A referenced Post may have been withdrawn. Only an admitted save can offer a deliberate rewind.
      if (unavailableStep && kind === 'denied') {
        this.show({ unavailableStep, problem: 'unavailable' });
        return;
      }
      this.show({ ...(reading && kind !== 'denied' && { reading }), problem: kind, refresh: true });
    }
  }
  async choose(selection: readonly string[]) {
    const { reading, busy, refresh } = this.state;
    if (
      this.disposed ||
      this.mode !== 'play' ||
      !reading ||
      busy ||
      refresh ||
      this.pending ||
      !reading.timeline.page.writable
    )
      return false;
    try {
      const visit = advance(reading.chapter.program, reading.visit, reading.step, selection);
      return await this.commit(reading, { kind: 'visit', visit });
    } catch (error) {
      this.show({ reading, problem: problem(error) });
      return false;
    }
  }
  async revisit(step: number) {
    const { reading, unavailableStep, busy, refresh } = this.state;
    const origin = reading ?? unavailableStep;
    if (this.disposed || !origin || busy || refresh || this.pending) return false;
    if (step === reading?.step) return true;
    if (unavailableStep && step !== 0 && step !== unavailableStep.parent) return false;
    if (!origin.timeline.page.writable) return false;
    return this.commit(origin, { kind: 'revisit', step });
  }
  async rename(step: number, name: string | null) {
    const { reading, busy, refresh } = this.state;
    if (this.disposed || !reading?.timeline.page.writable || busy || refresh || this.pending) return false;
    if (name !== null && (name.trim().length > saveLimits.name || /[\u0000-\u001f\u007f]/.test(name))) return false;
    return this.commit(reading, { kind: 'marker', step, name: name?.trim() ?? null });
  }
  discardTrial(id: string) {
    const { offer } = this.source;
    if (this.disposed || this.state.busy || this.pending || offer?.id !== id || offer.pending) return false;
    if (!offer.dismiss()) return false;
    // Both Contents and play observe this snapshot, including a new offer for the same edition.
    this.show({ ...this.state });
    return true;
  }
  async importTrial(id: string) {
    const { offer } = this.source;
    const { reading, busy, refresh } = this.state;
    if (
      this.disposed ||
      !reading?.timeline.page.writable ||
      busy ||
      refresh ||
      this.pending ||
      offer?.id !== id ||
      !hasTrialProgress(offer.route)
    )
      return false;
    return this.commit(reading, { kind: 'import', trial: offer.route }, offer.pending);
  }
  async restoreLocal() {
    const { reading, busy, conflict } = this.state;
    if (!reading || busy || !conflict || this.disposed) return false;
    const { local, server } = conflict;
    if (!server.writable || server.generation !== reading.timeline.page.generation || local > server.count)
      return false;
    const timeline = new Timeline(server, this.source, this.scope.gamebookEntryId);
    return this.commit({ timeline, preference: reading.preference, parent: local }, { kind: 'revisit', step: local });
  }
  async retry() {
    if (this.disposed || this.state.busy || !this.pending) return false;
    const { origin, request } = this.pending;
    return this.commit(origin, request.input.change, request);
  }

  private async commit(origin: Reading | UnavailableStep, change: SaveRequest['input']['change'], retry?: SaveRequest) {
    const { generation, revision } = origin.timeline.page;
    const prior =
      'chapter' in origin
        ? { reading: origin }
        : this.state.reading
          ? { reading: this.state.reading }
          : { unavailableStep: origin };
    this.show({ ...prior, busy: 'saving' });
    let acknowledged = false;
    let verifyingTarget: string | undefined;
    try {
      const preference =
        change.kind === 'import' && change.trial.language
          ? { language: change.trial.language, preferredLanguages: [] }
          : origin.preference;
      const read = chapterReader(this.source, preference);
      const input: SaveChange = retry?.input ?? { generation, expectedRevision: revision, change };
      if (
        !retry &&
        change.kind === 'marker' &&
        'chapter' in origin &&
        !origin.timeline.page.language &&
        origin.chapter.language
      )
        input.language = origin.chapter.language;
      // A lost request may never have reached the server. Recheck live disclosure on
      // every attempt that could still advance this head. An older import receipt
      // can only confirm an existing write or report a conflict.
      const mayAdvance = input.expectedRevision === revision && input.generation === generation;
      if (mayAdvance && change.kind !== 'marker') {
        if (change.kind === 'trash') throw new ReaderFailure('unavailable');
        const visit =
          change.kind === 'visit'
            ? change.visit
            : change.kind === 'import'
              ? change.trial.cursor === 0
                ? start(this.scope.gamebookEntryId)
                : change.trial.visits[change.trial.cursor - 1]!
              : await origin.timeline.at(change.step);
        verifyingTarget = visit.position.occurrenceId;
        const target = await read(verifyingTarget, this.mode === 'play');
        const view = decision(target.program, visit);
        if (!retry) {
          if (change.kind === 'visit' && view.status === 'finished') change.ending = true;
          if (target.language) input.language = target.language;
        }
        verifyingTarget = undefined;
      }
      const expected = mayAdvance ? reviseStory(origin.timeline.page, input).head : undefined;
      if (this.disposed) return false;
      const command = retry ?? { key: crypto.randomUUID(), input };
      this.pending = { origin, request: command };
      const page = await this.source.save(command);
      acknowledged = true;
      this.pending = undefined;
      if (this.disposed) return false;
      // A tab can reopen after the server committed its transfer but before the response arrived.
      // An exact receipt for the head we just read needs no second import or conflict prompt.
      if (
        retry &&
        change.kind === 'import' &&
        generation === input.generation &&
        revision === input.expectedRevision + 1 &&
        page.generation === generation &&
        page.revision === revision &&
        page.count === origin.timeline.page.count &&
        page.cursor === origin.timeline.page.cursor
      ) {
        const timeline = new Timeline(page, this.source, this.scope.gamebookEntryId);
        this.show({ reading: await readStop(timeline, read, preference, this.mode === 'play') });
        return !this.disposed;
      }
      if (
        !expected ||
        page.revision !== revision + 1 ||
        page.generation !== generation ||
        page.count !== expected.count ||
        page.cursor !== expected.cursor
      )
        throw new ReaderFailure('conflict');
      const timeline = new Timeline(page, this.source, this.scope.gamebookEntryId);
      if (change.kind === 'marker' && 'chapter' in origin) this.show({ reading: { ...origin, timeline } });
      else {
        const next = await readStop(timeline, read, preference, this.mode === 'play');
        if ('chapter' in origin) next.forkAnswer = confirmedFork(origin, next, change.kind);
        this.show({ reading: next });
      }
      return !this.disposed;
    } catch (error) {
      const kind = problem(error);
      if (retry && verifyingTarget && kind === 'unavailable') {
        this.pending = { origin, request: retry };
        void this.interrupted(prior, error);
        return false;
      }
      // No write was attempted. Replay the option IDs only while this visit is still current.
      if (
        !retry &&
        verifyingTarget &&
        error instanceof ReaderFailure &&
        kind === 'unavailable' &&
        change.kind === 'visit'
      ) {
        this.show({ ...prior, problem: kind, retrySelection: change.visit.selected });
        return false;
      }
      if (
        kind === 'denied' &&
        (acknowledged || this.pending || (verifyingTarget && verifyingTarget === prior.reading?.chapter.occurrenceId))
      ) {
        this.pending = undefined;
        this.show({ problem: kind, refresh: true });
        return false;
      }
      if (kind === 'uncertain') {
        void this.interrupted(prior, error);
        return false;
      }
      this.pending = undefined;
      if (kind === 'conflict' && !this.disposed) {
        let retired = false;
        try {
          const server = await this.source.read();
          retired = server.generation !== generation;
          const shown = prior.reading;
          const previous = origin.timeline.page;
          const sameHistory =
            server.generation === generation && server.count >= previous.count && server.revision > revision;
          // A different visit is a choice. Keep a marker form mounted if a changed
          // bookmark index could have moved its row off the current page.
          const stableMarkers =
            change.kind !== 'marker' ||
            (server.writable &&
              server.count === previous.count &&
              (server.markers?.length ?? 0) === (previous.markers?.length ?? 0) &&
              (server.markers ?? []).every((marker, index) => previous.markers?.[index]?.step === marker.step));
          const emptyOpening =
            change.kind !== 'marker' && server.generation > generation && server.count === 0 && server.revision === 0;
          if (shown && shown.step === server.cursor && ((sameHistory && stableMarkers) || emptyOpening)) {
            if (this.disposed) return false;
            const timeline = new Timeline(server, this.source, this.scope.gamebookEntryId);
            const next = await readStop(
              timeline,
              chapterReader(this.source, shown.preference),
              shown.preference,
              this.mode === 'play',
            );
            if (sameHistory) next.forkAnswer = shown.forkAnswer;
            this.show({ reading: next, problem: 'conflict' });
          } else if (server.generation !== generation || server.count < origin.timeline.page.count) {
            this.show({ problem: kind, refresh: true });
          } else {
            this.show({
              ...prior,
              problem: kind,
              refresh: true,
              conflict: { server, local: prior.reading?.step ?? origin.timeline.page.cursor },
            });
          }
          return false;
        } catch (cause) {
          if (retired || problem(cause) === 'denied') {
            this.show({ problem: problem(cause), refresh: true });
            return false;
          }
        }
      }
      this.show({ ...prior, problem: kind, refresh: acknowledged || kind === 'conflict' });
      return false;
    }
  }
}
