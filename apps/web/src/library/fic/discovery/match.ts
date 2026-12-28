import type { FicDraft, FicItem } from '@rezics/operations/fic';
import { ficReadiness, ficStatus, type FicStatus } from '../model';
import type { FicOrigin } from './entry';

export const fields = [
  'fandom',
  'characters',
  'relationship',
  'tags',
  'language',
  'warnings',
  'author',
  'version',
] as const;
type Field = (typeof fields)[number];
export type Clause = { field: Field; mode: 'include' | 'exclude'; value: string };
export const clauseLimit = 12;
export type Filter = {
  text: string;
  origin?: FicOrigin | undefined;
  clauses: Clause[];
  readingStatus: '' | FicStatus;
  completion: '' | 'complete' | 'ongoing';
  min: string;
  max: string;
  warnings: '' | 'recorded' | 'none';
  ready: boolean;
  review: boolean;
};

export const initialFilter = (origin?: FicOrigin): Filter => ({
  text: '',
  origin,
  clauses: [],
  readingStatus: '',
  completion: '',
  min: '',
  max: '',
  warnings: '',
  ready: false,
  review: true,
});

export function draftFromOrigin(origin?: FicOrigin): Partial<FicDraft> {
  if (!origin) return {};
  return 'character' in origin ? { characterIds: [origin.character] } : { fandomId: origin.subject };
}

function normal(value: string) {
  return value.normalize().trim().toLowerCase().replace(/\s+/gu, ' ');
}

function token(field: Field, value: string) {
  const text = normal(value);
  // Whitespace around a separator does not change who is named first. Never reorder names or equate separators.
  return field === 'relationship' ? text.replace(/\s*([&/×])\s*/gu, '$1') : text;
}

function conflicts(a: Clause, b: Clause) {
  if (a.field !== b.field) return false;
  const sameTerm = token(a.field, a.value) === token(b.field, b.value);
  if (a.mode !== b.mode) return sameTerm;
  // A single-valued field cannot have two distinct required values.
  return a.mode === 'include' && !sameTerm && !['characters', 'tags', 'warnings'].includes(a.field);
}

export function validFilter(filter: Filter) {
  const { clauses, min, max } = filter;
  return (
    filter.text.length <= 200 &&
    clauses.length <= clauseLimit &&
    [min, max].every((n) => !n || (/^[1-9][0-9]{0,9}$/.test(n) && Number(n) <= 1_000_000_000)) &&
    (!min || !max || Number(min) <= Number(max)) &&
    clauses.every(
      (line) =>
        line.value.trim() &&
        line.value.length <= 160 &&
        !clauses.some((other) => conflicts(line, other)) &&
        !(line.field === 'warnings' && line.mode === 'include' && filter.warnings === 'none'),
    )
  );
}

export type Evidence = {
  field:
    | Field
    | 'label'
    | 'reason'
    | 'source'
    | 'note'
    | 'readingNotes'
    | 'readingStatus'
    | 'words'
    | 'completion'
    | 'original'
    | 'identified'
    | 'boundary';
  mode?: Clause['mode'];
  value?: string;
  unknown: boolean;
};

/** A deletion can renumber later readings. Only use these indices for this revision. */
export type ReadingMatches = { revision: number; indices: number[] };
export type Hit = { item: FicItem; result: 'match' | 'unknown'; reasons: Evidence[]; notes?: ReadingMatches };

/** Only the reader’s independent fields can participate. Never look at an associated Post or an offsite source. */
export function findFic(item: FicItem, filter: Filter): Omit<Hit, 'item'> | undefined {
  const readiness = ficReadiness(item);
  if (readiness === 'waiting' || readiness === 'unknown') return;
  const reasons: Evidence[] = [];
  const { origin } = filter;
  if (origin && 'character' in origin) {
    if (!item.characterIds?.includes(origin.character)) return;
    reasons.push({ field: 'identified', unknown: false });
  } else if (origin) {
    const linked = item.fandomId === origin.subject || item.subjectId === origin.subject;
    if (!linked) return;
    reasons.push({ field: 'original', unknown: false });
  }
  if (filter.readingStatus) {
    if (ficStatus(item) !== filter.readingStatus) return;
    reasons.push({ field: 'readingStatus', unknown: false });
  }
  const text = normal(filter.text);
  let notes: ReadingMatches | undefined;
  if (text) {
    const keys = ['label', ...fields, 'source', 'reason', 'note'] as const;
    const found = keys.find((field) => {
      const value = item[field];
      if (value === undefined) return false;
      return (typeof value === 'string' ? [value] : value).some((part) => normal(part).includes(text));
    });
    const indices = item.readings?.flatMap(({ note }, index) => (note && normal(note).includes(text) ? [index] : []));
    if (indices?.length) {
      notes = { revision: item.revision, indices };
      reasons.push({ field: 'readingNotes', unknown: false });
    }
    if (!found && !notes) return;
    if (found) reasons.push({ field: found, unknown: false, ...(!notes && { value: filter.text.trim() }) });
  }
  if (filter.ready) reasons.push({ field: 'boundary', unknown: readiness !== 'ready' });
  if (filter.completion) {
    if (item.completion && item.completion !== filter.completion) return;
    reasons.push({ field: 'completion', unknown: !item.completion });
  }
  if (filter.min || filter.max) {
    if (
      item.words !== undefined &&
      ((filter.min && item.words < Number(filter.min)) || (filter.max && item.words > Number(filter.max)))
    )
      return;
    reasons.push({ field: 'words', unknown: item.words === undefined });
  }
  if (filter.warnings) {
    if (filter.warnings === 'none' && item.warnings?.length) return;
    reasons.push({ field: 'warnings', unknown: item.warnings === undefined });
  }
  for (const line of filter.clauses) {
    const { field, mode } = line;
    const observed = item[field];
    if (observed !== undefined) {
      const options = typeof observed === 'string' ? [observed] : observed;
      const wanted = token(field, line.value);
      if (options.some((part) => token(field, part) === wanted) !== (mode === 'include')) return;
    }
    reasons.push({ ...line, unknown: observed === undefined });
  }
  const unknown = reasons.some((line) => line.unknown);
  if (unknown && !filter.review) return;
  return { result: unknown ? 'unknown' : 'match', reasons, ...(notes && { notes }) };
}
