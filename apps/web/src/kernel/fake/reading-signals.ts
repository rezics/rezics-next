import {
  isReadingFeedback,
  type ReadingSignals,
  type OwnReadingFeedback,
  type ReadingFeedbackChange,
} from '@rezics/operations/reading-signals';
import type { FakeRoute } from '../fake-modules';

type Visit = {
  subjectId: string;
  scenario: 'rich' | 'empty' | 'conflict' | 'author';
  credit?: string | undefined;
  item: OwnReadingFeedback | null;
};
let visit: Visit | undefined;
export function prepareReadingSignals(subjectId: string, scenario: Visit['scenario'], credit?: string) {
  const next = { subjectId, scenario, credit, item: null };
  visit = next;
  return () => {
    if (visit === next) visit = undefined;
  };
}

export function exampleReadingSignals(subjectId: string) {
  return totals(subjectId, { subjectId, scenario: 'rich', item: null });
}

function totals(subjectId: string, current = visit?.subjectId === subjectId ? visit : null): ReadingSignals {
  const summary: ReadingSignals =
    current && current.scenario !== 'empty'
      ? {
          subjectId,
          readers: 32,
          moods: [
            { value: 'lighthearted', count: 21 },
            { value: 'hopeful', count: 14 },
            { value: 'reflective', count: 8 },
          ],
          pace: [
            { value: 'steady', count: 19 },
            { value: 'fast', count: 9 },
            { value: 'slow', count: 3 },
          ],
          difficulty: [
            { value: 'easy', count: 22 },
            { value: 'moderate', count: 6 },
          ],
          focus: [
            { value: 'character', count: 26 },
            { value: 'world', count: 17 },
            { value: 'plot', count: 7 },
          ],
          dnfReason: [
            { value: 'pace', count: 3 },
            { value: 'timing', count: 1 },
          ],
          noWarnings: 4,
          warnings: [
            { warning: 'tragedy', intensity: 'moderate', count: 5 },
            { warning: 'death', intensity: 'mention', count: 2 },
          ],
          creator: { warnings: [{ warning: 'death', intensity: 'mention' }] },
        }
      : {
          subjectId,
          readers: 0,
          moods: [],
          pace: [],
          difficulty: [],
          focus: [],
          dnfReason: [],
          noWarnings: 0,
          warnings: [],
          creator: null,
        };
  if (!current?.item?.shared) return summary;
  const { feedback, creatorCreditId } = current.item;
  if (creatorCreditId && feedback.warnings) {
    summary.creator = { warnings: feedback.warnings };
    if (Object.keys(feedback).length === 1) return summary;
  }
  summary.readers++;
  for (const field of ['moods', 'focus', 'pace', 'difficulty', 'dnfReason'] as const) {
    const values = feedback[field];
    if (!values) continue;
    const rows: { value: string; count: number }[] = summary[field];
    for (const value of Array.isArray(values) ? values : [values]) {
      const prior = rows.find((row) => row.value === value);
      if (prior) prior.count++;
      else rows.push({ value, count: 1 });
    }
  }
  if (creatorCreditId) return summary;
  if (feedback.warnings?.length === 0) summary.noWarnings++;
  for (const report of feedback.warnings ?? []) {
    const prior = summary.warnings.find((row) => row.warning === report.warning && row.intensity === report.intensity);
    if (prior) prior.count++;
    else summary.warnings.push({ ...report, count: 1 });
  }
  return summary;
}

const own: NonNullable<FakeRoute['story']> = async ({ request, match }) => {
  const current = visit;
  const subjectId = match![1]!;
  if (!request.headers.has('authorization') || current?.subjectId !== subjectId)
    return { status: 403, code: 'forbidden' };
  if (request.method === 'GET') return { status: 200, item: current.item };
  if (!request.headers.has('idempotency-key')) return { status: 400, code: 'invalid_request' };
  if (request.method === 'DELETE') {
    if (!current.item || new URL(request.url).searchParams.get('revision') !== current.item.revision)
      return { status: 409, code: 'conflict' };
    current.item = null;
    return { status: 204 };
  }
  const edit = (await request.json()) as ReadingFeedbackChange;
  if (edit.creatorCreditId && (edit.creatorCreditId !== current.credit || !edit.shared || !edit.feedback.warnings))
    return { status: 403, code: 'forbidden' };
  if (edit.revision !== (current.item?.revision ?? null)) return { status: 409, code: 'conflict' };
  if (!isReadingFeedback(edit.feedback)) return { status: 400, code: 'invalid_request' };
  const uuid = crypto.randomUUID();
  const revision = uuid.slice(0, 14) + '7' + uuid.slice(15);
  if (current.scenario === 'conflict') {
    current.scenario = 'rich';
    current.item = { subjectId, revision, shared: false, feedback: { pace: 'slow' } };
    return { status: 409, code: 'conflict' };
  }
  current.item = { ...edit, subjectId, revision };
  return { status: 200, subjectId, revision };
};
const path = /^\/v1\/libraryReadingFeedback\/([a-f0-9-]+)$/;
export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: /^\/v1\/subjects\/([a-f0-9-]+)\/readingSignals$/,
    story: ({ match }) => ({ status: 200, ...totals(match![1]!) }),
  },
  { method: 'GET', path, story: own },
  { method: 'PUT', path, story: own },
  { method: 'DELETE', path, story: own },
];
