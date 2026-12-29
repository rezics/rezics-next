import { useEffect, useState } from 'react';
import {
  typedShelves,
  type CloudApi,
  type PlatformChoice,
  type SourceChoice,
  type SourceDirectory,
  type SourceProblem,
  type SourceResults,
  type SourceReview,
} from '../../../shared/library-cloud';
import { useAction } from '../../actions';
import { problems } from '../sources/source-labels';

export type Source = 'video-games' | 'visual-novels' | 'collections' | 'owned' | 'device' | 'catalogue';
type Selection = PlatformChoice | SourceChoice;
type Read = { selection: Selection; number: number } & (
  | { problem: SourceProblem; result?: never }
  | { problem?: never; result: SourceResults }
);

async function read(api: CloudApi, handle: string, selection: Selection, number: number, next?: string): Promise<Read> {
  if ('source' in selection) {
    const result = await api.readLibrarySource(handle, selection.source.id, next);
    return result.choice.problem
      ? { selection: result.choice, number, problem: result.choice.problem }
      : { selection: result.choice, number, result };
  }
  const result = await api.readOwnedGames(handle, selection.id, next);
  return result.status === 'ready'
    ? { selection, number, result: result.page }
    : { selection, number, problem: result.status };
}

// Mount one temporary review per account and source. Selection changes replace the handle.
// Only the host sees the underlying cursor and the device grant.
export function useGameSource(api: CloudApi | undefined, accountId: string | null, source: Source) {
  const [review, setReview] = useState<SourceReview>();
  const [directory, setDirectory] = useState<SourceDirectory & { number: number }>();
  const [page, setPage] = useState<Read>();
  const privateSource = source !== 'device' && source !== 'catalogue';
  const [opening, setOpening] = useState(privateSource);
  const [failed, setFailed] = useState(false);
  const action = useAction();

  useEffect(() => {
    if (!api || !accountId || !privateSource) return;
    const request = crypto.randomUUID();
    let live = true;
    async function start(cloud: CloudApi, account: string) {
      let session = await cloud.openLibrarySources(account, false, request);
      if (!live) return;
      if (source === 'collections') {
        const list = await cloud.listLibraryCollections(session.handle);
        if (live) setDirectory({ ...list, number: 1 });
      } else {
        const shelf = typedShelves.find((item) => item.source.id === source);
        if (shelf) {
          session = await cloud.selectLibrarySources(session.handle, [shelf.source.id]);
          if (!live) return;
          const first = await read(cloud, session.handle, shelf, 1);
          if (live) setPage(first);
        }
      }
      if (live) setReview(session);
    }
    void start(api, accountId)
      .catch(() => {
        if (live) setFailed(true);
      })
      .finally(() => {
        if (live) setOpening(false);
      });
    return () => {
      live = false;
      void api.closeLibrarySources(request).catch(() => {});
    };
  }, [api, accountId, source, privateSource]);

  function choose(selection: Selection) {
    if (!api || !review) return;
    void action.run(async () => {
      const current =
        'source' in selection ? await api.selectLibrarySources(review.handle, [selection.source.id]) : review;
      setReview(current);
      setDirectory(undefined);
      setPage(await read(api, current.handle, selection, 1));
    });
  }

  function turn(next?: string) {
    if (!api || !review || !page) return;
    void action.run(async () => {
      try {
        setPage(await read(api, review.handle, page.selection, next ? page.number + 1 : 1, next));
      } catch (error) {
        setPage(undefined);
        throw error;
      }
    });
  }

  function browse(next?: string) {
    if (!api || !review) return;
    void action.run(async () => {
      try {
        const list = await api.listLibraryCollections(review.handle, next);
        setDirectory({ ...list, number: next && directory ? directory.number + 1 : 1 });
      } catch (error) {
        setDirectory(undefined);
        throw error;
      }
    });
  }

  const issue = page?.problem ?? (directory && directory.status !== 'ready' ? directory.status : undefined);
  return {
    page,
    directory,
    pending: opening || action.pending,
    error: failed
      ? problems.unavailable
      : (action.error ??
        (issue &&
          (source === 'owned' && issue === 'denied'
            ? 'Allow this device to list private Library copies and read game Subjects.'
            : problems[issue]))),
    choose,
    turn,
    browse,
    run: action.run,
    search:
      api && review
        ? (term: string, cursor?: string) => api.searchLibraryPlatforms(review.handle, term, cursor)
        : undefined,
  };
}
