import type { ComponentProps } from 'react';
import { LibraryNavigation } from './library-nav';
import { LibrarySections } from './sections';

export function CollectionSections({
  id,
  directoryHref,
  ...sources
}: {
  id?: string;
} & Pick<
  ComponentProps<typeof LibraryNavigation>,
  'directoryHref' | 'pins' | 'collections' | 'comparisons' | 'collectionsState' | 'showCollectionsNotice'
>) {
  return (
    <div className="mx-auto mb-3 flex w-full min-w-0 max-w-6xl items-center gap-2 border-b">
      <LibraryNavigation
        current={id ? { collectionId: id } : 'collections'}
        workspace
        besideTitle
        currentHref={id ? undefined : directoryHref}
        directoryHref={directoryHref}
        {...sources}
      />
      <LibrarySections active="collections" currentHref={directoryHref} />
    </div>
  );
}
