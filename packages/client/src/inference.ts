import {
  inferencePrompt,
  inferencePromptFingerprint,
  isInferencePromptFingerprint,
  isInferenceTask,
  type InferenceRequest,
  type InferenceTask,
} from '@rezics/operations/inference';
import type { Kernel, KernelClient } from './index.ts';
import { decodeKernelFailure } from './problem.ts';

type Endpoints = Kernel['~Routes']['v1']['inference'];
export type InferenceQuote = Endpoints['quote']['post']['response'][200];
export type InferenceResult = Endpoints['run']['post']['response'][200];
export type InferenceReceipt = InferenceResult['receipt'];
export type InferenceApproval = InferenceRequest & {
  quoteId: string;
  authorizedMaximum: string;
  idempotencyKey: string;
};

export class InferenceError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly uncertain: boolean,
  ) {
    super('Inference request could not be confirmed.');
    this.name = 'InferenceError';
  }
}

function options(signal?: AbortSignal) {
  return { cache: 'no-store', redirect: 'error', ...(signal && { signal }) } as const;
}

function failure(error: unknown): never {
  const failure = decodeKernelFailure(error);
  if (failure.kind === 'problem') {
    const { effect_status, code } = failure.problem;
    throw new InferenceError(
      failure.status,
      code,
      effect_status !== 'not_applied' && effect_status !== 'not_applicable',
    );
  }
  throw new InferenceError(failure.status ?? 0, failure.kind, true);
}

/** Only REZICS sees a quote request. A proxy must forward the reader's original prompt fingerprint. */
export async function quoteInference(
  client: KernelClient,
  task: InferenceTask,
  { signal, promptFingerprint: displayed }: { signal?: AbortSignal; promptFingerprint?: string } = {},
): Promise<InferenceQuote> {
  if (!isInferenceTask(task)) throw new InferenceError(400, 'invalid_request', false);
  const promptFingerprint = displayed ?? (await inferencePromptFingerprint(inferencePrompt(task)));
  if (!isInferencePromptFingerprint(promptFingerprint)) throw new InferenceError(400, 'invalid_request', false);
  const result = await client.inference.quote
    .post({ task, promptFingerprint }, { fetch: options(signal) })
    .catch(failure);
  if (!result.data || result.data.purpose !== task.purpose) failure(result);
  if (result.data.promptFingerprint !== promptFingerprint) throw new InferenceError(412, 'precondition_failed', false);
  return result.data;
}

/** Copy promptFingerprint from the approved quote. Preserve the entire approval on an uncertain reply. */
export async function runInference(
  client: KernelClient,
  input: InferenceApproval,
  { signal }: { signal?: AbortSignal } = {},
): Promise<InferenceResult> {
  const { task, promptFingerprint, quoteId, authorizedMaximum, idempotencyKey } = input;
  if (
    !isInferenceTask(task) ||
    !isInferencePromptFingerprint(promptFingerprint) ||
    !/^[\x20-\x7e]{1,255}$/.test(idempotencyKey)
  )
    throw new InferenceError(400, 'invalid_request', false);
  const result = await client.inference.run
    .post(
      { task, promptFingerprint, quoteId, authorizedMaximum },
      { headers: { 'idempotency-key': JSON.stringify(idempotencyKey) }, fetch: options(signal) },
    )
    .catch(failure);
  if (
    !result.data ||
    result.data.receipt?.quoteId !== quoteId ||
    result.data.receipt.maximum !== authorizedMaximum ||
    result.data.receipt.purpose !== task.purpose
  )
    failure(result);
  return result.data;
}
