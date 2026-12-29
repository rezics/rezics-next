import { exactSubjectRevision, type KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { ChangesFailure, DetailRead } from './subject-changes';

export function problemCode(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const code = Reflect.get(value, 'code');
  return typeof code === 'string' ? code : undefined;
}

export function changesFailure(status: number, error?: unknown): ChangesFailure {
  return {
    kind:
      status === 404
        ? 'missing'
        : status === 401 || status === 403
          ? 'denied'
          : status === 400 || status === 422
            ? 'invalid'
            : status === 409
              ? 'conflict'
              : status === 503 && problemCode(error) === 'semantic_not_ready'
                ? 'preparing'
                : 'unavailable',
  };
}

export type RevisionDetailPort = (
  client: KernelClient,
  input: {
    locale: string;
    id: string;
    revision: number;
    authorization?: string | undefined;
    session?: string | undefined;
  },
) => Promise<DetailRead>;

const uuid = v.pipe(v.string(), v.uuid());

/** One exact native read. Current disclosure, including Source and erasure, stays with the producer. */
export const readSubjectRevisionDetail: RevisionDetailPort = async (client, input) => {
  if (
    !v.is(uuid, input.id) ||
    !Number.isSafeInteger(input.revision) ||
    input.revision < 1 ||
    input.revision > 2147483647
  )
    return { kind: 'invalid' };
  try {
    const response = await client
      .subjects({ id: input.id })
      .revisions({ revision: input.revision })
      .get({
        headers: {
          ...(input.authorization ? { authorization: input.authorization } : {}),
          ...(input.session ? { 'rezics-session-token': input.session } : {}),
        },
        fetch: { cache: 'no-store', redirect: 'manual' },
      });
    if (response.status !== 200) return changesFailure(response.status, response.error?.value);
    const detail = exactSubjectRevision(response.data, input.id, input.revision);
    if (!detail) return { kind: 'unavailable' };
    const { subject, revision, change } = detail;
    const summary =
      change.kind === 'record'
        ? { kind: 'limited' as const }
        : change.kind === 'decision'
          ? {
              kind: change.kind,
              candidate: change.candidate,
              property: change.property,
              context: change.context,
              decision: change.verdict,
              head: change.head,
              reading: change.reading,
            }
          : change;
    const session = new Headers(response.headers).get('rezics-session-token') ?? input.session;
    return {
      kind: 'ready',
      detail: { id: subject, revision: revision.revision, metadata: revision, summary },
      ...(session ? { session } : {}),
    };
  } catch {
    return { kind: 'unavailable' };
  }
};
