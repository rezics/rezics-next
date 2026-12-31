import { ReadingPlanSchema, readingLanguageSchema } from '@rezics/operations/reading-choice';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import { readNextPage } from './read-next.ts';
import { retryAfterSeconds } from './problem.ts';
import { readBookCandidates, readBookShelf, readSelectedBooks, type BookShelfPage } from './reading-shelf.ts';
import { readReadingSignals, ReadingSignalsError } from './reading-signals.ts';
import { readCompletionBooks, type CompletedSubject } from './reading-sources/continuations.ts';
import {
  ChoiceSourceError,
  ChoiceSourceSchema,
  projectChoiceBook,
  readChoiceSource,
  type ChoiceSourcePage,
} from './reading-sources.ts';
import { readingCheckpoint, type ReadingCheckpoint } from './reading-cursor.ts';
import { assessReadingChoice, shortlist, type ChoiceEvidence, type Criterion } from './reading-match.ts';

export {
  ChoiceSourceError,
  ChoiceSourceSchema,
  readChoiceSource,
  type ChoiceBook,
  type ChoiceSource,
} from './reading-sources.ts';
export {
  readReadingTaste,
  readReadingTastePage,
  mergeReadingTaste,
  finishReadingTaste,
  walkReadingTaste,
  type ReadingTaste,
  type ReadingTasteAccumulator,
  type ReadingTastePage,
} from './reading-taste.ts';
export {
  assessReadingChoice,
  readingChoiceAlternates,
  shortlist,
  previewFacts,
  type ChoiceEvidence,
  type ChoiceAssessment,
  type Criterion,
} from './reading-match.ts';

const closed = { additionalProperties: false } as const;
const personalSource = t.Object(
  { kind: t.Union([t.Literal('shelf'), t.Literal('planned'), t.Literal('owned'), t.Literal('next')]) },
  closed,
);
export const ReadingSourceSchema = t.Union([ChoiceSourceSchema, personalSource]);
export type ReadingSource = Static<typeof ReadingSourceSchema>;
export const ReadingSelectionSchema = t.Object(
  {
    source: ReadingSourceSchema,
    plan: ReadingPlanSchema,
    language: readingLanguageSchema,
    cursor: t.Optional(t.String({ minLength: 1, maxLength: 32_768 })),
    includeLibrary: t.Optional(
      t.Boolean({ description: 'Explicitly use my copies and reading state for these exact subjects.' }),
    ),
  },
  closed,
);
export type ReadingSelection = Static<typeof ReadingSelectionSchema>;
export type ReadingChoicePage = {
  /** Retire earlier placements. Count plan assessments independently of source eligibility. */
  examinedSubjects: string[];
  matches: ChoiceEvidence[];
  uncertain: ChoiceEvidence[];
  rejected: number;
  exclusions: Partial<Record<Criterion, number>>;
  unavailable: number;
  next: string | null;
  retryAfterSeconds?: number;
};

export function usesPersonalLibrary({ source, includeLibrary }: ReadingSelection) {
  return (
    includeLibrary === true || ['shelf', 'planned', 'owned', 'next', 'stalled', 'continuations'].includes(source.kind)
  );
}

function privatePage(page: BookShelfPage, kind: 'shelf' | 'owned' | 'planned' | 'next'): ChoiceSourcePage {
  const books = page.books.map(projectChoiceBook);
  return {
    books: kind === 'owned' || kind === 'planned' ? books.filter((book) => book[kind]) : books,
    next: page.next,
    unavailable:
      page.unavailable +
      (kind === 'owned' || kind === 'planned' ? books.filter((book) => book[kind] === null).length : 0),
  };
}

async function loadBooks(
  client: KernelClient,
  { source, includeLibrary, language, cursor }: ReadingSelection,
  { accountId, signal, completion }: ReadingContext,
): Promise<ChoiceSourcePage> {
  // Cancel siblings and any later hydration once the source asks us to wait.
  // The combined signal carries the same reason through optional shelf reads.
  const pause = new AbortController();
  const request = {
    language,
    signal: signal ? AbortSignal.any([signal, pause.signal]) : pause.signal,
    onBusy(status: number, retryAfter: string | null): never {
      const error = new ChoiceSourceError(status, retryAfterSeconds(retryAfter));
      pause.abort(error);
      throw error;
    },
  };
  const window = { ...request, ...(cursor && { cursor }) };
  if (completion !== undefined) {
    if (source.kind !== 'continuations') throw new ChoiceSourceError(400);
    return readCompletionBooks(client, window, completion);
  }
  switch (source.kind) {
    case 'shelf':
      return privatePage(await readBookShelf(client, window), source.kind);
    case 'owned':
    case 'planned':
      return privatePage(await readBookCandidates(client, window), source.kind);
    case 'next': {
      if (!accountId) throw new ChoiceSourceError(401);
      const queue = await readNextPage(
        client,
        { accountId, signal: request.signal, onBusy: request.onBusy },
        { limit: 5, ...(cursor && { cursor }) },
      );
      const subjectIds = queue.members.flatMap((member) => (member.subjectId ? [member.subjectId] : []));
      const page = await readSelectedBooks(client, { ...request, subjectIds });
      return privatePage(
        { ...page, next: queue.next, unavailable: page.unavailable + queue.members.length - subjectIds.length },
        'next',
      );
    }
    default:
      return readChoiceSource(client, { ...window, source, ...(includeLibrary && { includeLibrary }) });
  }
}

