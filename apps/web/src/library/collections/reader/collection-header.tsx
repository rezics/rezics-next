import { CollectionAboutPost } from '../../../about-post';
import { DocumentBody } from '../../../document-body';
import { documentExcerpt } from '../../../features/pages/document-excerpt';
import { SubjectPassage } from '../../../features/pages/subject-passage';
import type { CollectionIntroduction } from '../collection-introduction';
import { capabilityLabels } from '../collection-capabilities';
import { collectionItemCount } from '../../../shell/collection-item-count';
import type { ReactNode, Ref } from 'react';
import { Cover } from '@rezics/ui/cover';
import { MetaLine } from '@rezics/ui/meta-line';
import { ActivityTime } from '@rezics/ui/relative-time';
import { SubjectPageCover } from '../../../features/pages/subject-page-cover';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageHeading } from '../../../shell/page-heading';
import { defaultReader } from '../../../subject/reader';
import { AccountRef, type AccountReference } from '../../account-ref';
import { CollectionDescriptionReader } from './collection-description-reader';
import {
  collectionMemberRatio,
  type CollectionListPresentations,
  type CollectionPresentationData,
} from '../collection-presentation';
import { visibilityLabel } from '../editor/collection-visibility-field';
import type { CollectionMember, CollectionVisibility } from '../../reads';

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
  introduction,
  curator,
  curatorHref,
  headingRef,
  memberCount,
  previews,
  kindLabel,
  visibility,
  updatedAt,
  attribution,
  designation,
  actions,
  more,
  children,
}: {
  collection: CollectionHeaderIdentity;
  description: string | null;
  introduction?: CollectionIntroduction | undefined;
  curator?: AccountReference | null;
  curatorHref?: string | undefined;
  headingRef?: Ref<HTMLHeadingElement>;
  kindLabel?: string | undefined;
  previews?: readonly Pick<CollectionMember, 'subject'>[] | undefined;
  memberCount?: number | null | undefined;
  visibility?: CollectionVisibility | null | undefined;
  updatedAt?: string;
  attribution?: ReactNode;
  designation?: ReactNode;
  actions: ReactNode;
  more?: ReactNode;
  children?: ReactNode;
}) {
  const { id, title, presentationKind, cover, coverSource, typeRatios, listPresentations } = collection;
  const album = collection.capabilities?.includes('album');
  const ratio = album
    ? '1:1'
    : collectionMemberRatio(presentationKind ? { type: presentationKind } : null, typeRatios, listPresentations);
  // Only member-derived artwork can be accompanied by other covers from this admitted opening page.
  const companions: NonNullable<CollectionMember['subject']>[] = [];
  if (!album && coverSource === 'member' && cover && !('withheld' in cover)) {
    const seen = new Set([cover.media]);
    for (const { subject } of previews ?? []) {
      if (!subject?.cover || subject.cover.withheld || seen.has(subject.cover.media)) continue;
      seen.add(subject.cover.media);
      companions.push(subject);
      if (companions.length === 2) break;
    }
  }
  return (
    <header
      data-slot="collection-hero"
      className={`grid min-w-0 items-start gap-x-4 gap-y-2 py-1 sm:gap-x-7 sm:gap-y-3 sm:py-3 ${cover ? 'grid-cols-[auto_minmax(0,1fr)]' : 'grid-cols-1'}`}
    >
      {cover && (
        <div
          className={`relative isolate w-16 shrink-0 sm:row-span-3 sm:w-28 ${companions.length ? 'me-5 mt-2 sm:me-14' : ''}`}
          data-collection-cover-source={coverSource}
        >
          {companions.map((subject, index) => (
            <div
              key={subject.id}
              aria-hidden
              inert
              className={
                index === 0
                  ? 'absolute inset-x-0 top-0 -z-10 translate-x-2 rotate-6 rtl:-translate-x-2 rtl:-rotate-6 sm:translate-x-5 sm:rtl:-translate-x-5'
                  : 'absolute inset-x-0 top-0 -z-20 translate-x-4 rotate-12 rtl:-translate-x-4 rtl:-rotate-12 sm:translate-x-10 sm:rtl:-translate-x-10'
              }
            >
              <Cover
                subject={{ id: subject.id, title: '', types: [subject.type] }}
                cover={subject.cover}
                src={coverSrc}
                size="fill"
                decorative
                ratio={ratio}
              />
            </div>
          ))}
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
            ratio={ratio}
          />
        </div>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex min-w-0 items-center justify-between gap-1">
          <MetaLine
            className="min-w-0 text-sm text-muted-foreground wrap-anywhere"
            items={[
              <span className="font-medium text-foreground">
                {collection.capabilities?.length
                  ? capabilityLabels(collection.capabilities)
                  : m.library_collection_identity()}
              </span>,
              memberCount == null ? null : collectionItemCount(memberCount),
              kindLabel,
            ]}
          />
          {more}
        </div>
        <PageHeading
          ref={headingRef}
          tabIndex={headingRef ? -1 : undefined}
          className="min-w-0 max-w-3xl text-2xl leading-tight sm:text-3xl lg:text-4xl"
        >
          {title}
        </PageHeading>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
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
          {visibility || updatedAt ? (
            <MetaLine
              className="block text-sm leading-5 text-muted-foreground"
              items={[
                visibility ? <span data-visibility={visibility}>{visibilityLabel(visibility)}</span> : null,
                updatedAt ? (
                  <span>
                    {m.library_collection_updated()} <ActivityTime value={updatedAt} locale={getLocale()} inspect />
                  </span>
                ) : null,
              ]}
            />
          ) : null}
        </div>
        {designation}
      </div>
      {description || introduction?.description || attribution ? (
        <div className={`col-span-full min-w-0 max-w-prose space-y-2 ${cover ? 'sm:col-start-2' : ''}`}>
          {description ? (
            <CollectionDescriptionReader
              className="[&_p]:text-foreground sm:[&_p]:text-base"
              description={description}
            />
          ) : null}
          {introduction?.description && (
            <SubjectPassage
              key={id}
              excerpt={documentExcerpt(introduction.description)}
              language={undefined}
              locale={getLocale()}
            >
              <DocumentBody document={introduction.description} labels={{ revealSpoiler: m.thread_reveal_spoiler() }} />
            </SubjectPassage>
          )}
          {attribution}
        </div>
      ) : null}
      {actions ? (
        <div
          data-slot="collection-actions"
          className={`col-span-full flex min-w-0 flex-wrap items-center gap-2 empty:hidden ${cover ? 'sm:col-start-2' : ''}`}
        >
          {actions}
        </div>
      ) : null}
      {introduction?.about && (
        <div className="col-span-full min-w-0 empty:hidden">
          <CollectionAboutPost id={id} title={m.subject_about_article({ title })} article={introduction.about} />
        </div>
      )}
      {children ? <div className="col-span-full min-w-0 space-y-3">{children}</div> : null}
    </header>
  );
}
