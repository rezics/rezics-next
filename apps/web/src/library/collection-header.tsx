import { collectionItemCount } from '../shell/collection-item-count';
import type { ReactNode, Ref } from 'react';
import { MetaLine } from '@rezics/ui/meta-line';
import { RelativeTime } from '@rezics/ui/relative-time';
import { SubjectPageCover } from '../features/pages/subject-page-cover';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
import { defaultReader } from '../subject/reader';
import { AccountRef, type AccountReference } from './account-ref';
import { CollectionDescriptionReader } from './collection-description-reader';
import {
  collectionMemberRatio,
  type CollectionListPresentations,
  type CollectionPresentationData,
} from './collection-presentation';
import { visibilityLabel } from './collection-visibility-field';
import type { CollectionVisibility } from './reads';

type CollectionHeaderIdentity = CollectionPresentationData & {
  id: string;
  title: string;
  typeRatios?: Readonly<Record<string, string>>;
  listPresentations?: CollectionListPresentations;
};

/** Present the identity and admitted controls of the Collection being read. */
export function CollectionHeader({
  collection,
  description,
  curator,
  curatorHref,
  headingRef,
  memberCount,
  kindLabel,
  visibility,
  updatedAt,
  attribution,
  actions,
  more,
  children,
}: {
  collection: CollectionHeaderIdentity;
  description: string | null;
  curator?: AccountReference | null;
  curatorHref?: string | undefined;
  headingRef?: Ref<HTMLHeadingElement>;
  kindLabel?: string | undefined;
  memberCount?: number | null | undefined;
  visibility?: CollectionVisibility | null | undefined;
  updatedAt?: string;
  attribution?: ReactNode;
  actions: ReactNode;
  more?: ReactNode;
  children?: ReactNode;
}) {
  const { id, title, presentationKind, cover, coverSource, typeRatios, listPresentations } = collection;
  return (
    <header
      data-slot="collection-hero"
      className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-4 gap-y-3 py-2 sm:gap-x-6 sm:py-3"
    >
      <div className="w-16 shrink-0 sm:w-24 sm:row-span-3" data-collection-cover-source={coverSource}>
        <SubjectPageCover
          subject={{ id, title, types: [] }}
          cover={cover ?? null}
          size="fill"
          src={coverSrc}
          title={title}
          locale={getLocale()}
          suitability={defaultReader.suitability}
          labels={{ withheld: m.thread_cover_withheld(), reveal: m.thread_cover_reveal() }}
          via={m.thread_cover_via()}
          openLabel={m.subject_cover_open({ title })}
          closeLabel={m.subject_cover_close()}
          decorative
          ratio={collectionMemberRatio(
            presentationKind ? { type: presentationKind } : null,
            typeRatios,
            listPresentations,
          )}
        />
      </div>
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex min-w-0 items-start justify-between gap-1">
          <PageHeading
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className="min-w-0 max-w-3xl text-2xl leading-tight sm:text-3xl lg:text-4xl"
          >
            {title}
          </PageHeading>
          {more}
        </div>
        {curator?.displayName?.trim() || curator?.handle?.trim() ? (
          <div className="flex min-w-0 text-sm text-muted-foreground" data-collection-owner>
            {curatorHref ? (
              <a href={curatorHref} className="min-w-0 [overflow-wrap:anywhere] hover:text-foreground">
                <AccountRef account={curator} avatar />
              </a>
            ) : (
              <AccountRef account={curator} avatar />
            )}
          </div>
        ) : null}
        {memberCount != null || kindLabel || visibility || updatedAt ? (
          <MetaLine
            className="block text-sm leading-5 text-muted-foreground"
            items={[
              memberCount == null ? null : collectionItemCount(memberCount),
              kindLabel,
              visibility ? <span data-visibility={visibility}>{visibilityLabel(visibility)}</span> : null,
              updatedAt ? (
                <span>
                  {m.library_collection_updated()} <RelativeTime value={updatedAt} locale={getLocale()} />
                </span>
              ) : null,
            ]}
          />
        ) : null}
      </div>
      {description || attribution ? (
        <div className="col-span-full min-w-0 max-w-prose space-y-2 sm:col-start-2">
          {description ? <CollectionDescriptionReader description={description} /> : null}
          {attribution}
        </div>
      ) : null}
      {actions ? (
        <div
          data-slot="collection-actions"
          className="col-span-full flex min-w-0 flex-wrap items-center gap-2 empty:hidden sm:col-start-2"
        >
          {actions}
        </div>
      ) : null}
      {children ? <div className="col-span-full min-w-0 space-y-3">{children}</div> : null}
    </header>
  );
}
