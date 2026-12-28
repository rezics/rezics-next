import {
  ChoiceSourceError,
  ReadingSelectionSchema,
  readReadingChoices,
  readReadingTastePage,
  usesPersonalLibrary,
  type ReadingTastePage,
} from '@rezics/client/reading-choice';
import { readNextHeader } from '@rezics/client/read-next';
import { isReadingReportQuery } from '@rezics/operations/reading-report';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { Value } from 'typebox/value';
import { kernelClient, type SessionEnv } from '../../kernel/client';
import { admitsCollectionOperation, readCollectionViewerActions } from '../../library/collections/collection-records';
import { prepareExpectedReader, type ExpectedReader, validExpectedReader } from '../../session/expected-reader';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import type { PickWindow } from './port';

async function prepare(reader: ExpectedReader | null) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  if (!reader) return { signal: request.signal, authorization: undefined };
  const { env } = await import('cloudflare:workers');
  const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, reader);
  if (!authorization) throw new Error('Reading account changed');
  return { signal: request.signal, authorization };
}

export const choiceWindow = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (
      !input ||
      typeof input !== 'object' ||
      !('reader' in input) ||
      !('selection' in input) ||
      !(input.reader === null || validExpectedReader(input.reader)) ||
      !Value.Check(ReadingSelectionSchema, input.selection)
    )
      throw new Error('Invalid selection');
    if (usesPersonalLibrary(input.selection) && input.reader === null) throw new Error('Missing reader');
    return { reader: input.reader, selection: input.selection };
  })
  .handler(async ({ data }): Promise<PickWindow> => {
    const { reader, selection } = data;
    const { signal, authorization } = await prepare(reader);
    const client = kernelClient(selection.language, authorization);
    try {
      const page = await readReadingChoices(client, selection, {
        signal,
        ...(reader && { accountId: reader.expectedReader }),
      });
      return { kind: 'page', page };
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      if (error instanceof ChoiceSourceError && error.retryAfterSeconds)
        return { kind: 'retry', after: error.retryAfterSeconds };
      return { kind: 'unavailable' };
    }
  });

export const tasteFromYear = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!validExpectedReader(input) || !('year' in input)) throw new Error('Missing reader or year');
    const query = {
      year: input.year,
      cohort: 'read',
      detail: 'feedback',
      ...('cursor' in input && { cursor: input.cursor }),
    };
    if (!isReadingReportQuery(query)) throw new Error('Invalid reading year or cursor');
    return {
      expectedReader: input.expectedReader,
      expectedCredential: input.expectedCredential,
      year: query.year,
      ...(query.cursor && { cursor: query.cursor }),
    };
  })
  .handler(async ({ data }): Promise<ReadingTastePage> => {
    const { authorization, signal } = await prepare(data);
    return readReadingTastePage(kernelClient(undefined, authorization), data, signal);
  });

export const readQueueRevision = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!validExpectedReader(input)) throw new Error('Missing reader');
    return input;
  })
  .handler(async ({ data }): Promise<number | null> => {
    const { authorization, signal } = await prepare(data);
    if (!authorization) return null;
    const client = kernelClient(undefined, authorization);
    const queue = await readNextHeader(client, { accountId: data.expectedReader, authorization, signal });
    if (!queue.collectionId) return 0;
    const actions = await readCollectionViewerActions(client, queue.collectionId, authorization);
    return admitsCollectionOperation(actions, 'collection:update', 'collection_member.create') ? queue.revision : null;
  });
