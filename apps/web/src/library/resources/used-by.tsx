import type { LibraryRef } from '@rezics/library-contract';
import { ChevronDownIcon } from 'lucide-react';
import { useId, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { Browse, resourceKey, type Search } from './browse';
import { first, type Navigate } from './common';
import type { Access } from './operations';

// A bookmark for one mounted viewer, never a copy of the consumer or its components.
export type UsageBookmark = { repository: LibraryRef; selected: LibraryRef; search: Search };
export type UsageNavigation = {
  bookmark: UsageBookmark | undefined;
  remember: (bookmark: UsageBookmark | undefined) => void;
  navigate: Navigate;
};

export function UsedBy({
  access,
  repository,
  navigation,
}: {
  access: Access;
  repository: LibraryRef;
  navigation?: UsageNavigation;
}) {
  const id = useId();
  const bookmark = navigation?.bookmark;
  const [search, update] = useState<Search | undefined>(bookmark?.search);
  return (
    <section className="grid min-w-0 gap-2">
      <h3>
        <button
          type="button"
          aria-expanded={!!search}
          aria-controls={id}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-md px-2 text-start font-semibold hover:bg-muted"
          onClick={() => {
            if (bookmark) navigation?.remember(undefined);
            update(search ? undefined : first());
          }}
        >
          {m.library_resource_used_by()}
          <ChevronDownIcon aria-hidden className={search ? 'size-4 rotate-180' : 'size-4'} />
        </button>
      </h3>
      <div id={id} hidden={!search}>
        {search && (
          <Browse
            access={access}
            scope={repository.scope}
            repositoryId={repository.resourceId}
            search={search}
            update={update}
            returning={bookmark ? resourceKey(bookmark.selected) : null}
            navigate={
              navigation
                ? (to) => {
                    if (!access.current() || !to.ref) return;
                    navigation.remember({ repository, search, selected: to.ref });
                    navigation.navigate(to);
                  }
                : undefined
            }
          />
        )}
      </div>
    </section>
  );
}
