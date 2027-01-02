import type { DateHistory } from './reading-session';
import { createContext, useContext } from 'react';
import { archiveTransportLost } from '../archive-entry-recovery/native';
import type { VndbVisit } from '../personal-list-import/visit';
import type {
  GoodreadsOutcome,
  GoodreadsPreview,
  GoodreadsReply,
  GoodreadsRequest,
  GoodreadsReview,
  GoodreadsStatus,
} from './native';

type Result = {
  status: GoodreadsStatus;
  preview: GoodreadsPreview;
  review: GoodreadsReview;
  apply: { rows: GoodreadsOutcome[] };
};
export type GoodreadsPort = { history?: DateHistory } & {
  [K in keyof Result]: (
    body: Extract<GoodreadsRequest, { kind: K }>['body'],
    visit: VndbVisit,
    signal?: AbortSignal,
  ) => Promise<GoodreadsReply<Result[K]>>;
};

export const GoodreadsPortContext = createContext<GoodreadsPort | null>(null);

async function send<K extends keyof Result>(
  command: Extract<GoodreadsRequest, { kind: K }>,
  visit: VndbVisit,
  signal?: AbortSignal,
): Promise<GoodreadsReply<Result[K]>> {
  if (!visit.current(signal)) return { kind: 'refused', status: 403 };
  const { callGoodreadsImport } = await import('./server');
  try {
    return (await callGoodreadsImport({
      data: { ...command, expectedReader: visit.subject, expectedCredential: visit.csrfToken },
      headers: { 'X-CSRF-Token': visit.csrfToken },
      signal: signal ? AbortSignal.any([signal, visit.controller.signal]) : visit.controller.signal,
    })) as GoodreadsReply<Result[K]>;
  } catch (error) {
    if (archiveTransportLost(error)) return { kind: 'uncertain' };
    if (error instanceof Response) {
      if (error.status >= 500) return { kind: 'uncertain' };
      if (error.status >= 400) return { kind: 'refused', status: error.status };
    }
    throw error;
  }
}

const productionPort: GoodreadsPort = {
  status: (body, visit, signal) => send<'status'>({ kind: 'status', body }, visit, signal),
  preview: (body, visit) => send<'preview'>({ kind: 'preview', body }, visit),
  review: (body, visit) => send<'review'>({ kind: 'review', body }, visit),
  apply: (body, visit) => send<'apply'>({ kind: 'apply', body }, visit),
};

export function useGoodreadsPort(): GoodreadsPort {
  return useContext(GoodreadsPortContext) ?? productionPort;
}
