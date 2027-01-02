import { useEffect, useState } from 'react';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, Users } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { useAdmittedWindow } from '../../search/use-admitted-page-trail';
import { csrfHeaders } from '../../session/browser-state';
import type { BrowserReader } from '../../reader/lifetime/index';
import { saveReadingEntry } from '../../shell/reading-history';
import type { CommunityRegion, CommunityRequest, SubjectCommunity } from './subject-community';
import { readFollowedReviews } from './followed-reviews-action';

type FollowedWindow = {
  key: string;
  cursor?: string;
  region?: CommunityRegion;
  authors?: SubjectCommunity['authors'];
};

const historyKey = 'rezicsReviewFollowing';

function savedFollowing(router?: AnyRouter) {
  if (typeof window === 'undefined') return;
  const browser = window.history.state;
  const entry = browser && Object.hasOwn(browser, historyKey) ? browser : router?.state.location.state;
  const saved: unknown = entry?.[historyKey];
  if (!saved || typeof saved !== 'object' || !('key' in saved) || typeof saved.key !== 'string') return;
  const cursor = 'cursor' in saved ? saved.cursor : undefined;
  return { key: saved.key, ...(typeof cursor === 'string' && cursor ? { cursor } : {}) };
}

/** An ordinary review filter or order change restarts the private selection without its old cursor. */
export function reviewFilterNavigation(router: AnyRouter | undefined) {
  const saved = savedFollowing(router);
  return saved ? { state: { [historyKey]: { key: saved.key } } as never } : {};
}

/** A private selection belongs to this reading alone. On Back reload the authorized rows,
 * never persist names, matches or response data, and never put this cursor on a link. */
export function useFollowedReviews(
  viewer: BrowserReader | null,
  request: CommunityRequest | undefined,
  locale: string,
  address: string | undefined,
  generation: string,
  current: () => boolean,
  previewLimit?: number,
) {
  const router = useRouter({ warn: false });
  const key =
    viewer && request?.threadKind === 'review'
      ? JSON.stringify([viewer.subject, viewer.id, locale, request.id, request.place])
      : '';
  const identity = key && JSON.stringify([key, generation, address, request]);
  function initial(): { identity: string; page: FollowedWindow | undefined } {
    const saved = key ? savedFollowing(router) : undefined;
    return { identity, page: saved?.key === key ? saved : undefined };
  }
  const [state, set] = useState(initial);
  const page = identity === state.identity ? state.page : undefined;
  if (identity !== state.identity) set(initial());

  useEffect(() => {
    if (!page || page.region || !viewer || !request) return;
    const abort = new AbortController();
    const { cursor: _publicCursor, ...scope } = request;
    const windowRequest = {
      ...scope,
      limit: Math.min(scope.limit, previewLimit ?? scope.limit),
      ...(page.cursor ? { cursor: page.cursor } : {}),
    };
    void readFollowedReviews({
      data: { viewer: viewer.subject, locale, request: windowRequest },
      signal: abort.signal,
      headers: csrfHeaders(),
    })
      .catch(() => null)
      .then((result) => {
        if (abort.signal.aborted) return;
        set((current) =>
          current.page !== page
            ? current
            : {
                identity,
                page: {
                  ...page,
                  region: result?.region ?? { state: 'unavailable' },
                  authors: result?.authors ?? null,
                },
              },
        );
      });
    return () => abort.abort();
  }, [identity, page]);

  const { trail, pending, cycle } = useAdmittedWindow(
    identity,
    page?.cursor,
    page?.region?.state === 'ready' ? page.region.next : null,
    !page ? 'reset' : page.region?.state === 'ready' ? 'ready' : 'pending',
    undefined,
    page?.region?.state === 'ready' && !page.region.threads.length
      ? (cursor) => {
          if (current()) select({ key, cursor });
        }
      : undefined,
  );

  function select(next?: FollowedWindow) {
    try {
      saveReadingEntry(window, 'replace', { ...window.history.state, [historyKey]: next ?? null });
    } catch {
      // Embedded history can disallow replacement. Selection still works in this visit.
    }
    set({ identity, page: next });
  }
  return {
    available: !!identity,
    active: !!page,
    cursor: page?.cursor,
    trail,
    region: !page
      ? undefined
      : cycle
        ? { state: 'expired' as const }
        : pending || !page.region
          ? { state: 'loading' as const }
          : page.region,
    authors: page?.authors,
    toggle: () => select(page ? undefined : { key }),
    load: (cursor?: string) => select({ key, ...(cursor ? { cursor } : {}) }),
  };
}

export function FollowedReviewFilter({
  filter,
  locale,
}: {
  filter: ReturnType<typeof useFollowedReviews>;
  locale: string;
}) {
  if (!filter.available) return null;
  const Icon = filter.active ? Check : Users;
  return (
    <Button
      type="button"
      variant={filter.active ? 'default' : 'outline'}
      aria-pressed={filter.active}
      className="ui-control max-w-full whitespace-normal"
      data-slot="followed-reviews"
      onClick={filter.toggle}
    >
      <Icon className="size-4" aria-hidden="true" />
      {m.review_following({}, { locale: locale as never })}
    </Button>
  );
}
