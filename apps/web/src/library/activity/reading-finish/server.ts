import { finishReading, parseReadingFinishInput, type ReadingFinishResult } from '@rezics/client/reading-finish';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../../kernel/client';
import { prepareExpectedReader, validExpectedReader } from '../../../session/expected-reader';
import type { SessionEnv } from '../../../session/client';
import { readReportedYearSummary } from '../private-diary/native';

export type ReadingReceipt = ReadingFinishResult & { count?: string };

export const saveReading = createServerFn({ method: 'POST' })
  .validator((value: unknown) => {
    if (!validExpectedReader(value) || !('reading' in value)) throw new Error('Missing reading review');
    const reading = parseReadingFinishInput(value.reading);
    if (!reading?.journal.finishDate) throw new Error('Invalid reading review');
    return { expectedReader: value.expectedReader, expectedCredential: value.expectedCredential, reading };
  })
  .handler(async ({ data }): Promise<ReadingReceipt> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, data);
    if (!authorization) return { kind: 'refused', step: 'start', sessionId: null };
    const client = kernelClient(undefined, authorization);
    const receipt = await finishReading(client, data.reading, request.signal);
    if (receipt.kind !== 'verified') return receipt;
    // The native year summary covers all media. Missing coverage cannot invalidate a successful write.
    const year = data.reading.journal.finishDate!.year;
    const summary = await readReportedYearSummary(client, authorization, year, request.signal).catch(() => null);
    return summary?.kind === 'ready' ? { ...receipt, count: String(summary.value.completedOccurrences) } : receipt;
  });
