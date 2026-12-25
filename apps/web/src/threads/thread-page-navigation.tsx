import { useRouter } from '@tanstack/react-router';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react';
import type { MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useDiscussionRestoration, useDiscussionTrail } from './discussion-trail';
import { threadCommentsHref, threadLocation } from './thread-href';
import { ThreadTailEntry } from './thread-tail-entry';

type Props = {
  thread: { id: string; title: string | null };
  reader: string | undefined;
  tailOwner?: string | undefined;
  cursor: string | null | undefined;
  post: string | undefined;
  next: string | null | undefined;
  pending: boolean;
  placeReturn: string | undefined;
  pollReturn: string | undefined;
  subjectReturn: string | undefined;
  current: () => boolean;
  onNextPage: ((href: string) => void) | undefined;
};

export function ThreadPageNavigation(props: Props) {
  // Drop any uncommitted departure listener when the document returns from the back-forward cache.
  const generation = useDiscussionRestoration();
  return <PageLinks key={generation} {...props} />;
}

function PageLinks({
  thread,
  reader,
  tailOwner,
  cursor,
  post,
  next,
  pending,
  placeReturn,
  pollReturn,
  subjectReturn,
  current,
  onNextPage,
}: Props) {
  const locale = getLocale();
  const router = useRouter({ warn: false });
  // Tag only in-memory coordinates. An exact post takes precedence over a possibly stale URL cursor.
  const source = post ? `post:${post}` : cursor ? `cursor:${cursor}` : undefined;
  const trail = useDiscussionTrail(
    JSON.stringify(['thread', locale, thread.id, reader, placeReturn, pollReturn, subjectReturn]),
    source,
    next && next !== cursor ? `cursor:${next}` : null,
    current,
  );

  function href(coordinate: string | null, restart = false) {
    const targetPost = coordinate?.startsWith('post:') ? coordinate.slice('post:'.length) : undefined;
    const targetCursor = coordinate?.startsWith('cursor:') ? coordinate.slice('cursor:'.length) : undefined;
    const destination = threadLocation(
      locale,
      thread,
      targetCursor,
      targetPost,
      undefined,
      placeReturn,
      pollReturn,
      subjectReturn,
    );
    return restart || targetPost ? destination : threadCommentsHref(destination);
  }

  function navigate(record: typeof trail.onNext) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      // The trail records the actual router transition only after any editor departure decision.
      record(event);
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      // The public document loader cannot redeem a member's continuation.
      event.preventDefault();
      const destination = event.currentTarget.getAttribute('href');
      if (!destination) return;
      if (onNextPage) onNextPage(destination);
      else if (router) void router.navigate({ href: destination });
    };
  }

  const previous = pending ? undefined : trail.previous;
  const restart = cursor && previous !== null;
  if (!restart && previous === undefined && !trail.next) return null;
  const backClass = buttonVariants({ variant: 'ghost', className: 'ui-control' });
  return (
    <nav aria-label={m.rw_discussion_pages()} className="mt-2 flex flex-wrap items-center gap-2 border-t pt-3">
      {restart ? (
        <a href={href(null, true)} onClick={navigate(trail.onFirst)} className={backClass}>
          {m.board_directory_restart()}
        </a>
      ) : null}
      {previous !== undefined ? (
        <a href={href(previous)} onClick={navigate(trail.onPrevious)} className={backClass}>
          <ArrowLeftIcon aria-hidden="true" className="rtl:rotate-180" />
          {m.public_account_previous_page()}
        </a>
      ) : null}
      {trail.next && !pending && onNextPage && tailOwner ? (
        <ThreadTailEntry
          key={tailOwner}
          threadId={thread.id}
          viewerId={reader ?? null}
          isCurrent={current}
          onLocated={(tail) => {
            if (!current()) return;
            const coordinate = tail === null ? null : `cursor:${tail}`;
            const destination = href(coordinate);
            trail.recordJump(coordinate, destination);
            onNextPage(destination);
          }}
        />
      ) : null}
      {trail.next && pending ? (
        <Button disabled aria-busy="true" variant="outline" className="ui-control ms-auto">
          {m.threads_next_page()}
          <ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      ) : trail.next ? (
        <a
          href={href(trail.next)}
          onClick={navigate(trail.onNext)}
          className={buttonVariants({
            variant: 'outline',
            className: 'ui-control ms-auto',
          })}
        >
          {m.threads_next_page()}
          <ArrowRightIcon aria-hidden="true" className="rtl:rotate-180" />
        </a>
      ) : null}
    </nav>
  );
}
