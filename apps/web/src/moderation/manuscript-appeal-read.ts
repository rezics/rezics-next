import type { KernelClient } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import type { SessionEnv } from '../session/client';
import { prepareSession, viewerCredential } from '../session/request';
import { admitAppealProof, MODERATION_APPEALS_PAGE_SIZE, type AppealAppellantIdentity } from './appeals-read';
import { preparedPrivateReaderOrigin, type PrivateReaderOrigin } from './private-reader-origin';
import type { AppealReview } from './workbench-appeal';

export type ManuscriptAppealInput = {
  documentId: string;
  cursor?: string;
  selection?: { id: string; decisionId: string };
};
export function manuscriptAppealReadKey({ documentId, cursor, selection }: ManuscriptAppealInput) {
  return JSON.stringify(['manuscript.appeals', documentId, cursor, selection?.id, selection?.decisionId]);
}
export type PendingManuscriptAppeal = Pick<AppealReview, 'id' | 'decisionId' | 'createdAt'>;
export type ManuscriptAppealRead = {
  readerOrigin: PrivateReaderOrigin | null;
  documentId: string;
  cursor: string | null;
  wait?: true;
} & (
  | { state: 'ready'; appeals: PendingManuscriptAppeal[]; next: string | null }
  | { state: 'selected'; appeal: AppealReview; nativeSession: string }
  | { state: 'closed' | 'unavailable' | 'stale' }
);

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const id = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);
const cursor = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 4096;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function manuscriptAppealInput(value: unknown): ManuscriptAppealInput {
  if (
    !record(value) ||
    !id(value.documentId) ||
    Object.keys(value).some((key) => !['documentId', 'cursor', 'selection'].includes(key)) ||
    (value.cursor !== undefined && !cursor(value.cursor))
  )
    throw new TypeError('Invalid manuscript appeal address');
  const address = {
    documentId: value.documentId,
    ...(value.cursor !== undefined ? { cursor: value.cursor } : {}),
  };
  const selection = value.selection;
  if (selection === undefined) return address;
  if (
    !record(selection) ||
    !id(selection.id) ||
    !id(selection.decisionId) ||
    Object.keys(selection).some((key) => key !== 'id' && key !== 'decisionId')
  )
    throw new TypeError('Invalid manuscript appeal selection');
  return { ...address, selection: { id: selection.id, decisionId: selection.decisionId } };
}

function currentIdentity(identity: AppealAppellantIdentity): AppealAppellantIdentity {
  if (
    identity.state === 'available' &&
    (identity.kind === 'actor' || identity.kind === 'organization') &&
    (identity.displayName === null || typeof identity.displayName === 'string') &&
    (identity.handle === null || typeof identity.handle === 'string') &&
    typeof identity.automated === 'boolean'
  ) {
    const { kind, displayName, handle, automated } = identity;
    return { state: 'available', kind, displayName, handle, automated };
  }
  if (identity.state === 'concealed' || identity.state === 'deleted' || identity.state === 'unavailable')
    return { state: identity.state };
  throw new TypeError('Invalid appellant presentation');
}

/** One Global-authorized, document-scoped read. List entries carry only the
 * selection coordinates and timestamp. Only an exact inspection supplies text. */
