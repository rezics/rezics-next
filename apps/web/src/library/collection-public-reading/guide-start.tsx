import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useMemo, useRef } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { collectionSharedMemberAddress } from '../../subject/collection-return';
import { subjectHref } from '../../subject/subject-href';
import { CollectionReadMembers } from '../collection-reading';
import { libraryTitleValue } from '../title';
import { pageText } from '../../features/pages/shared';
import type { SharedCollectionContext, SharedCollectionMember } from './guide-start-query';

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
  const currentHref = point && collectionSharedMemberAddress(collectionAddress, point.id);
  const contextHref =
    point &&
    `${collectionHref}/members/${encodeURIComponent(point.id)}?view=context${layout ? `&layout=${layout}` : ''}`;
  const members = useMemo(() => ('members' in page ? page.members : [page.member]), [page]);
  const copy = (href: string) => navigator.clipboard.writeText(new URL(href, window.location.origin).href);
  const surface = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = surface.current;
    if (!anchorId || !container) return;
    const row = container.ownerDocument.getElementById(`collection-member-${anchorId}`);
    if (!row || !container.contains(row)) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView?.({ block: 'nearest' });
  }, [anchorId, page]);

  useEffect(() => {
    // A restored document must repeat public admission before it shows the occurrence again.
    const hide = (event: PageTransitionEvent) => {
      if (event.persisted && surface.current) surface.current.hidden = true;
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', restore);
    return () => {
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', restore);
    };
  }, []);

  return (
    <div ref={surface} className="mx-auto w-full max-w-4xl min-w-0 space-y-5" data-collection-shared-member>
      <h1 className="text-2xl font-semibold wrap-anywhere">
        <a href={collectionAddress} className="hover:underline focus-visible:underline">
          {page.collection.title}
        </a>
      </h1>
      {contextHref && (
        <a
          href={contextHref}
          className={buttonVariants({
            variant: 'outline',
            className: 'h-auto min-h-9 max-w-full py-1.5 whitespace-normal text-left',
          })}
        >
          {m.collection_reading_find_in_collection()}
        </a>
      )}
      <h2 className="sr-only">{m.library_collection_members()}</h2>
      <CollectionReadMembers
        key={point ? `point:${point.id}` : `context:${anchorId}`}
        members={members}
        {...(layout ? { layout } : {})}
        exactOccurrence={Boolean(point)}
        currentHref={currentHref}
        {...(anchorId
          ? {
              positionScope: null,
              memberReturnHref: (member: { id: string }) => collectionSharedMemberAddress(collectionAddress, member.id),
            }
          : {})}
        returnSource={page}
        shareMembers={{ pageHref: collectionAddress, copy }}
        onCopy={(member) => {
          const subject = member.subject;
          if (!subject) throw new Error('The shared Subject is unavailable');
          const label = pageText(libraryTitleValue(subject.label), locale).text;
          return copy(subjectHref({ id: subject.id, label }, locale).href);
        }}
      />
    </div>
  );
}
