import type { KernelClient } from '@rezics/client';

type Policy = ReturnType<KernelClient['publication-places']>['answer-policy'];
export type AnswerMode = Parameters<Policy['put']>[0]['mode'];
export type AnswerSettings = { mode: AnswerMode; revision: number };
export type AnswerPolicyRead = { kind: 'available'; policy: AnswerSettings } | { kind: 'denied' | 'unavailable' };
export type AnswerPolicyChange = { kind: 'applied' | 'conflict' | 'denied' | 'unknown' };

export function isAnswerMode(value: unknown): value is AnswerMode {
  return value === 'off' || value === 'questions' || value === 'discussions';
}

export function policyRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}
