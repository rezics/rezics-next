import * as v from 'valibot';
import { subjectId } from '../address';

export const limits = {
  titles: 6,
  editions: 4,
  routes: 12,
  scope: 120,
  note: 600,
  choices: 2400,
  steps: 60,
  file: 512_000,
  shelf: 2_500_000,
};
export const questions = ['together', 'mutual', 'single', 'rivalry', 'others', 'open'] as const;
export const priorities = ['require', 'exclude', 'prefer', 'ignore'] as const;
export const answers = ['unknown', 'yes', 'no', 'disputed'] as const;
export type Disclosure = 'hidden' | 'verdict' | 'rank';
type Verdict = 'match' | 'miss' | 'unknown' | 'disputed';

const id = v.pipe(v.string(), v.regex(subjectId));
const required = (limit: number) => v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(limit));
const name = required(limits.scope);
const answer = v.picklist(answers);
const priority = v.picklist(priorities);
const rule = v.strictObject({
  scope: v.picklist(['any', 'all']),
  countOpen: v.boolean(),
  needs: v.strictObject({
    together: priority,
    mutual: priority,
    single: priority,
    rivalry: priority,
    others: priority,
    open: priority,
  }),
});
const path = v.strictObject({
  branch: name,
  ending: name,
  source: required(limits.note),
  prerequisites: v.pipe(v.string(), v.maxLength(limits.note)),
  choices: v.pipe(
    v.string(),
    v.maxLength(limits.choices),
    v.check((choices) => steps({ choices }).length <= limits.steps),
  ),
  facts: v.strictObject({
    together: answer,
    mutual: answer,
    single: answer,
    rivalry: answer,
    others: answer,
    open: answer,
  }),
});
const guide = v.strictObject({
  release: name,
  finished: answer,
  exhaustive: v.boolean(),
  paths: v.pipe(
    v.array(path),
    v.minLength(1),
    v.maxLength(limits.routes),
    v.check((rows) => new Set(rows.map((row) => JSON.stringify([row.branch, row.ending]))).size === rows.length),
  ),
});
const portable = v.strictObject({ version: v.literal(1), id, guide });
export type Rule = v.InferOutput<typeof rule>;
export type Path = v.InferOutput<typeof path>;
export type Guide = v.InferOutput<typeof guide>;
export type Portable = v.InferOutput<typeof portable>;

export function steps(row: { choices: string }) {
  return row.choices
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
}

// A position belongs to one exact path in one private guide. The exchange format has no place for it.
const index = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const edition = v.pipe(
  v.strictObject({ guide, path: index, done: v.pipe(v.array(index), v.maxLength(limits.routes)) }),
  v.check(
    ({ guide, path, done }) =>
      path < guide.paths.length &&
      done.length === guide.paths.length &&
      guide.paths.every((row, i) => done[i]! <= steps(row).length),
  ),
);
const candidate = v.pipe(
  v.strictObject({
    id,
    active: index,
    editions: v.pipe(v.array(edition), v.maxLength(limits.editions)),
    position: v.optional(index),
  }),
  v.check(
    ({ active, editions }) =>
      (active === 0 || active < editions.length) &&
      new Set(editions.map((item) => item.guide.release)).size === editions.length,
  ),
);
const shelf = v.strictObject({
  rule,
  titles: v.pipe(
    v.array(candidate),
    v.maxLength(limits.titles),
    v.check((rows) => new Set(rows.map((row) => row.id)).size === rows.length),
  ),
});
export type Candidate = v.InferOutput<typeof candidate>;
export type Edition = v.InferOutput<typeof edition>;
export type Shelf = v.InferOutput<typeof shelf>;

export function newShelf(): Shelf {
  return {
    rule: {
      scope: 'any',
      countOpen: false,
      needs: {
        together: 'require',
        single: 'exclude',
        mutual: 'prefer',
        rivalry: 'ignore',
        others: 'ignore',
        open: 'ignore',
      },
    },
    titles: [],
  };
}

