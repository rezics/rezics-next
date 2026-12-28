import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { configuredKernelOrigin } from '../../kernel/client';
import { recordPageReadCacheControl } from '../../security/page-cache';
import type { SessionEnv } from '../../session/client';
import {
  matchesExpectedReader,
  prepareExpectedReader,
  validExpectedReader,
  type ExpectedReader,
} from '../../session/expected-reader';
import { originalEntryRestoreCredential, readArchiveSender } from '../entry-restore-credential';
import {
  parsePassageNotebook,
  parsePassageNotebookCursor,
  parsePassageNotebookPage,
  parsePassageNotebookResults,
  passageNotebookBytes,
  passageNotebookCursorLimit,
  validPassageNotebookOrdinals,
  type PassageNotebookSelection,
} from './model';

export type PassageNotebookRequest = ExpectedReader &
  (
    | { kind: 'download'; cursor: string | null }
    | ({ kind: 'preview' } & PassageNotebookSelection)
    | ({ kind: 'restore'; key: string; sender?: string } & PassageNotebookSelection)
  );

function validate(input: unknown): PassageNotebookRequest {
  if (!validExpectedReader(input) || !('kind' in input)) throw new Error('Invalid Passage Notebook request');
  const { expectedReader, expectedCredential, kind } = input;
  const expected = { expectedReader, expectedCredential };
  if (kind === 'download' && 'cursor' in input)
    return { ...expected, kind, cursor: parsePassageNotebookCursor(input.cursor) };
  if ((kind !== 'preview' && kind !== 'restore') || !('notebook' in input) || !('ordinals' in input))
    throw new Error('Invalid Passage Notebook request');
  const notebook = parsePassageNotebook(input.notebook);
  if (!validPassageNotebookOrdinals(input.ordinals, notebook.rows.length))
    throw new Error('Invalid Passage Notebook selection');
  const selection = { notebook, ordinals: input.ordinals };
  if (kind === 'preview') return { ...expected, kind, ...selection };
  if (
    !('key' in input) ||
    typeof input.key !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(input.key)
  )
    throw new Error('Invalid Passage Notebook command key');
  const sender = readArchiveSender(input);
  return { ...expected, kind, ...selection, key: input.key, ...(sender === undefined ? {} : { sender }) };
}

async function endpointJson(response: Response, maxBytes: number): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Missing Passage Notebook response');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBytes) throw new Error('Passage Notebook response size');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

// Bound the response stream before decoding private JSON.
export const passageNotebookCall = createServerFn({ method: 'POST' })
  .validator(validate)
  .handler(async ({ data }) => {
    const request = getRequest();
    const session = env as Partial<SessionEnv>;
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(request, 'private, no-store');
    const current = await prepareExpectedReader(request, session, data);
    if (!current) return { kind: 'denied' as const };
    const origin = configuredKernelOrigin();
    if (!origin) return { kind: 'unavailable' as const };
    const authorization =
      data.kind === 'restore' ? await originalEntryRestoreCredential(request, session, data.sender) : current;
    if (!authorization) return { kind: 'denied' as const };

    const headers = new Headers({ authorization });
    const path = '/v1/libraryPassageNotebook';
    const url = new URL(data.kind === 'download' ? path : `${path}/${data.kind}`, origin);
    let body: string | undefined;
    if (data.kind === 'download') {
      if (data.cursor !== null) url.searchParams.set('cursor', data.cursor);
    } else {
      headers.set('content-type', 'application/json');
      body = JSON.stringify({ notebook: data.notebook, ordinals: data.ordinals });
    }
    if (data.kind === 'restore') headers.set('idempotency-key', JSON.stringify(data.key));
    try {
      const response = await fetch(url, {
        method: data.kind === 'download' ? 'GET' : 'POST',
        headers,
        ...(body === undefined ? {} : { body }),
        cache: 'no-store',
        redirect: 'manual',
        signal: request.signal,
      });
      if (response.status === 401 || response.status === 403) return { kind: 'denied' as const };
      if (data.kind === 'download' && data.cursor !== null && (response.status === 400 || response.status === 409))
        return { kind: 'stale' as const };
      if (response.status === 400 || response.status === 413 || response.status === 422)
        return { kind: 'invalid' as const };
      if (response.status !== 200) return { kind: 'unavailable' as const };
      const value = await endpointJson(
        response,
        data.kind === 'download' ? passageNotebookBytes + passageNotebookCursorLimit + 64 : 4096,
      );
      if (data.kind === 'download') {
        if (request.signal.aborted || !matchesExpectedReader(request, data)) return { kind: 'denied' as const };
        return { kind: 'download' as const, ...parsePassageNotebookPage(value, data.expectedReader, data.cursor) };
      }
      return { kind: 'results' as const, rows: parsePassageNotebookResults(value, data.ordinals, data.kind) };
    } catch {
      return { kind: 'unavailable' as const };
    }
  });
