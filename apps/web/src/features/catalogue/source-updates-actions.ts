import { createServerFn } from '@tanstack/react-start';
import { setResponseHeader } from '@tanstack/react-start/server';
import {
  isSourceUpdateInput,
  readSourceUpdates,
  sourceUpdateId,
  writeSourceUpdate,
  type SourceUpdateInput,
  type SourceUpdatesReadResult,
  type SourceUpdateWriteResult,
} from './source-updates-contract';

export type {
  SourceUpdateInput,
  SourceUpdateReceipt,
  SourceUpdateReport,
  SourceUpdatesReadResult,
  SourceUpdateWriteResult,
} from './source-updates-contract';

type ReadRequest = { id: string; locale: string; expectedReader: string | null };
type WriteRequest = ReadRequest & { expectedReader: string; input: SourceUpdateInput; key: string };

function validAddress(data: ReadRequest): boolean {
  return Boolean(
    data &&
    typeof data === 'object' &&
    !Array.isArray(data) &&
    typeof data.id === 'string' &&
    sourceUpdateId.test(data.id) &&
    typeof data.locale === 'string' &&
    data.locale.length > 0 &&
    data.locale.length <= 35 &&
    (data.expectedReader === null ||
      (typeof data.expectedReader === 'string' && sourceUpdateId.test(data.expectedReader))),
  );
}

// POST session preparation applies the request's origin and CSRF checks. The browser's expected reader
// only binds the request to its current session. A guest read never forwards an explicit credential.
async function openSourceUpdates(data: ReadRequest) {
  const { getRequest } = await import('@tanstack/react-start/server');
  const { env } = await import('cloudflare:workers');
  const { prepareSession, sessionSubject, viewerCredential } = await import('../../session/request');
  const { MediaProblem } = await import('../../media/kernel');
  const request = getRequest();
  const signedIn = data.expectedReader !== null;
  try {
    const stale = await prepareSession(request, env);
    if (stale || (sessionSubject(request) ?? null) !== data.expectedReader) return { kind: 'denied' } as const;
    const authorization = signedIn ? viewerCredential(request) : undefined;
    if (authorization === null) return { kind: 'denied' } as const;
    const { kernelClient } = await import('../../kernel/client');
    return { kind: 'ready', client: kernelClient(data.locale, authorization), signedIn } as const;
  } catch (error) {
    return {
      kind: error instanceof MediaProblem && [401, 403].includes(error.problem.status) ? 'denied' : 'unavailable',
    } as const;
  }
}

export const loadSourceUpdates = createServerFn({ method: 'POST', strict: false })
  .validator((data: ReadRequest) => data)
  .handler(async ({ data }): Promise<SourceUpdatesReadResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (!validAddress(data) || Object.keys(data).length !== 3) return { kind: 'missing' };
    const viewer = await openSourceUpdates(data);
    return viewer.kind === 'ready' ? readSourceUpdates(viewer.client, data.id, viewer.signedIn) : viewer;
  });

export const submitSourceUpdate = createServerFn({ method: 'POST', strict: false })
  .validator((data: WriteRequest) => data)
  .handler(async ({ data }): Promise<SourceUpdateWriteResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    if (
      !validAddress(data) ||
      Object.keys(data).length !== 5 ||
      data.expectedReader === null ||
      typeof data.key !== 'string' ||
      !sourceUpdateId.test(data.key) ||
      !isSourceUpdateInput(data.input)
    )
      return { kind: 'invalid' };
    const viewer = await openSourceUpdates(data);
    return viewer.kind === 'ready' ? writeSourceUpdate(viewer.client, data.id, data.input, data.key) : viewer;
  });
