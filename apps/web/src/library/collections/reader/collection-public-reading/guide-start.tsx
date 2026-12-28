import { ChapterDiscussion } from './chapter-discussion';
import { ChallengeOffer, MyChallenges } from './reading-challenges';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowRight, LibraryBig } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { m } from '../../../../paraglide/messages.js';
import { getLocale } from '../../../../paraglide/runtime.js';
import { collectionSharedMemberAddress } from '../../../../subject/collection-return';
import { copyCollectionMemberReference } from '../collection-member-details';
import { CollectionContextLink, CollectionReadMembers } from '../collection-reading';
import type { SharedCollectionContext, SharedCollectionMember } from './guide-start-query';
import { readingTarget } from '../../reading-schedule';
import { memberTitle } from '../../collection-resource';
import { ReadingCalendar } from './reading-calendar';
import { ReadingDownload } from './reading-download';
import { SessionPreparation } from './session-preparation';
import { usePublicCollectionRestore } from './document';

export function CollectionGuideStart({
  page,
  layout,
}: {
  page: SharedCollectionMember | SharedCollectionContext;
  layout?: 'grid' | 'list';
}) {
  const locale = getLocale();
  const collectionHref = `/${locale}/collections/${encodeURIComponent(page.collection.id)}`;
  const collectionAddress = layout ? `${collectionHref}?layout=${layout}` : collectionHref;
  const point = 'member' in page ? page.member : undefined;
  const anchorId = 'anchorMemberId' in page ? page.anchorMemberId : undefined;
  const target = point && readingTarget(point.note);
  const currentHref = point && collectionSharedMemberAddress(collectionAddress, point.id);
  const members = useMemo(() => ('members' in page ? page.members : [page.member]), [page]);
  const anchor = members.findIndex((member) => member.id === anchorId);
  // A context is bounded. A missing neighbor says nothing about the rest of the guide.
  function adjacent(index: number) {
    const member = members[index];
    return member && collectionSharedMemberAddress(collectionAddress, member.id);
  }
  const previous = anchor >= 0 && adjacent(anchor - 1);
  const next = anchor >= 0 && adjacent(anchor + 1);
  const copy = (href: string) => navigator.clipboard.writeText(new URL(href, window.location.origin).href);
  const surface = useRef<HTMLDivElement>(null);
  usePublicCollectionRestore(surface);

  useEffect(() => {
    const container = surface.current;
    if (!anchorId || !container) return;
    const row = container.ownerDocument.getElementById(`collection-member-${anchorId}`);
    if (!row || !container.contains(row)) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }, [anchorId, page]);

  return (
    <div ref={surface} className="mx-auto w-full max-w-4xl min-w-0 space-y-3" data-collection-shared-member>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="min-w-0 text-lg font-semibold wrap-anywhere">
          <a href={collectionAddress} className="flex items-center gap-2 hover:underline focus-visible:underline">
            <LibraryBig aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            {page.collection.title}
          </a>
        </h1>
        {currentHref && <CollectionContextLink entryHref={currentHref} />}
      </div>
      {anchorId && (
        <nav
          aria-label={m.library_collection_members()}
          className="flex min-w-0 flex-wrap items-center gap-x-3 border-y py-1 text-sm"
        >
          {previous && (
            <a href={previous} className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}>
              <ArrowLeft aria-hidden className="rtl:rotate-180" />
              {m.collection_lists_previous()}
            </a>
          )}
          {next && (
            <a href={next} className={buttonVariants({ variant: 'ghost', className: 'ui-control ms-auto' })}>
              {m.collection_lists_next()}
              <ArrowRight aria-hidden className="rtl:rotate-180" />
            </a>
          )}
          {!previous && !next && (
            <a
              href={collectionAddress}
              className="ui-control inline-flex items-center py-1 text-muted-foreground underline underline-offset-4"
            >
              {m.collection_lists_available()}
            </a>
          )}
        </nav>
      )}
      <h2 className="sr-only">{m.library_collection_members()}</h2>
      <CollectionReadMembers
        key={point ? `point:${point.id}` : `context:${anchorId}`}
        members={members}
        {...(layout ? { layout } : {})}
        exactOccurrence={members.length === 1}
        clubEntry={!!point && !!currentHref}
        currentHref={currentHref}
        {...(anchorId
          ? {
              positionScope: null,
              memberReturnHref: (member: { id: string }) => collectionSharedMemberAddress(collectionAddress, member.id),
            }
          : {})}
        returnSource={page}
        shareMembers={{ pageHref: collectionAddress, copy }}
        onCopy={copyCollectionMemberReference}
      />
      {point && target && currentHref && (
        <div
          key={currentHref}
          className="grid min-w-0 gap-4 border-t pt-3 md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-8"
        >
          <div className="min-w-0 space-y-3">
            {'member' in page && <SessionPreparation page={page} target={target} href={currentHref} />}
            {'member' in page && target.discussion && (
              <ChapterDiscussion page={page} target={target} href={currentHref} />
            )}
          </div>
          <div className="min-w-0 space-y-2 md:border-s md:ps-6">
            {target.challenge ? (
              <ChallengeOffer selection={{ ...target.challenge, collectionId: page.collection.id, anchor: point.id }} />
            ) : (
              <MyChallenges collectionId={page.collection.id} />
            )}
            <ReadingDownload
              collectionId={page.collection.id}
              memberId={point.id}
              href={currentHref}
              title={memberTitle(point)}
              day={target.day}
              chapter={target.chapter}
            />
            <ReadingCalendar collectionId={page.collection.id} pageHref={collectionAddress} />
          </div>
        </div>
      )}
    </div>
  );
}
