import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { prepareExpectedReader, validExpectedReader, type ExpectedReader } from '../session/expected-reader';

type Read = KernelClient['libraryEntryStates']['post'];
type ShelfPage = NonNullable<Awaited<ReturnType<Read>>['data']>;
export const resultShelfBatchSize = 50;

function validate(input: ExpectedReader & { subjectIds: string[] }) {
  if (
    !validExpectedReader(input) ||
    !Array.isArray(input.subjectIds) ||
    !input.subjectIds.length ||
    input.subjectIds.length > resultShelfBatchSize ||
    input.subjectIds.some((id) => typeof id !== 'string' || id.length !== 36) ||
    new Set(input.subjectIds).size !== input.subjectIds.length
  )
    throw new Error('Invalid shelf selection');
  return {
    expectedReader: input.expectedReader,
    expectedCredential: input.expectedCredential,
    subjectIds: input.subjectIds,
  };
}

/** The browser supplies only result IDs. Kernel verifies visibility, type and current account authority. */
export const readResultShelf = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }): Promise<ShelfPage | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const { env } = await import('cloudflare:workers');
    const { kernelClient } = await import('../kernel/client');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env, data);
    if (!authorization) return null;
    const response = await kernelClient().libraryEntryStates.post(
      { subjectIds: data.subjectIds },
      { headers: { authorization }, fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' } },
    );
    if (
      response.error ||
      response.status !== 200 ||
      (await prepareExpectedReader(request, env, data)) !== authorization
    )
      return null;
    return response.data;
  });
