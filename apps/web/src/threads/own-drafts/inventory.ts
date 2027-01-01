import { readSparseWindows } from '../../search/read-sparse-windows';
import {
  indexOwnDraftPage,
  isOwnDraftCursor,
  type OwnDraftIndex,
  type OwnDraftPageData,
  type OwnDraftReader,
  type OwnDraftReadFailure,
} from './model';

type Admitted = { page: OwnDraftPageData; index: OwnDraftIndex };
export type DraftWindow = {
  cursor: string | null;
  result: Admitted | OwnDraftReadFailure;
  epoch: number | null;
};

/** Verify every hop, including empty ones, before accepting another private cursor. */
export async function readDraftWindow({
  reader,
  accountId,
  authnEpoch,
  cursor,
  signal,
  current,
  prior,
  accepts = (page) => page.drafts.length !== 0,
  limit,
}: {
  reader: OwnDraftReader;
  accountId: string;
  authnEpoch: number | null;
  cursor: string | null;
  signal: AbortSignal;
  current: () => boolean;
  prior?: readonly (string | null | undefined)[];
  accepts?: (page: OwnDraftPageData) => boolean;
  limit?: number;
}): Promise<DraftWindow> {
  let epoch = authnEpoch;
  const response = await readSparseWindows<Admitted | OwnDraftReadFailure>({
    cursor,
    signal,
    current,
    prior: prior ?? [],
    limit: limit ?? 4,
    read: async (address) => {
      if (address !== null && !isOwnDraftCursor(address)) return 'stale';
      try {
        const page = await reader.list(
          {
            accountId,
            ...(epoch === null ? {} : { authnEpoch: epoch }),
            ...(address === null ? {} : { cursor: address }),
          },
          signal,
        );
        if (typeof page === 'string') return page;
        const viewer = page.viewer;
        if (
          viewer.accountId !== accountId ||
          !Number.isSafeInteger(viewer.authnEpoch) ||
          viewer.authnEpoch <= 0 ||
          (epoch !== null && epoch !== viewer.authnEpoch)
        )
          return 'denied';
        epoch = viewer.authnEpoch;
        if (page.next !== null && !isOwnDraftCursor(page.next)) return 'stale';
        return { page, index: indexOwnDraftPage(page) };
      } catch {
        return 'unavailable';
      }
    },
    next: (value) =>
      typeof value === 'object' && value.page.state === 'ready' && !accepts(value.page) ? value.page.next : null,
  });
  return { cursor: response.cursor, epoch, result: response.reason === 'cycle' ? 'stale' : response.value };
}
