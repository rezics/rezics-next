import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { applyBookBatch, BookTransferError, previewBookBatch } from '@rezics/client/book-transfer';
import { isPlatformClosedError } from '@rezics/client';
import { parseProgressSessionJournalPatch } from '@rezics/progress';
import { hasKernelOrigin, kernelClient } from '../../../kernel/client';
import type { SessionEnv } from '../../../session/client';
import { prepareExpectedReader, validExpectedReader } from '../../../session/expected-reader';

const field = v.pipe(v.string(), v.minLength(1), v.maxLength(1024));
const lookup = v.strictObject({
  ordinal: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(4999)),
  title: field,
  author: v.nullable(field),
  isbn: v.nullable(field),
  isbn13: v.nullable(field),
  exclusiveShelf: v.nullable(field),
});
const date = v.strictObject({ year: v.number(), month: v.exactOptional(v.number()), day: v.exactOptional(v.number()) });
const journal = v.pipe(
  v.strictObject({
    complete: v.boolean(),
    startDate: v.nullable(date),
    finishDate: v.nullable(date),
    units: v.nullable(v.number()),
    reflection: v.nullable(v.pipe(v.string(), v.maxLength(4000))),
  }),
  v.check(
    ({ complete, startDate, finishDate, units, reflection }) =>
      !!finishDate?.day &&
      (!startDate || (complete && !!startDate.day)) &&
      (complete || units !== null || reflection !== null) &&
      parseProgressSessionJournalPatch({
        revision: 0,
        startDate,
        finishDate,
        reflection,
        assessment: units === null ? null : { units },
      }).ok,
  ),
);
const selection = v.strictObject({
  lookup,
  choice: v.strictObject({
    targetId: v.pipe(v.string(), v.uuid()),
    edition: v.pipe(v.string(), v.maxLength(8192)),
    state: v.pipe(v.string(), v.regex(/^[a-z][a-z0-9_.-]{0,63}$/u)),
    stateLabel: field,
    existing: v.boolean(),
    basis: v.picklist(['isbn', 'title']),
    automatic: v.boolean(),
  }),
  journal: v.nullable(journal),
  labels: v.pipe(v.array(v.pipe(v.string(), v.maxLength(200))), v.maxLength(8)),
});
const command = v.variant('kind', [
  v.strictObject({ kind: v.literal('preview'), rows: v.pipe(v.array(lookup), v.minLength(1), v.maxLength(8)) }),
  v.strictObject({
    kind: v.literal('apply'),
    confirmed: v.literal(true),
    rows: v.pipe(v.array(selection), v.minLength(1), v.maxLength(8)),
  }),
]);

export const transferBooks = createServerFn({ method: 'POST' })
  .validator((input: unknown) => {
    if (!validExpectedReader(input) || !('command' in input)) throw new Error('Invalid import');
    const parsed = v.safeParse(command, input.command, { abortEarly: true });
    if (!parsed.success) throw new Error('Invalid import');
    return {
      expectedReader: input.expectedReader,
      expectedCredential: input.expectedCredential,
      command: parsed.output,
    };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const failed = (status: number, retryAfter: string | null = null) => ({
      kind: 'failed' as const,
      status,
      retryAfter,
    });
    if (!hasKernelOrigin()) return failed(503);
    try {
      const request = getRequest();
      const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
      if (!authorization) return failed(403);
      const client = kernelClient(
        undefined,
        authorization,
        (fetcher) =>
          (async (input, init) =>
            fetcher(input, { ...init, signal: request.signal, cache: 'no-store', redirect: 'error' })) as typeof fetch,
      );
      if (data.command.kind === 'preview')
        return { kind: 'preview' as const, rows: await previewBookBatch(client, data.command.rows) };
      return { kind: 'apply' as const, rows: await applyBookBatch(client, data.command) };
    } catch (error) {
      if (isPlatformClosedError(error)) return failed(403);
      if (error instanceof BookTransferError) return failed(error.status, error.retryAfter);
      return failed(503);
    }
  });
