import * as v from 'valibot';
import type { PassageResult } from './passage-directory-read';

export const answerLimit = 1200;
export const studyOffset = v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(2_097_152));
export const studyRange = v.pipe(
  v.strictObject({
    start: studyOffset,
    end: studyOffset,
    fingerprint: v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/)),
  }),
  v.check(({ start, end }) => start < end && end - start <= answerLimit),
);
export type StudyRange = v.InferOutput<typeof studyRange>;

export function sameRange(left?: StudyRange, right?: StudyRange) {
  return left?.start === right?.start && left?.end === right?.end && left?.fingerprint === right?.fingerprint;
}

// Require a new admitted section even on retry. Only the chosen range and fingerprint belong to a saved card, never its search terms or answer text.
export function studyAnswer(result: PassageResult, range?: StudyRange): PassageResult {
  if (result.state !== 'answer') return result;
  const { excerpt, section } = result;
  if (!section) return { state: 'withheld' };
  if (!range) return result;
  const { start, end, fingerprint } = range;
  const points = Array.from(excerpt);
  if (
    section.start !== start ||
    section.fingerprint !== fingerprint ||
    end > section.total ||
    points.length < end - start
  )
    return { state: 'stale' };
  const answer = points.slice(0, end - start).join('');
  return answer.trim() ? { ...result, excerpt: answer } : { state: 'stale' };
}