export function emptyPath(): Path {
  return {
    branch: '',
    ending: '',
    source: '',
    prerequisites: '',
    choices: '',
    facts: {
      together: 'unknown',
      single: 'unknown',
      mutual: 'unknown',
      rivalry: 'unknown',
      others: 'unknown',
      open: 'unknown',
    },
  };
}

export function newEdition(guide: Guide): Edition {
  return { guide, path: 0, done: guide.paths.map(() => 0) };
}

export function readShelf(raw: string) {
  if (raw.length > limits.shelf) throw new Error('Oversized shortlist');
  const value = v.parse(shelf, JSON.parse(raw));
  // An insertion position survives deleting a different title. Concurrent additions tie by Subject ID.
  let last = -1;
  for (const row of value.titles) {
    row.position ??= last + 1;
    if (!Number.isSafeInteger(row.position)) throw new Error('Invalid title position');
    last = row.position;
  }
  return value;
}

export function readGuide(raw: string): Portable {
  if (raw.length > limits.file) throw new Error('Oversized guide');
  return v.parse(portable, JSON.parse(raw));
}

export function shareGuide(id: string, guide: Guide) {
  return JSON.stringify(v.parse(portable, { version: 1, id, guide }), null, 2);
}

export function routeResult(row: Path, rule: Rule) {
  const { together, open } = row.facts;
  const conditions = questions.map((key) => {
    const need = rule.needs[key];
    let fact = row.facts[key];
    if (key === 'together' && rule.countOpen) {
      fact =
        together === 'yes' || open === 'yes'
          ? 'yes'
          : together === 'disputed' || open === 'disputed'
            ? 'disputed'
            : together === 'no' && open === 'no'
              ? 'no'
              : 'unknown';
    }
    const result: Verdict =
      fact === 'unknown' || fact === 'disputed' ? fact : (fact === 'yes') === (need !== 'exclude') ? 'match' : 'miss';
    return { key, need, fact, result };
  });
  const hard = conditions.filter(({ need }) => need === 'require' || need === 'exclude');
  const verdict: Verdict = hard.some((line) => line.result === 'miss')
    ? 'miss'
    : hard.some((line) => line.result === 'disputed')
      ? 'disputed'
      : hard.some((line) => line.result === 'unknown')
        ? 'unknown'
        : 'match';
  const preferred = conditions.filter((line) => line.need === 'prefer' && line.result === 'match').length;
  return { verdict, preferred, conditions };
}

type Result = { verdict: Verdict | 'hidden'; preferred?: number };

/** A proof for one ending must come from one feasible path. Never take the union of path facts or scores. */
export function compareEndings(guide: Guide | undefined, rule: Rule, disclosure: Disclosure = 'hidden'): Result {
  if (disclosure !== 'verdict' && disclosure !== 'rank') return { verdict: 'hidden' };
  if (!guide || !guide.paths.length || guide.finished === 'unknown') return { verdict: 'unknown' };
  if (guide.finished === 'disputed') return { verdict: 'disputed' };
  if (guide.finished === 'no') return { verdict: 'miss' };
  const rows = guide.paths.map((row) => routeResult(row, rule));
  const any = rule.scope === 'any';
  const matches = rows.filter((row) => row.verdict === 'match');
  if (any ? matches.length > 0 : guide.exhaustive && matches.length === rows.length) {
    if (disclosure === 'verdict') return { verdict: 'match' };
    const scores = matches.map((row) => row.preferred);
    return { verdict: 'match', preferred: any ? Math.max(...scores) : Math.min(...scores) };
  }
  if (
    any ? guide.exhaustive && rows.every((row) => row.verdict === 'miss') : rows.some((row) => row.verdict === 'miss')
  )
    return { verdict: 'miss' };
  return { verdict: rows.some((row) => row.verdict === 'disputed') ? 'disputed' : 'unknown' };
}
