import type { ComponentProps } from 'react';
import { BulkFilteredAdd } from '../../bulk-filtered-add-view';
import { FilteredLibraryRemovalControl } from '../../bulk-filtered-library-removal-view';
import { CollectionFilteredStatus } from '../../bulk-filtered-status-view';

/** The reader supplies its exact source window and live origin for each existing command. */
export function CollectionFilteredActions({
  page,
  address,
  removalBoundary,
  readReady,
  isCurrent,
  isRemovalCurrent = isCurrent,
}: {
  page: ComponentProps<typeof CollectionFilteredStatus>['page'];
  address: string;
  removalBoundary: string;
  readReady: boolean;
  isCurrent: () => boolean;
  isRemovalCurrent?: () => boolean;
}) {
  const source = { id: page.id, ...(page.filter === undefined ? {} : { filter: page.filter }) };
  const canTarget = readReady && page.filterStatus === undefined && !page.filterIgnored?.length;
  return (
    <>
      <CollectionFilteredStatus page={page} address={address} ready={readReady} isCurrent={isCurrent} />
      <BulkFilteredAdd
        sourceTitle={page.title}
        members={page.filteredMembers ?? page.members}
        source={source}
        address={address}
        disabled={!canTarget}
        isCurrent={isCurrent}
      />
      <FilteredLibraryRemovalControl
        source={source}
        boundary={removalBoundary}
        eligible={canTarget}
        isCurrent={isRemovalCurrent}
      />
    </>
  );
}
