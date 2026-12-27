import { randomBytes } from 'node:crypto';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import type {
  BenchmarkAnswer,
  BenchmarkBattle,
  BenchmarkTaskCommand,
  BenchmarkEvidence,
  BenchmarkRun,
  BenchmarkTarget,
} from '@rezics/document/benchmark-tasks';
import { digest, invalid } from '../benchmark-shared/model.ts';

export type Publish = Extract<BenchmarkTaskCommand, { kind: 'publish' }>;
export type Info = Omit<Publish, 'tasks' | 'permissionConfirmed' | 'kind'>;
export type Task = Publish['tasks'][number];
export type Version = {
  id: string;
  route: number;
  owner_id: string;
  handle: string | null;
  info: Info;
  tasks: Task[];
  created_at: Date;
};
export type Run = Extract<BenchmarkTaskCommand, { kind: 'run' }> & { blind?: boolean };
export type Result = {
  blind?: boolean;
  left: BenchmarkEvidence;
  right?: BenchmarkEvidence;
  score?: number;
  prediction?: number[];
  judge?: BenchmarkRun['judge'];
  seed?: string;
};
export type Compact = {
  blind?: boolean;
  left: Omit<BenchmarkEvidence, 'output' | 'source'>;
  right?: Omit<BenchmarkEvidence, 'output' | 'source'>;
  score?: number;
  prediction?: number[];
};
export type Vote = NonNullable<BenchmarkBattle['reveal']>['choice'] & string;
export const choices: Vote[] = ['left', 'right', 'tie', 'neither'];
export const reversed = (seed: string, viewer: string) => digest(seed + viewer)[0]! < '8';
export const swap = (choice: Vote): Vote => (choice === 'left' ? 'right' : choice === 'right' ? 'left' : choice);
function https(value: string) {
  if (catalogueWebUrl(value)?.protocol !== 'https:') invalid();
}
export function supplied(answer: BenchmarkAnswer, info: Info): BenchmarkEvidence {
  if (answer.source) https(answer.source);
  if (info.outputType === 'image' || info.outputType === 'video') https(answer.output);
  return { ...answer, origin: answer.source ? 'external' : 'declared' };
}
export function validateVersion(v: Publish) {
  const { mode, outputType } = v;
  if (
    (mode === 'judgment' && (v.instruction || outputType !== 'text')) ||
    (mode === 'arena' && v.visibility !== 'public') ||
    (mode !== 'arena' && mode !== 'reported' && outputType !== 'text' && outputType !== 'code') ||
    (mode === 'rubric' ? !v.rubric || !v.judge : v.rubric || v.judge) ||
    (mode === 'reported' ? !v.metric : v.metric || v.lowerIsBetter !== undefined)
  )
    invalid();
  const seen = new Set<string>();
  for (const task of v.tasks) {
    if ((mode === 'exact') !== (task.expected !== undefined)) invalid();
    if ((task.workId === undefined) !== (task.revision === undefined) || (mode === 'judgment' && !task.workId))
      invalid();
    const key = task.workId ? JSON.stringify([task.workId, task.revision]) : task.input;
    if (seen.has(key)) invalid();
    seen.add(key);
  }
}
export function verifyPair(a: BenchmarkTarget, b: BenchmarkTarget) {
  if (a.releaseId === b.releaseId && a.provider === b.provider) invalid();
}
export function pair(left: BenchmarkEvidence, right: BenchmarkEvidence): Result {
  verifyPair(left, right);
  return { left, right, seed: randomBytes(32).toString('hex') };
}
export function compact(result: Result): Compact {
  function metrics({ output, source, ...row }: BenchmarkEvidence) {
    return row;
  }
  const { left, right, judge, seed, ...fields } = result;
  return { ...fields, left: metrics(left), ...(right ? { right: metrics(right) } : {}) };
}
export function evaluate(info: Info, task: Task, left: BenchmarkEvidence, score?: number): Result {
  if (info.mode === 'reported' && score !== undefined) return { left, score };
  if (score !== undefined) invalid();
  if (info.mode === 'exact') return { left, score: Number(task.expected === left.output) };
  if (info.mode !== 'judgment') invalid();
  let values: unknown;
  try {
    values = JSON.parse(left.output);
  } catch {
    invalid();
  }
  if (!Array.isArray(values) || values.length !== 5 || !values.every((v) => typeof v === 'number' && v >= 0 && v <= 1))
    invalid();
  const sum = values.reduce((a, b) => a + b, 0);
  if (Math.abs(1 - sum) > 1e-6) invalid();
  return { left, prediction: values.map((x) => x / sum) };
}
// One minus the normalized ranked probability score against the empirical distribution.
export function judgmentScore(prediction: number[], counts: number[]) {
  const n = counts.reduce((sum, value) => sum + value, 0);
  if (n < 5) return undefined;
  let error = 0,
    delta = 0;
  for (let i = 0; i < 4; i++) {
    delta += prediction[i]! - counts[i]! / n;
    error += delta * delta;
  }
  return Math.max(0, 1 - error / 4);
}
