import {
  isReadingFeedback,
  OwnReadingFeedbackSchema,
  ReadingFeedbackChangeSchema,
  ReadingSignalsSchema,
  type ReadingFeedbackChange,
  type ReadingSignals,
  type OwnReadingFeedback,
} from '@rezics/operations/reading-signals';
import { Value } from 'typebox/value';
import type { KernelClient } from './index.ts';
import { decodeKernelFailure, parseRetryAfterDeadline } from './problem.ts';

export class ReadingSignalsError extends Error {
  constructor(
    readonly status: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(`Reading feedback request failed (${status}).`);
    this.name = 'ReadingSignalsError';
  }
}

function transport(signal?: AbortSignal): RequestInit {
  return { cache: 'no-store', redirect: 'error', ...(signal ? { signal } : {}) };
}

/** Reader counts and the latest verified declaration for this exact book or edition. */
export async function readReadingSignals(
  client: KernelClient,
  subjectId: string,
  signal?: AbortSignal,
): Promise<ReadingSignals> {
  signal?.throwIfAborted();
  const result = await client.subjects({ id: subjectId }).readingSignals.get({ fetch: transport(signal) });
  signal?.throwIfAborted();
  if (result.status !== 200) {
    // A rejected fetch may have a synthetic 503. Only a real response can supply a retry deadline.
    const failure = decodeKernelFailure(result);
    const now = Date.now();
    const at = parseRetryAfterDeadline(failure.retryAfter, now);
    throw new ReadingSignalsError(failure.status ?? 0, at && at > now ? Math.ceil((at - now) / 1000) : undefined);
  }
  const { data } = result;
  if (!Value.Check(ReadingSignalsSchema, data) || data.subjectId !== subjectId) throw new ReadingSignalsError(502);
  return data;
}

export async function readReadingFeedback(
  client: KernelClient,
  subjectId: string,
  signal?: AbortSignal,
): Promise<OwnReadingFeedback | null> {
  const { status, data } = await client.libraryReadingFeedback({ id: subjectId }).get({ fetch: transport(signal) });
  if (status !== 200) throw new ReadingSignalsError(status);
  const item = data?.item;
  if (item === null) return null;
  if (!Value.Check(OwnReadingFeedbackSchema, item) || item.subjectId !== subjectId || !isReadingFeedback(item.feedback))
    throw new ReadingSignalsError(502);
  return item;
}

/** Supply a stable key for retries. A null revision creates a private or explicitly shared first answer. */
export async function putReadingFeedback(
  client: KernelClient,
  subjectId: string,
  input: ReadingFeedbackChange,
  key: string,
  signal?: AbortSignal,
): Promise<{ subjectId: string; revision: string }> {
  if (
    !Value.Check(ReadingFeedbackChangeSchema, input) ||
    !isReadingFeedback(input.feedback) ||
    (input.creatorCreditId && (!input.shared || !input.feedback.warnings))
  )
    throw new ReadingSignalsError(400);
  const { status, data } = await client.libraryReadingFeedback({ id: subjectId }).put(input, {
    headers: { 'idempotency-key': JSON.stringify(key) },
    fetch: transport(signal),
  });
  if (status !== 200) throw new ReadingSignalsError(status);
  if (data?.subjectId !== subjectId || !data.revision) throw new ReadingSignalsError(502);
  return data;
}

export async function removeReadingFeedback(
  client: KernelClient,
  subjectId: string,
  revision: string,
  key: string,
  signal?: AbortSignal,
): Promise<void> {
  const { status } = await client.libraryReadingFeedback({ id: subjectId }).delete(undefined, {
    headers: { 'idempotency-key': JSON.stringify(key) },
    query: { revision },
    fetch: transport(signal),
  });
  if (status !== 204) throw new ReadingSignalsError(status);
}
