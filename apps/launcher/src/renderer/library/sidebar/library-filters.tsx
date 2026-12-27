import {
  type Instance,
  libraryLimits,
  minecraftLoaderNames,
  visualNovelJournalLabels,
  type LibraryFilter,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ChevronDown, ListFilter, Search, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { hasFilter, installationLabels, kinds, type Grouping } from '../model/library-model';

type Selection = { instances: readonly Instance[]; filter: LibraryFilter; change: (value: LibraryFilter) => void };

const groups: Record<Grouping, string> = { collection: 'Collection', kind: 'Game type', alphabetical: 'No grouping' };
const setup = { installed: 'Installed', unprepared: 'Needs installation' };
const history = { played: 'Played', unplayed: 'Unplayed' };

function CheckOptions<Key extends string>({
  title,
  labels,
  maximum,
  value = [],
  change,
}: {
  title: string;
  labels: Record<Key, string>;
  maximum?: number;
  value?: Key[] | undefined;
  change: (next: Key[] | undefined) => void;
}) {
  return (
    <fieldset className="check-options">
      <legend>{title}</legend>
      {(Object.keys(labels) as Key[]).map((key) => (
        <label key={key}>
          <Checkbox
            disabled={maximum !== undefined && value.length >= maximum && !value.includes(key)}
            checked={value.includes(key)}
            onCheckedChange={(checked) => {
              const next = checked ? [...value, key] : value.filter((item) => item !== key);
              change(next.length ? next : undefined);
            }}
          />
          <bdi className="min-w-0 wrap-anywhere">{labels[key]}</bdi>
        </label>
      ))}
    </fieldset>
  );
}

export function FilterFields({ instances, filter, change, full = false }: { full?: boolean } & Selection) {
  return (
    <>
      {full && (
        <Input
          aria-label="Match title or version"
          type="search"
          maxLength={libraryLimits.query}
          placeholder="Title, type or version"
          value={filter.query ?? ''}
          onChange={(event) => change({ ...filter, query: event.currentTarget.value })}
        />
      )}
      <div className="filter-options">
        <div className="grid content-start gap-4">
          <CheckOptions
            title="Installation"
            labels={setup}
            value={filter.setup}
            change={(setup) => change({ ...filter, setup })}
          />
          <CheckOptions
            title="Installed from"
            labels={installationLabels(instances, filter.installPlatforms)}
            maximum={libraryLimits.installPlatforms}
            value={filter.installPlatforms}
            change={(installPlatforms) => change({ ...filter, installPlatforms })}
          />
        </div>
        <div className="grid content-start gap-4">
          <CheckOptions
            title="Play history"
            labels={history}
            value={filter.history}
            change={(history) => change({ ...filter, history })}
          />
          <CheckOptions
            title="Reading status"
            labels={visualNovelJournalLabels}
            value={filter.reading}
            change={(reading) => change({ ...filter, reading })}
          />
        </div>
        <CheckOptions
          title="Minecraft loader"
          labels={minecraftLoaderNames}
          value={filter.loaders}
          change={(loaders) => change({ ...filter, loaders })}
        />
        <div className="grid content-start gap-4">
          {full && (
            <CheckOptions
              title="Game type"
              labels={kinds}
              value={filter.kinds}
              change={(kinds) => change({ ...filter, kinds })}
            />
          )}
          <fieldset className="check-options">
            <legend>Library</legend>
            {(
              [
                ['favorite', 'Favorites', 'Not a favorite'],
                ['linked', 'Linked to REZICS', 'No REZICS link'],
                ['openSource', 'Open-source release', 'Other releases'],
              ] as const
            ).map(([key, label, negative]) => (
              <div key={key} className="grid gap-2">
                <label>
                  <Checkbox
                    checked={filter[key] === true}
                    onCheckedChange={(value) => change({ ...filter, [key]: value || undefined })}
                  />
                  {label}
                </label>
                {(full || filter[key] === false) && (
                  <label>
                    <Checkbox
                      checked={filter[key] === false}
                      onCheckedChange={(value) => change({ ...filter, [key]: value ? false : undefined })}
                    />
                    {negative}
                  </label>
                )}
              </div>
            ))}
          </fieldset>
        </div>
      </div>
    </>
  );
}

export function LibraryFilters({
  hasTools,
  instances,
  filter,
  change,
  grouping,
  setGrouping,
  save,
  matches,
}: Selection & {
  hasTools: boolean;
  grouping: Grouping;
  setGrouping: (value: Grouping) => void;
  save: () => void;
  matches: number;
}) {
  const [open, setOpen] = useState(false);
  const selected = filter.kinds ?? [];
  const active = hasFilter(filter);
  const filterLabel = hasTools ? 'Game filters' : 'Library filters';
  return (
    <div className="rail-tools">
      <Popover>
        <PopoverTrigger render={<Button variant="ghost" className="rail-types" aria-label="Game types and grouping" />}>
          <ListFilter aria-hidden="true" />
          <span>
            {!selected.length || selected.length === 3
              ? 'All game types'
              : selected.length === 1
                ? kinds[selected[0]!]
                : '2 game types'}
          </span>
          <ChevronDown aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="start" className="rail-popup w-60">
          <PopoverTitle>List options</PopoverTitle>
          <CheckOptions
            title="Include game types"
            labels={kinds}
            value={filter.kinds}
            change={(kinds) => change({ ...filter, kinds })}
          />
          <fieldset className="check-options">
            <legend>Group by</legend>
            <RadioGroup value={grouping} onValueChange={(value) => setGrouping(value as Grouping)}>
              {(Object.keys(groups) as Grouping[]).map((key) => (
                <label key={key}>
                  <RadioGroupItem value={key} />
                  {groups[key]}
                </label>
              ))}
            </RadioGroup>
          </fieldset>
          {selected.length > 0 && (
            <Button size="sm" variant="outline" onClick={() => change({ ...filter, kinds: undefined })}>
              Show all types
            </Button>
          )}
        </PopoverContent>
      </Popover>
      <div className="rail-search">
        <label className="installed-search">
          <Search aria-hidden="true" />
          <span className="sr-only">{hasTools ? 'Search workspace' : 'Search installed games'}</span>
          <Input
            id="library-search"
            name="installedQuery"
            type="search"
            value={filter.query ?? ''}
            maxLength={libraryLimits.query}
            placeholder={hasTools ? 'Search workspace' : 'Search games'}
            onChange={(event) => change({ ...filter, query: event.currentTarget.value })}
          />
        </label>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={
              <Button
                data-applied={active}
                variant="ghost"
                size="icon-sm"
                aria-label={filterLabel}
                title={filterLabel}
              />
            }
          >
            <SlidersHorizontal aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="start" className="rail-popup library-filters">
            <PopoverTitle>{filterLabel}</PopoverTitle>
            <FilterFields instances={instances} filter={filter} change={change} />
            <div className="filter-result">
              <span role="status">
                {matches} {matches === 1 ? 'match' : 'matches'}
              </span>
              <Button variant="ghost" size="sm" disabled={!active} onClick={() => change({})}>
                Clear all
              </Button>
              <Button
                size="sm"
                disabled={!active}
                onClick={() => {
                  setOpen(false);
                  save();
                }}
              >
                Save dynamic collection
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {active && (
        <Button size="sm" variant="ghost" className="rail-clear" onClick={() => change({})}>
          {!hasTools && (
            <span>
              {matches} {matches === 1 ? 'game' : 'games'}
            </span>
          )}
          Clear filters <X aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}
