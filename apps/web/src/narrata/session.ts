import {
  advance,
  compileChapter,
  firstOnPage,
  InvalidMove,
  passage,
  saveLimits,
  start,
  type Chapter,
  type ChoiceOption,
  type Passage,
  type SavePage,
  type Visit,
} from '@rezics/narrata';
import type { BookLanguagePreference } from '../books/reader/languages';
import { ReaderFailure, type ChapterData, type GamebookSource, type ReaderScope, type SaveRequest } from './contract';

type Preference = BookLanguagePreference | undefined;
export type ChapterRead = ChapterData & { program: Chapter };
export type Stop = { step: number; visit: Visit };
export type Reading = Stop & {
  chapter: ChapterRead;
  passage: Passage;
  selection: ChoiceOption[];
  timeline: Timeline;
  preference: Preference;
};
export type ReaderState = {
  reading?: Reading;
  busy?: 'loading' | 'saving';
  problem?: ReaderFailure['kind'];
  refresh?: boolean;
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
    private readonly source: Pick<GamebookSource, 'read'>,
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

  async *path(limit = saveLimits.visits + 1): AsyncGenerator<Stop> {
    let step = this.page.cursor;
    for (let index = 0; index < limit; index++) {
      const visit = await this.at(step);
      yield { step, visit };
      if (!step) break;
      step = visit.parent;
    }
  }

  async history(last: number): Promise<Stop[]> {
    const end = Math.min(this.page.count, last);
    const steps = Array.from({ length: Math.min(end + 1, saveLimits.page) }, (_, i) => end - i);
    return Promise.all(steps.map(async (step) => ({ step, visit: await this.at(step) })));
  }
}

/** Share chapter reads only within a single presentation, never across account, language or release changes. */
export function chapterReader(source: GamebookSource, preference: Preference, initial?: ChapterRead) {
  const cache = new Map<string, Promise<ChapterRead>>();
  if (initial) cache.set(initial.occurrenceId, Promise.resolve(initial));
  return (id: string) => {
    const found = cache.get(id);
    if (found) return found;
    const pending = source
      .chapter(id, preference)
      .then((data) => ({
        ...data,
        program: compileChapter(data.document),
      }))
      .catch((error) => {
        cache.delete(id);
        throw error;
      });
    if (cache.size >= 12) cache.delete(cache.keys().next().value!);
    cache.set(id, pending);
    return pending;
  };
}

async function readStop(
  timeline: Timeline,
  read: ReturnType<typeof chapterReader>,
  preference: Preference,
): Promise<Reading> {
  const step = timeline.page.cursor;
  const visit = await timeline.at(step);
  const chapter = await read(visit.position.occurrenceId);
  const view = passage(chapter.program, visit);
  let selection: ChoiceOption[] = [];
  if (step && visit.selected.length) {
    const parent = await timeline.at(visit.parent);
    // A withdrawn previous chapter must not disclose its reply or prevent a currently readable visit.
    const previous = await read(parent.position.occurrenceId).catch(() => undefined);
    const options = previous?.program.choices[parent.position.point]?.options;
    if (options) selection = options.filter((option) => visit.selected.includes(option.id));
  }
  return { timeline, step, visit, chapter, passage: view, selection, preference };
}

function problem(error: unknown): ReaderFailure['kind'] {
  if (error instanceof ReaderFailure) return error.kind;
  if (error instanceof InvalidMove && error.reason === 'limit') return 'limit';
  return 'unavailable';
}

export class GamebookSession {
  private state: ReaderState = { busy: 'loading' };
  private listeners = new Set<() => void>();
  private pending: SaveRequest | undefined;
  private disposed = false;
  constructor(
    readonly scope: ReaderScope,
    readonly source: GamebookSource,
    private readonly guest = false,
  ) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  dispose() {
    this.disposed = true;
    this.listeners.clear();
  }
  private show(state: ReaderState) {
    if (this.disposed) return;
    this.state = state;
    for (const listener of this.listeners) listener();
  }
  async open(preference: Preference = this.state.reading?.preference ?? this.scope.preference) {
    if (this.disposed || this.state.busy === 'saving') return;
    const { reading } = this.state;
    this.pending = undefined;
    this.show({ busy: 'loading', ...(reading && { reading }) });
    try {
      const page = this.guest ? empty : await this.source.read();
      const timeline = new Timeline(page, this.source, this.scope.gamebookEntryId);
      this.show({ reading: await readStop(timeline, chapterReader(this.source, preference), preference) });
    } catch (error) {
      this.show({ problem: problem(error), refresh: true });
    }
  }
  async choose(selection: readonly string[]) {
    const { reading, busy, refresh } = this.state;
    if (!reading || busy || refresh || this.pending || !reading.timeline.page.writable) return false;
    try {
      const visit = advance(reading.chapter.program, reading.visit, reading.step, selection);
      return await this.commit(reading, { kind: 'visit', visit });
    } catch (error) {
      this.show({ reading, problem: problem(error) });
      return false;
    }
  }
  async revisit(step: number) {
    const { reading, busy, refresh } = this.state;
    if (!reading || busy || refresh || this.pending) return false;
    if (step === reading.step) return true;
    if (!reading.timeline.page.writable) return false;
    return this.commit(reading, { kind: 'revisit', step });
  }
  async retry() {
    const { reading, busy } = this.state;
    if (!reading || busy || !this.pending) return false;
    return this.commit(reading, this.pending.input.change, this.pending);
  }

  private async commit(reading: Reading, change: SaveRequest['input']['change'], retry?: SaveRequest) {
    const { generation, revision } = reading.timeline.page;
    const command = retry ?? { key: crypto.randomUUID(), input: { generation, expectedRevision: revision, change } };
    this.show({ reading, busy: 'saving' });
    let acknowledged = false;
    try {
      const read = chapterReader(this.source, reading.preference);
      if (!retry) {
        const visit = change.kind === 'visit' ? change.visit : await reading.timeline.at(change.step);
        const target = await read(visit.position.occurrenceId);
        passage(target.program, visit);
      }
      if (this.disposed) return false;
      this.pending = command;
      const receipt = await this.source.save(command);
      acknowledged = true;
      this.pending = undefined;
      // A replay confirms delivery, not freshness. Re-read before exposing choices for the next move.
      const page = await this.source.read();
      if (
        page.revision !== receipt.revision ||
        page.generation !== receipt.generation ||
        page.cursor !== (change.kind === 'visit' ? reading.timeline.page.count + 1 : change.step)
      )
        throw new ReaderFailure('conflict');
      const timeline = new Timeline(page, this.source, this.scope.gamebookEntryId);
      this.show({ reading: await readStop(timeline, read, reading.preference) });
      return !this.disposed;
    } catch (error) {
      const kind = problem(error);
      if (kind !== 'uncertain') this.pending = undefined;
      this.show({ reading, problem: kind, refresh: acknowledged || kind === 'conflict' || kind === 'uncertain' });
      return false;
    }
  }
}
