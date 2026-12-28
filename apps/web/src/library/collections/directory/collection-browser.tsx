import { capabilityLabels } from '../collection-capabilities';
import { resourceHref, resourceTitle } from '../../../shell/resource-href';
import { ResourceVisual } from '../collection-resource-visual';
import { collectionItemCount } from '../../../shell/collection-item-count';
import { RelativeTime } from '@rezics/ui/relative-time';
import { Cover } from '@rezics/ui/cover';
import { CoverCard } from '@rezics/ui/cover-card';
import { ContentItem } from '@rezics/ui/content-item';
import { ListRowControl } from '@rezics/ui/list-row';
import { compareCollectionTitles, type CollectionComparison } from '../collection-comparison';
import { ResourceIdentifier } from '../../../resource-identifier';
import { ViewPair } from '@rezics/ui/view-menu';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { useLinkProps } from '@tanstack/react-router';
import { ChevronRightIcon, EllipsisIcon, GalleryHorizontalEndIcon, ListIcon, LockKeyholeIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { displayLibraryTitle } from '../../title';
import { dynamicCollectionTitle } from '../reader/dynamic-collection';
import type { LibrarySubject } from '../../subject-summary';
import type { MineCollection, MineCollectionPreview } from './mine-collections';
import type { LibraryPinsRead } from '../../workspace/pins-read';
import { visibilityLabel } from '../editor/collection-visibility-field';
import { collectionMemberRatio } from '../collection-presentation';

export type CollectionBrowseLayout = 'rows' | 'previews';
export type CollectionPreviewData = MineCollectionPreview;
export type PinLabel = { title: string; detail?: string };

type DirectoryCollection = MineCollection & {
  comparison?: CollectionComparison | undefined;
};

export type CollectionBrowseRecord = DirectoryCollection & {
  preview: CollectionPreviewData;
  returnTo?: string;
};

export function browseCollectionTitle(
  collection: Pick<MineCollection, 'title' | 'builtinKind' | 'builtinLabels'>,
): string {
  if (collection.title !== null) return collection.title;
  return dynamicCollectionTitle(
    {
      builtinKind: collection.builtinKind ?? 'unknown',
      title: null,
      ...(collection.builtinLabels ? { builtinLabels: collection.builtinLabels } : {}),
    },
    getLocale(),
  );
}

export function distinguishCollections(
  rows: CollectionBrowseRecord[],
  navigation: readonly MineCollection[],
  pins: LibraryPinsRead,
) {
  // A pin can also appear in the current directory and its navigation window. Count that choice once.
  const choices = new Map(
    [...navigation, ...rows].map((row) => [
      row.id,
      { id: row.id, title: browseCollectionTitle(row), description: row.description, visibility: row.visibility },
    ]),
  );
  if (pins.state === 'loaded') {
    for (const { collectionId, target } of pins.pins) {
      if (!target) continue;
      const title = browseCollectionTitle({ ...target, title: target.title ?? null });
      const row = choices.get(collectionId);
      if (!row) {
        choices.set(collectionId, {
          id: collectionId,
          title,
          description: target.description ?? undefined,
          visibility: undefined,
        });
      } else if (row.title === title && !row.description && target.description) {
        row.description = target.description;
      }
    }
  }
  const comparisons = compareCollectionTitles([...choices.values()]);
  const pinLabels = new Map<string, PinLabel>();
  for (const { id, title, visibility } of choices.values()) {
    const note = comparisons.get(id)?.note;
    const detail = note && visibility ? visibilityLabel(visibility) + ' · ' + note : note;
    pinLabels.set(id, detail ? { title, detail } : { title });
  }
  return {
    collections: rows.map((row) => ({ ...row, comparison: comparisons.get(row.id) })),
    comparisons,
    pinLabels,
  };
}

function collectionHref(id: string): string {
  return `/${getLocale()}/collections/${encodeURIComponent(id)}`;
}

function CollectionCover({ collection, subject }: { collection: MineCollection; subject?: LibrarySubject | null }) {
  const title = browseCollectionTitle(collection);
  const album = collection.capabilities?.includes('album');
  if (collection.coverSource !== undefined || collection.cover) {
    return (
      <div className="min-w-0" data-collection-cover={collection.coverSource}>
        <Cover
          subject={{ id: collection.id, title, types: [] }}
          cover={collection.cover ?? null}
          size="fill"
          ratio={
            album
              ? '1:1'
              : collectionMemberRatio(collection.presentationKind ? { type: collection.presentationKind } : null)
          }
          src={coverSrc}
          decorative
        />
        {collection.coverSource === 'pending' ? (
          <p role="status" className="mt-1 text-xs text-muted-foreground">
            {m.library_collection_preview_preparing()}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <Cover
      subject={
        subject
          ? { id: subject.id, title: displayLibraryTitle(subject.label, getLocale()).text, types: subject.types }
          : { id: collection.id, title, types: [] }
      }
      cover={subject?.cover ?? null}
      size="fill"
      ratio={
        album
          ? '1:1'
          : collectionMemberRatio(
              subject ?? (collection.presentationKind ? { type: collection.presentationKind } : null),
            )
      }
      src={coverSrc}
      decorative
    />
  );
}

function CollectionFacts({
  collection,
  empty = false,
  directory = false,
}: {
  collection: DirectoryCollection;
  empty?: boolean;
  directory?: boolean;
}) {
  if (!collection.visibility && collection.memberCount === undefined && !collection.capabilities?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      {collection.visibility === 'private' ? (
        <span className="inline-flex items-center gap-1" data-collection-visibility="private">
          <LockKeyholeIcon aria-hidden="true" className="size-3.5" />
          {m.library_visibility_private()}
        </span>
      ) : collection.visibility ? (
        <span data-collection-visibility={collection.visibility}>{visibilityLabel(collection.visibility)}</span>
      ) : null}
      {collection.capabilities?.length ? <span>{capabilityLabels(collection.capabilities)}</span> : null}
      {collection.memberCount !== undefined ? (
        <span data-collection-member-count={collection.memberCount}>
          {empty ? m.library_collection_empty() : collectionItemCount(collection.memberCount)}
        </span>
      ) : null}
      {directory && collection.updatedAt && Number.isFinite(Date.parse(collection.updatedAt)) ? (
        <span>
          <span className="sr-only">{m.library_collection_updated()} </span>
          <RelativeTime value={collection.updatedAt} locale={getLocale()} />
        </span>
      ) : null}
      {directory &&
        collection.comparison &&
        (!collection.comparison.peers ? (
          <bdi className="basis-full text-foreground">{collection.comparison.note}</bdi>
        ) : (
          <ListRowControl>
            <ResourceIdentifier value={collection.id} peers={collection.comparison.peers} />
          </ListRowControl>
        ))}
    </div>
  );
}

function CopyMenu({ title, onCopy }: { title: string; onCopy: () => void | Promise<void> }) {
  return (
    <Menu
      title={`${m.library_collection_actions()}: ${title}`}
      trigger={
        <Button
          className="ui-touch-target"
          type="button"
          aria-label={`${m.library_collection_actions()}: ${title}`}
          variant="ghost"
          size="icon"
        >
          <EllipsisIcon aria-hidden="true" />
        </Button>
      }
      entries={[{ type: 'item', label: m.library_collection_copy(), onSelect: onCopy }]}
    />
  );
}

export function CollectionDirectoryRow({
  collection,
  destination,
  actions,
  signIn = false,
  directory = false,
  summary = true,
  headingLevel = 2,
}: {
  collection: DirectoryCollection;
  destination?: string | undefined;
  actions?: ReactNode;
  signIn?: boolean;
  directory?: boolean;
  summary?: boolean;
  headingLevel?: 2 | 3;
}) {
  const title = browseCollectionTitle(collection);
  const firstMember =
    collection.preview?.state === 'loaded'
      ? collection.preview.members.find((entry): entry is LibrarySubject => !('family' in entry))
      : undefined;
  return (
    <ContentItem
      title={title}
      {...(signIn
        ? { primaryLinkLabel: `${m.account_sign_in()} · ${title}` }
        : collection.comparison
          ? { primaryLinkLabel: collection.comparison.label }
          : {})}
      className="[&_[data-content-item-slot=trailing]]:pointer-events-none"
      headingLevel={headingLevel}
      {...(destination === undefined ? {} : { href: destination })}
      data-collection-row={collection.id}
      railPlacement={directory ? 'beside' : 'responsive'}
      visual={
        summary && (!directory || collection.cover || collection.coverSource === 'pending') ? (
          <div className={directory ? 'w-12 sm:w-16' : 'w-[72px] sm:w-24'}>
            <CollectionCover collection={collection} subject={firstMember ?? null} />
          </div>
        ) : null
      }
      metadata={summary ? <CollectionFacts directory={directory} collection={collection} /> : null}
      actions={actions}
      trailing={
        signIn ? (
          <span className="text-sm font-medium">{m.account_sign_in()}</span>
        ) : destination ? (
          <ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />
        ) : null
      }
    />
  );
}

function useCollectionDestination({ id, returnTo }: CollectionBrowseRecord) {
  return useLinkProps({
    to: '/collections/$id',
    params: { id },
    ...(returnTo ? { search: { returnTo } } : {}),
  }).href;
}

/** Resolve the ordinary browse destination and provide the applicable sign-in or open action. */
export function CollectionBrowseRow({
  collection,
  directory = false,
  readable = true,
  menu,
}: {
  collection: CollectionBrowseRecord;
  directory?: boolean;
  readable?: boolean;
  menu?: ReactNode;
}) {
  const href = useCollectionDestination(collection);
  const signInHref = `/${getLocale()}/auth/sign-in?return_to=${encodeURIComponent(collectionHref(collection.id))}`;
  return (
    <CollectionDirectoryRow
      collection={collection}
      destination={readable ? href : signInHref}
      actions={menu}
      signIn={!readable}
      directory={directory}
      summary={readable}
    />
  );
}

function PreviewStrip({ members }: { members: Extract<MineCollectionPreview, { state: 'loaded' }>['members'] }) {
  return (
    <ul className="grid min-w-0 grid-cols-[repeat(3,minmax(0,7rem))] gap-3">
      {members.slice(0, 3).map((subject, index) => {
        if ('family' in subject) {
          const href = resourceHref(getLocale(), subject);
          if (!href) return null;
          return (
            <li key={`${subject.family}:${subject.id}:${index}`} className="min-w-0">
              <a href={href} className="grid gap-1 text-sm font-medium hover:underline">
                <ResourceVisual resource={subject} />
                <bdi className="line-clamp-2 wrap-anywhere">{resourceTitle(subject)}</bdi>
              </a>
            </li>
          );
        }
        const title = displayLibraryTitle(subject.label, getLocale()).text;
        const href = subjectHref({ id: subject.id, label: title }, getLocale());
        return (
          <li key={`${subject.id}:${index}`} data-preview-subject={`${subject.id}:${index}`} className="min-w-0">
            <CoverCard
              density="small"
              title={title}
              href={href.href}
              cover={{
                subject: { id: subject.id, title, types: subject.types },
                cover: subject.cover,
                ratio: collectionMemberRatio(subject),
                src: coverSrc,
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}

/** A preview entry uses only the bounded members supplied by its producer; an absent batch stays explicitly unavailable. */
export function CollectionPreview({ collection, menu }: { collection: CollectionBrowseRecord; menu?: ReactNode }) {
  const title = browseCollectionTitle(collection);
  const members = collection.preview.state === 'loaded' ? collection.preview.members : [];
  const empty = collection.preview.state === 'loaded' && !members.length && collection.memberCount === 0;
  const href = useCollectionDestination(collection);
  return (
    <li data-collection-preview={collection.id} className="@container/preview min-w-0 py-3 sm:py-4">
      <div
        className={
          members.length ? 'grid min-w-0 gap-3 @min-[42rem]/preview:grid-cols-[minmax(0,1fr)_22rem]' : undefined
        }
      >
        <ContentItem
          as="div"
          title={title}
          {...(href !== undefined ? { href } : {})}
          {...(collection.comparison ? { primaryLinkLabel: collection.comparison.label } : {})}
          className="py-0 sm:py-0 [&_[data-content-item-slot=trailing]]:pointer-events-none"
          metadata={<CollectionFacts directory collection={collection} empty={empty} />}
          actions={menu}
          railPlacement="beside"
          trailing={<ChevronRightIcon aria-hidden="true" className="size-4 shrink-0" />}
          preview={
            empty || members.length ? null : collection.preview.state === 'loaded' &&
              collection.preview.emptyConfirmed ? (
              <p className="text-sm text-muted-foreground">{m.library_collection_preview_no_visible_members()}</p>
            ) : (
              <p role="status" data-preview-state={collection.preview.state} className="text-sm text-muted-foreground">
                {collection.preview.state === 'preparing'
                  ? m.library_collection_preview_preparing()
                  : m.library_collection_preview_unavailable()}
              </p>
            )
          }
        />
        {members.length > 0 && (
          <ListRowControl className="min-w-0">
            <PreviewStrip members={members} />
          </ListRowControl>
        )}
      </div>
    </li>
  );
}

export function CollectionViewPair({
  layout,
  onLayoutChange,
}: {
  layout: CollectionBrowseLayout;
  onLayoutChange: (layout: CollectionBrowseLayout) => void;
}) {
  const options = [
    { value: 'rows', label: m.library_layout_list(), icon: <ListIcon /> },
    { value: 'previews', label: m.library_collection_previews(), icon: <GalleryHorizontalEndIcon /> },
  ] as const;
  return <ViewPair label={m.library_layout()} value={layout} options={options} onValueChange={onLayoutChange} />;
}

export function CollectionBrowseList({
  collections,
  layout,
  readable = true,
  menuFor,
}: {
  collections: readonly CollectionBrowseRecord[];
  layout: CollectionBrowseLayout;
  readable?: boolean;
  menuFor?: (collection: CollectionBrowseRecord) => ReactNode;
}) {
  if (layout === 'previews' && readable)
    return (
      <ul className="min-w-0 divide-y divide-border" data-collection-browse="previews">
        {collections.map((collection) => (
          <CollectionPreview key={collection.id} collection={collection} menu={menuFor?.(collection)} />
        ))}
      </ul>
    );
  return (
    <ul className="min-w-0 divide-y divide-border" data-collection-browse="rows">
      {collections.map((collection) => (
        <CollectionBrowseRow
          key={collection.id}
          directory
          collection={collection}
          readable={readable}
          menu={menuFor?.(collection)}
        />
      ))}
    </ul>
  );
}

export function CollectionCopyMenu({ title, onCopy }: { title: string; onCopy: () => void | Promise<void> }) {
  return <CopyMenu title={title} onCopy={onCopy} />;
}
