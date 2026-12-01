import type { ReactNode, Ref } from 'react';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { RelativeTime } from '@rezics/ui/relative-time';
import { coverSrc } from '../media/cover-src';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { PageHeading } from '../shell/page-heading';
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
  visibility,
  updatedAt,
  attribution,
  actions,
  children,
}: {
  collection: CollectionHeaderIdentity;
  description: string | null;
  curator?: AccountReference | null;
  curatorHref?: string | undefined;
  headingRef?: Ref<HTMLHeadingElement>;
  memberCount?: number | null | undefined;
  visibility?: CollectionVisibility | null | undefined;
  updatedAt?: string;
  attribution?: ReactNode;
  actions: ReactNode;
  children?: ReactNode;
}) {
  const { id, title, presentationKind, cover, coverSource, typeRatios, listPresentations } = collection;
  return (
    <header data-slot="collection-hero" className="min-w-0 space-y-3 py-4">
      <div className="flex min-w-0 items-start gap-3">
        <div className="w-16 shrink-0 sm:w-24" data-collection-cover-source={coverSource}>
          <Cover
            subject={{ id, title, types: [] }}
            cover={cover ?? null}
            size="fill"
            src={coverSrc}
            decorative
            ratio={collectionMemberRatio(
              presentationKind ? { type: presentationKind } : null,
              typeRatios,
              listPresentations,
            )}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <PageHeading
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className="text-2xl leading-tight sm:text-3xl"
          >
            {title}
          </PageHeading>
          {curator !== undefined ? (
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
        </div>
      </div>
      {memberCount != null || visibility || updatedAt ? (
        <MetaLine
          className="block text-sm leading-5 text-muted-foreground"
          items={[
            memberCount == null ? null : m.library_member_count({ count: memberCount }),
            visibility ? visibilityLabel(visibility) : null,
            updatedAt ? (
              <span>
                {m.library_collection_updated()} <RelativeTime value={updatedAt} locale={getLocale()} />
              </span>
            ) : null,
          ]}
        />
      ) : null}
      {description ? <CollectionDescriptionReader description={description} /> : null}
      {attribution}
      <div data-slot="collection-actions" className="flex min-w-0 flex-wrap items-center gap-2">
        {actions}
      </div>
      {children}
    </header>
  );
}
