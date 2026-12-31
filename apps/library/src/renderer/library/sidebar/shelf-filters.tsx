import { ChoiceField } from '@rezics/ui/choice-field';
import { LibraryRailItem } from '@rezics/ui/library-rail';
import { Button } from '@rezics/ui/shadcn/button';
import type { ResourceShelf } from '../../resources';
import { ResourceIcon, typeOptions } from '../../resources/shared';
import { resourceSource } from '../shelf/resource-shortcuts';
import type { LibraryState } from '../model/library-state';
import { deviceLabels, resourceCardId, type DeviceFilter } from '../model/shelf';

const deviceOptions = typeOptions(deviceLabels);

export type ItemFilters = ReturnType<typeof itemFilters>;

export function clearItemFilters(library: LibraryState, saved: ResourceShelf) {
  if (!saved.identifying && library.device !== 'all') library.setDevice('all');
  if (saved.filters.length) saved.clearFilters();
}

export function itemFilters(library: LibraryState, saved: ResourceShelf) {
  const count = saved.filters.length + Number(!saved.identifying && library.device !== 'all');
  return {
    count,
    identifying: saved.identifying,
    controls: (
      <div className="shelf-filters">
        {saved.controls}
        {!saved.identifying && (
          <ChoiceField<DeviceFilter>
            label="Device status"
            value={library.device}
            items={deviceOptions}
            onValueChange={library.setDevice}
          />
        )}
        <Button
          className="ui-control-sm justify-self-end"
          variant="ghost"
          size="sm"
          disabled={!count}
          onClick={() => clearItemFilters(library, saved)}
        >
          Clear item filters
        </Button>
      </div>
    ),
  };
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
