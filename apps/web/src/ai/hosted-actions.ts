import {
  InferenceError,
  quoteInference,
  runInference,
  type InferenceQuote,
  type InferenceApproval,
  type InferenceResult,
} from '@rezics/client/inference';
import { isInferencePromptFingerprint, isInferenceTask, type InferenceRequest } from '@rezics/operations/inference';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isPositiveUnits, isWalletTransactionId } from '../economy/address';
import { kernelClient, type SessionEnv } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';

export type HostedCommand =
  | { kind: 'access' }
  | ({ kind: 'quote' } & InferenceRequest)
  | ({ kind: 'run' } & InferenceApproval);

export type HostedResult =
  | { kind: 'available' }
  | { kind: 'quoted'; quote: InferenceQuote }
  | ({ kind: 'receipt' } & InferenceResult)
  | { kind: 'unavailable' | 'rejected' | 'lost' | 'stale' };

function readCommand(input: unknown): ExpectedReader & { command: HostedCommand } {
  if (!validExpectedReader(input) || !('command' in input)) throw new Error('Invalid reader');
  const { expectedReader, expectedCredential, command } = input;
  const reader = { expectedReader, expectedCredential };
  if (command && typeof command === 'object' && 'kind' in command) {
    if (command.kind === 'access') return { ...reader, command: { kind: 'access' } };
    if (
      'task' in command &&
      isInferenceTask(command.task) &&
      'promptFingerprint' in command &&
      isInferencePromptFingerprint(command.promptFingerprint)
    ) {
      const { task, promptFingerprint } = command;
      if (command.kind === 'quote') return { ...reader, command: { kind: 'quote', task, promptFingerprint } };
      if (
        command.kind === 'run' &&
        'quoteId' in command &&
        isWalletTransactionId(command.quoteId) &&
        'authorizedMaximum' in command &&
        (command.authorizedMaximum === '0' || isPositiveUnits(command.authorizedMaximum)) &&
        'idempotencyKey' in command &&
        isWalletTransactionId(command.idempotencyKey)
      ) {
        const { quoteId, authorizedMaximum, idempotencyKey } = command;
        return {
          ...reader,
          command: { kind: 'run', task, promptFingerprint, quoteId, authorizedMaximum, idempotencyKey },
        };
      }
    }
  }
  throw new Error('Invalid inference request');
}

// Keep reader evidence and private inputs out of paths, search params and public page caches.
export const hostedRequest = createServerFn({ method: 'POST' })
  .validator(readCommand)
  .handler(async ({ data }): Promise<HostedResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const request = getRequest();
    const { command, expectedReader } = data;
    try {
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
      if (!authorization) return { kind: 'unavailable' };
      const client = kernelClient(undefined, authorization);
      const { signal } = request;
      if (command.kind === 'access') {
        const response = await client.viewerActions.post(
          { resources: [{ type: 'access.account', id: expectedReader }] },
          { fetch: { signal, cache: 'no-store', redirect: 'manual' } },
        );
        const owner = response.data?.resources.find(
          (resource) => resource.type === 'access.account' && resource.id === expectedReader,
        );
        const operations = new Set(
          owner && 'viewerActions' in owner ? owner.viewerActions.flatMap((action) => action.operations) : [],
        );
        return !response.error && operations.has('inference.quote') && operations.has('inference.run')
          ? { kind: 'available' }
          : { kind: 'unavailable' };
      }
      if (command.kind === 'quote') {
        const quote = await quoteInference(client, command.task, {
          signal,
          promptFingerprint: command.promptFingerprint,
        });
        return { kind: 'quoted', quote };
      }
      const result = await runInference(client, command, { signal });
      return { kind: 'receipt', ...result };
    } catch (error) {
      if (isPlatformClosedError(error) || (error instanceof Response && error.status === 403)) {
        return { kind: 'unavailable' };
      }
      if (error instanceof InferenceError) {
        if ([401, 403, 404].includes(error.status)) return { kind: 'unavailable' };
        if (command.kind === 'run' && error.uncertain) return { kind: 'lost' };
        if (error.code === 'precondition_failed') return { kind: 'stale' };
        return { kind: [400, 409, 422].includes(error.status) ? 'rejected' : 'unavailable' };
      }
      return { kind: command.kind === 'run' ? 'lost' : 'unavailable' };
    }
  });
