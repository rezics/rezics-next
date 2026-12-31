import { createHash } from 'node:crypto';
import {
  inferencePrompt,
  inferencePromptFingerprint,
  inferenceReplyLimit,
  isInferenceTask,
  type InferenceRequest,
} from '@rezics/operations/inference';
import type { InferenceMeter, InferenceOutcome, InferenceReceipt } from '../economy/inference.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import type { Admission, JobContext } from '../http/request.ts';
import { inputTokenCeiling, type InferenceProvider } from './provider.ts';

type Caller = { accountId: string; authnEpoch: number; job: JobContext; admission: Admission };
type Approval = InferenceRequest & { quoteId: string; authorizedMaximum: string; idempotencyKey: string };
type Answer = { receipt: InferenceReceipt; text: string | null; replayed: boolean };

async function prepare({ task, promptFingerprint }: InferenceRequest, meter: InferenceMeter) {
  if (!isInferenceTask(task)) throw new ProblemError('invalid_request');
  const prompt = inferencePrompt(task);
  const maxInputTokens = inputTokenCeiling(prompt);
  const { model, maxOutputTokens } = meter;
  const terms = { model, purpose: task.purpose, maxInputTokens, maxOutputTokens };
  // A browser can still be displaying an earlier release's instructions.
  // Compare before the first hold, including on retries that never reached the server.
  if (promptFingerprint !== (await inferencePromptFingerprint(prompt))) {
    throw new ProblemError('precondition_failed', {
      detail: 'Review the current prompt before requesting a quote or paying.',
    });
  }
  // A replay still identifies the same request after a price, budget or model change.
  // The locked quote supplies the immutable commercial terms for a fresh dispatch.
  const requestHash = createHash('sha256')
    .update(JSON.stringify(['openai-responses-v1', terms.purpose, prompt]))
    .digest('hex');
  return { prompt, terms, requestHash, promptFingerprint };
}

// Keep one listener's paid work bounded, including settlement after a caller disconnects.
// Provider work runs outside database and normal admission permits.
export function hostedInference(meter: InferenceMeter, provider: InferenceProvider) {
  let active = 0;
  return {
    quote({ accountId, authnEpoch, job, admission }: Caller, input: InferenceRequest) {
      return admission.run('normal', job, async () => {
        const { terms, requestHash, promptFingerprint } = await prepare(input, meter);
        if (terms.maxInputTokens > meter.maxInputTokens)
          throw new ProblemError('invalid_request', {
            detail: 'The request exceeds the installed model input budget.',
          });
        const quote = await meter.quote({ accountId, authnEpoch, deadline: job.deadline, requestHash, ...terms });
        return { ...quote, promptFingerprint };
      });
    },
    async run({ accountId, authnEpoch, job, admission }: Caller, input: Approval): Promise<Answer> {
      if (active >= 8)
        throw new ProblemError('overloaded', { effectStatus: 'not_applied', headers: { 'retry-after': '1' } });
      active++;
      try {
        const { quoteId, authorizedMaximum, idempotencyKey } = input;
        const { terms, prompt, requestHash } = await prepare(input, meter);
        const { dispatch, receipt } = await admission.run('normal', job, () =>
          meter.reserve({
            accountId,
            authnEpoch,
            deadline: job.deadline,
            quoteId,
            requestHash,
            authorizedMaximum,
            idempotencyKey,
          }),
        );
        if (receipt.quoteId !== quoteId || receipt.maximum !== authorizedMaximum || receipt.purpose !== terms.purpose) {
          throw new ProblemError('dependency_unavailable');
        }
        if (!dispatch) return { receipt, text: null, replayed: true };

        let outcome: InferenceOutcome = { kind: 'failed' };
        let text: string | null = null;
        if (
          receipt.status === 'reserved' &&
          receipt.model === terms.model &&
          receipt.maxInputTokens === terms.maxInputTokens &&
          receipt.maxInputTokens <= meter.maxInputTokens &&
          receipt.maxOutputTokens > 0 &&
          receipt.maxOutputTokens <= meter.maxOutputTokens &&
          !job.signal?.aborted &&
          Date.now() < job.deadline
        ) {
          try {
            const response = await provider({
              ...terms,
              maxOutputTokens: receipt.maxOutputTokens,
              prompt,
              requestId: receipt.quoteId,
              signal: AbortSignal.timeout(30_000),
            });
            if (response.kind === 'verified') {
              // The ledger only receives trusted counts. Strip the provider text from every financial record.
              const { inputTokens, outputTokens } = response;
              outcome = { kind: 'verified', inputTokens, outputTokens };
              if (response.text && response.text.length <= inferenceReplyLimit) text = response.text;
            } else outcome = { kind: response.kind };
          } catch {
            outcome = { kind: 'uncertain' };
          }
        }

        // This reservation already committed. A disconnected caller cannot cancel accounting.
        // If the commit cannot be confirmed, the same key reads its durable status without redispatch.
        const deadline = Date.now() + DEFAULT_REQUEST_DEADLINE_MS;
        const settled = await withRequestDeadline(deadline, () =>
          admission.run('normal', { deadline }, () =>
            meter.settle({ accountId, deadline, quoteId: receipt.quoteId, outcome }),
          ),
        ).catch(() => receipt);
        // The provider can outlive either grant. Check disclosure in a separate transaction
        // after settlement so a denial or a failed check still returns the committed receipt.
        const answer: Answer = { receipt: settled, text: null, replayed: false };
        if (settled.status === 'captured' && text !== null) {
          const allowed = await withRequestDeadline(deadline, () =>
            admission.run('normal', { deadline }, () => meter.canReturnAnswer({ accountId, authnEpoch, deadline })),
          ).catch(() => false);
          if (allowed === true) answer.text = text;
        }
        return answer;
      } finally {
        active--;
      }
    },
  };
}
