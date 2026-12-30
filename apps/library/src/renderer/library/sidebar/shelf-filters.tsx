import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChoiceField } from '@rezics/ui/choice-field';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { ListFilter } from 'lucide-react';
import type { ResourceShelf } from '../../resources';
import { ResourceIcon, typeOptions } from '../../resources/shared';
import { resourceSource } from '../shelf/resource-shortcuts';
import type { LibraryState } from '../model/library-state';
import { deviceLabels, resourceCardId, type DeviceFilter } from '../model/shelf';

const deviceOptions = typeOptions(deviceLabels);

export function ShelfFilters({ library, saved }: { library: LibraryState; saved: ResourceShelf }) {
  const applied = (!saved.identifying && library.device !== 'all') || saved.filters.length > 0;
  return (
    <details className="shelf-filters">
      <NativeDisclosureSummary data-applied={applied}>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <ListFilter aria-hidden="true" />
          Filter items
        </span>
      </NativeDisclosureSummary>
      {saved.controls}
      {!saved.identifying && (
        <ChoiceField<DeviceFilter>
          className="resource-filter"
          aria-label="Device status"
          value={library.device}
          items={deviceOptions}
          onValueChange={library.setDevice}
        />
      )}
    </details>
  );
}

export function ResourceMatches({ rows, open }: Pick<ResourceShelf, 'rows' | 'open'>) {
  if (!rows.length) return null;
  return (
    <section className="app-shortcuts">
      <h2>Saved items</h2>
      {rows.slice(0, 8).map(({ ref, item }) => (
        <LibraryRailItem
          key={resourceCardId(ref)}
          label={<bdi>{item.name}</bdi>}
          thumbnail={<ResourceIcon kind={item.kind} />}
          detail={item.targets.find((t) => t.id === ref.targetId)?.name ?? resourceSource(ref)}
          render={(content) => (
            <button
              id={'rail-' + resourceCardId(ref)}
              type="button"
              onClick={(event) => open(ref, event.currentTarget)}
            >
              {content}
            </button>
          )}
        />
      ))}
    </section>
  );
}