export async function readManuscriptAppeals(
  client: KernelClient,
  input: ManuscriptAppealInput,
  authorization: string,
  readerOrigin: PrivateReaderOrigin,
  signal?: AbortSignal,
): Promise<ManuscriptAppealRead> {
  const { documentId, cursor: after, selection } = manuscriptAppealInput(input);
  const address = { documentId, cursor: after ?? null, readerOrigin };
  try {
    signal?.throwIfAborted();
    const result = await client['manuscript-documents']({ id: documentId }).appeals.get({
      headers: { authorization },
      query: {
        limit: MODERATION_APPEALS_PAGE_SIZE,
        ...(after ? { cursor: after } : {}),
        ...(selection ? { inspect: selection.id } : {}),
      },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    signal?.throwIfAborted();
    const wait = new Headers(result.headers).has('retry-after') ? { wait: true as const } : {};
    if (result.error || result.status !== 200 || !result.data) {
      const problem: unknown = result.error?.value;
      if (
        record(problem) &&
        ((result.status === 400 && problem.code === 'invalid_cursor') ||
          (result.status === 409 && problem.code === 'stale_cursor'))
      )
        return { ...address, ...wait, state: 'stale' };
      return { ...address, state: [401, 403, 404].includes(result.status) ? 'closed' : 'unavailable' };
    }
    const page = result.data;
    const nativeSession = admitAppealProof(
      page,
      selection?.id,
      authorization,
      readerOrigin.subject,
      readerOrigin,
      new Headers(result.headers).get('rezics-session-token'),
    );
    if (page.next !== null && (!cursor(page.next) || page.next === after)) throw new Error('Invalid continuation');
    const selected = page.selectedAppeal;
    const seen = new Set<string>();
    for (const row of page.appeals) {
      if (seen.has(row.id) || Object.hasOwn(row, 'resolution')) throw new Error('Invalid pending appeal');
      seen.add(row.id);
    }
    for (const row of selected ? [...page.appeals, selected] : page.appeals) {
      if (
        !id(row.id) ||
        !id(row.decisionId) ||
        row.decision.target.kind !== 'manuscript' ||
        row.decision.target.id !== documentId ||
        (row.decision.revisionId !== undefined && !id(row.decision.revisionId)) ||
        row.decision.postRestriction !== undefined ||
        row.targetContext.state !== 'unavailable' ||
        typeof row.statement !== 'string' ||
        typeof row.decision.statement !== 'string' ||
        typeof row.createdAt !== 'string' ||
        !Number.isFinite(Date.parse(row.createdAt)) ||
        typeof row.canResolve !== 'boolean' ||
        !Object.hasOwn(row, 'canResolve') ||
        (row.id === selection?.id && row.decisionId !== selection.decisionId)
      )
        throw new Error('Changed appeal source');
    }
    if (!selection)
      return {
        ...address,
        ...wait,
        state: 'ready',
        next: page.next,
        appeals: page.appeals.map(({ id, decisionId, createdAt }) => ({ id, decisionId, createdAt })),
      };
    if (!selected || selected.id !== selection.id || (selected.resolution && selected.canResolve))
      throw new Error('Invalid appeal advice');
    const { resolution } = selected;
    const appellantIdentity = currentIdentity(selected.appellantIdentity);
    return {
      ...address,
      state: 'selected',
      nativeSession,
      appeal: {
        id: selected.id,
        decisionId: selected.decisionId,
        createdAt: selected.createdAt,
        statement: appellantIdentity.state === 'available' ? selected.statement : '',
        decision: {
          statement: selected.decision.statement,
          ...(selected.decision.revisionId ? { revisionId: selected.decision.revisionId } : {}),
        },
        appellantIdentity,
        targetContext: { state: 'unavailable' },
        canResolve: selected.canResolve,
        resolution: resolution
          ? { outcome: resolution.outcome, statement: resolution.statement, resolvedAt: resolution.resolvedAt }
          : null,
      },
    };
  } catch (error) {
    return { ...address, state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}

export const loadManuscriptAppeals = createServerFn({ method: 'GET' })
  .validator(manuscriptAppealInput)
  .handler(async ({ data }): Promise<ManuscriptAppealRead> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const address = { readerOrigin: null, documentId: data.documentId, cursor: data.cursor ?? null };
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const credential = viewerCredential(request);
      const origin = await preparedPrivateReaderOrigin(request, credential, manuscriptAppealReadKey(data));
      if (!credential || !origin) return { ...address, state: 'closed' };
      return readManuscriptAppeals(kernelClient(), data, credential, origin, request.signal);
    } catch {
      return { ...address, state: 'unavailable' };
    }
  });
