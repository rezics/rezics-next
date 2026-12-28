import type { ReadingPlan } from '@rezics/operations/reading-choice';
import type { PreviewFacts } from '@rezics/operations/inference';
import type { ReadingSignals } from '@rezics/operations/reading-signals';
import type { ChoiceBook } from './reading-sources.ts';

export type Criterion =
  | 'language'
  | 'length'
  | 'mood'
  | 'pace'
  | 'difficulty'
  | 'focus'
  | 'warnings'
  | 'owned'
  | 'purchased'
  | 'unread'
  | 'unresolved';
type Verdict = 'match' | 'different' | 'unknown';
export type ChoiceEvidence = {
  book: ChoiceBook;
  signals: ReadingSignals | null;
  missing: Criterion[];
  preferred: ('owned' | 'purchased' | 'unread')[];
  warningSource: 'creator' | 'readers' | null;
};
export type ChoiceAssessment = { rejected: Criterion[]; evidence: ChoiceEvidence };

function languageMatch(request: string, languages: string[] | null): Verdict {
  const target = request.toLowerCase();
  const codes = languages?.map((code) => code.toLowerCase()) ?? [];
  if (codes.some((code) => code === target || code.startsWith(target + '-'))) return 'match';
  if (!codes.length || codes.some((code) => target.startsWith(code + '-'))) return 'unknown';
  return 'different';
}

type Vote<T extends string> = { value: T; count: number };
function strongest<T extends string>(distribution: Vote<T>[]): T | null {
  const sorted = distribution.filter((entry) => entry.count > 0).sort((a, b) => b.count - a.count);
  const top = sorted[0];
  return top && top.count !== sorted[1]?.count ? top.value : null;
}

function supports<T extends string>(values: T[], distribution: Vote<T>[]): Verdict {
  const observed = new Set(distribution.filter((vote) => vote.count > 0).map((vote) => vote.value));
  if (!observed.size) return 'unknown';
  return values.every((value) => observed.has(value)) ? 'match' : 'different';
}

function fact(matches: boolean | null): Verdict {
  return matches === null ? 'unknown' : matches ? 'match' : 'different';
}

export function assessReadingChoice(
  book: ChoiceBook,
  summary: ReadingSignals | null,
  plan: ReadingPlan,
): ChoiceAssessment {
  const signals = summary?.subjectId === book.subjectId ? summary : null;
  const rejected: Criterion[] = [];
  const missing: Criterion[] = [];
  const preferred: ChoiceEvidence['preferred'] = [];
  let warningSource: ChoiceEvidence['warningSource'] = null;
  function test(criterion: Criterion, result: Verdict) {
    if (result === 'different') rejected.push(criterion);
    if (result === 'unknown') missing.push(criterion);
  }
  if (plan.language) test('language', languageMatch(plan.language, book.languages));
  if (plan.maxCharacters !== null)
    test('length', fact(book.characterCount === null ? null : book.characterCount <= plan.maxCharacters));
  if (plan.moods.length) test('mood', supports(plan.moods, signals?.moods ?? []));
  if (plan.focus.length) test('focus', supports(plan.focus, signals?.focus ?? []));
  if (plan.pace) {
    const pace = strongest(signals?.pace ?? []);
    test('pace', fact(pace && pace === plan.pace));
  }
  if (plan.difficulty) {
    const difficulty = strongest(signals?.difficulty ?? []);
    test('difficulty', fact(difficulty && difficulty === plan.difficulty));
  }
  if (plan.avoid.length) {
    // Any reported conflict wins. Silence or a list of unrelated warnings establishes no negative fact.
    const reports = signals?.warnings.filter(({ count }) => count > 0) ?? [];
    if (
      reports.some(({ warning }) => plan.avoid.includes(warning)) ||
      signals?.creator?.warnings.some(({ warning }) => plan.avoid.includes(warning))
    )
      rejected.push('warnings');
    else if (signals?.creator?.warnings.length === 0) warningSource = 'creator';
    else if (signals && signals.noWarnings > 0 && !reports.length && !signals.creator) warningSource = 'readers';
    else missing.push('warnings');
  }
  const untouched = book.read || book.started ? false : book.started === false && book.read === false ? true : null;
  for (const [criterion, matches] of [
    ['owned', book.owned],
    ['purchased', book.purchased],
    ['unread', untouched],
  ] as const) {
    if (plan[criterion] === 'require') test(criterion, fact(matches));
    else if (plan[criterion] === 'prefer' && matches) preferred.push(criterion);
  }
  if (plan.unresolved.length) missing.push('unresolved');
  return { rejected, evidence: { book, signals, missing, preferred, warningSource } };
}

/** Map each alternative to the first result for its verified work. Titles carry no identity. */
export function readingChoiceAlternates(rows: readonly ChoiceEvidence[]) {
  const first = new Map<string, ChoiceBook>();
  const alternates = new Map<string, ChoiceBook>();
  for (const { book } of rows) {
    if (!book.workId) continue;
    const lead = first.get(book.workId);
    if (lead) alternates.set(book.subjectId, lead);
    else first.set(book.workId, book);
  }
  return alternates;
}

/** Within each evidence tier, show the best match for each work before filling spare slots. */
export function shortlist(previous: readonly ChoiceEvidence[], page: readonly ChoiceEvidence[], size: 3 | 4 | 5 = 5) {
  const candidates = new Map(previous.map((row) => [row.book.subjectId, row]));
  for (const row of page) candidates.set(row.book.subjectId, row);
  const ranked = [...candidates.values()].sort(
    (a, b) => a.missing.length - b.missing.length || b.preferred.length - a.preferred.length,
  );
  const alternates = readingChoiceAlternates(ranked);
  if (alternates.size) {
    ranked.sort(
      (a, b) =>
        a.missing.length - b.missing.length ||
        Number(alternates.has(a.book.subjectId)) - Number(alternates.has(b.book.subjectId)),
    );
  }
  return ranked.slice(0, size);
}

/** Only these facts can enter an optional preview. The host shows the request before disclosure. */
export function previewFacts({ book, signals }: ChoiceEvidence): PreviewFacts | null {
  if (!book.title?.trim()) return null;
  return {
    title: Array.from(book.title).slice(0, 256).join(''),
    languages: book.languages?.slice(0, 8) ?? [],
    characterCount: book.characterCount,
    moods: signals?.moods.filter(({ count }) => count > 0).map(({ value }) => value) ?? [],
    pace: strongest(signals?.pace ?? []),
    difficulty: strongest(signals?.difficulty ?? []),
    focus: signals?.focus.filter(({ count }) => count > 0).map(({ value }) => value) ?? [],
  };
}