type ReadingContext = {
  accountId?: string;
  signal?: AbortSignal;
  /** Only a trusted reader can supply the current completion page. Null means no visible row. */
  completion?: CompletedSubject | null;
};

/** One complete source window. Preserve the selection and use next even on a page with zero results. */
export async function readReadingChoices(
  client: KernelClient,
  selection: ReadingSelection,
  context: ReadingContext = {},
): Promise<ReadingChoicePage> {
  const { accountId, signal } = context;
  if (!Value.Check(ReadingSelectionSchema, selection)) throw new ChoiceSourceError(400);
  if (usesPersonalLibrary(selection) && !accountId) throw new ChoiceSourceError(401);
  signal?.throwIfAborted();
  const { books, examinedSubjects, ...continuation } = await loadBooks(client, selection, context);
  signal?.throwIfAborted();
  if (continuation.next && continuation.next === selection.cursor) throw new ChoiceSourceError(502);
  const result: ReadingChoicePage = {
    examinedSubjects: examinedSubjects ?? books.map((book) => book.subjectId),
    matches: [],
    uncertain: [],
    rejected: 0,
    exclusions: {},
    ...continuation,
  };
  const facts = new Map<string, ReturnType<typeof readReadingSignals>>();
  let busy: ChoiceSourceError | undefined;
  const assessments = await Promise.all(
    books.map(async (book) => {
      signal?.throwIfAborted();
      const pending = facts.get(book.subjectId) ?? readReadingSignals(client, book.subjectId, signal);
      facts.set(book.subjectId, pending);
      const signals = await pending.catch((error: unknown) => {
        signal?.throwIfAborted();
        if (!(error instanceof ReadingSignalsError)) throw error;
        const { status, retryAfterSeconds } = error;
        if (status === 0 || status === 401 || status === 403) throw error;
        // Preserve the strongest wait across this bounded batch. A busy window cannot advance the cursor.
        if (status === 429 || status === 503) {
          if (!busy || (retryAfterSeconds ?? 0) > (busy.retryAfterSeconds ?? 0))
            busy = new ChoiceSourceError(status, retryAfterSeconds);
        }
        return null;
      });
      signal?.throwIfAborted();
      return assessReadingChoice(book, signals, selection.plan);
    }),
  );
  signal?.throwIfAborted();
  if (busy) throw busy;
  for (const { rejected, evidence } of assessments) {
    if (rejected.length) {
      result.rejected++;
      for (const criterion of rejected) result.exclusions[criterion] = (result.exclusions[criterion] ?? 0) + 1;
    } else if (evidence.missing.length) result.uncertain.push(evidence);
    else result.matches.push(evidence);
  }
  return result;
}

export type ReadingChoiceScan = ReadingCheckpoint &
  Omit<ReadingChoicePage, 'next' | 'retryAfterSeconds' | 'examinedSubjects'> & {
    examined: number;
    cursor?: string;
    ended: boolean;
  };

export function startReadingChoices(): ReadingChoiceScan {
  return {
    checkpoint: null,
    interval: 1,
    sinceCheckpoint: 0,
    examined: 0,
    rejected: 0,
    exclusions: {},
    unavailable: 0,
    matches: [],
    uncertain: [],
    ended: false,
  };
}

/** Retain only the top five in each group and continuation evidence for this account and selection. */
export function mergeReadingChoices(before: ReadingChoiceScan, page: ReadingChoicePage): ReadingChoiceScan {
  const step = readingCheckpoint(before, before.cursor ?? null, page.next);
  if (before.ended || !step) throw new ChoiceSourceError(502);
  const examined = new Set(page.examinedSubjects);
  const exclusions = { ...before.exclusions };
  for (const [criterion, count] of Object.entries(page.exclusions)) {
    const key = criterion as Criterion;
    exclusions[key] = (exclusions[key] ?? 0) + count;
  }
  return {
    examined: before.examined + page.matches.length + page.uncertain.length + page.rejected,
    rejected: before.rejected + page.rejected,
    exclusions,
    unavailable: before.unavailable + page.unavailable,
    matches: shortlist(
      before.matches.filter((row) => !examined.has(row.book.subjectId)),
      page.matches,
    ),
    uncertain: shortlist(
      before.uncertain.filter((row) => !examined.has(row.book.subjectId)),
      page.uncertain,
    ),
    ended: page.next === null,
    ...(page.next && { cursor: page.next }),
    ...step,
  };
}
