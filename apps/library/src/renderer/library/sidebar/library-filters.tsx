import { useGameText } from '../../game-text';
import { libraryQueryLimit } from '@rezics/library-contract';
import {
  type Instance,
  libraryLimits,
  minecraftLoaderNames,
  visualNovelJournalLabels,
  type LibraryFilter,
} from '@rezics/launcher-contract';
import { FilterButton } from '@rezics/ui/filter-panel';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Search } from 'lucide-react';
import type { ItemFilters } from './shelf-filters';
import { gameFilterCount, hasFilter, installationLabels, kinds, type Grouping } from '../model/library-model';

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
            title="Game type"
            labels={kinds}
            value={filter.kinds}
            change={(kinds) => change({ ...filter, kinds })}
          />
          {!full && !!filter.kinds?.length && (
            <Button
              type="button"
              className="ui-control-sm"
              size="sm"
              variant="ghost"
              onClick={() => change({ ...filter, kinds: undefined })}
            >
              Show all types
            </Button>
          )}
          <CheckOptions
            title="Installation"
            labels={setup}
            value={filter.setup}
            change={(setup) => change({ ...filter, setup })}
          />
          <CheckOptions
            title="Play history"
            labels={history}
            value={filter.history}
            change={(history) => change({ ...filter, history })}
          />
        </div>
        <div className="grid content-start gap-4">
          <CheckOptions
            title="Reading status"
            labels={visualNovelJournalLabels}
            value={filter.reading}
            change={(reading) => change({ ...filter, reading })}
          />
          <CheckOptions
            title="Minecraft loader"
            labels={minecraftLoaderNames}
            value={filter.loaders}
            change={(loaders) => change({ ...filter, loaders })}
          />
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
        <CheckOptions
          title="Installed from"
          labels={installationLabels(instances, filter.installPlatforms)}
          maximum={libraryLimits.installPlatforms}
          value={filter.installPlatforms}
          change={(installPlatforms) => change({ ...filter, installPlatforms })}
        />
      </div>
    </>
  );
}

type GameFilters = Pick<Selection, 'instances'> & {
  mixed: boolean;
  grouping: Grouping;
  setGrouping: (value: Grouping) => void;
  save: () => void;
  matches: number;
};

function GameFilterPanel({
  games,
  filter,
  change,
  close,
}: Omit<Selection, 'instances'> & { games: GameFilters; close: () => void }) {
  return (
    <div className="grid min-w-0 gap-4">
      <fieldset className="check-options group-games">
        <legend>Group games by</legend>
        <RadioGroup value={games.grouping} onValueChange={(value) => games.setGrouping(value as Grouping)}>
          {(Object.keys(groups) as Grouping[]).map((key) => (
            <label key={key}>
              <RadioGroupItem value={key} />
              {groups[key]}
            </label>
          ))}
        </RadioGroup>
      </fieldset>
      <FilterFields instances={games.instances} filter={filter} change={change} />
      <div className="filter-result">
        <span role="status">
          {games.matches} {games.matches === 1 ? 'match' : 'matches'}
        </span>
        <Button
          className="ui-control-sm"
          variant="ghost"
          size="sm"
          disabled={!gameFilterCount(filter)}
          onClick={() => change({ query: filter.query })}
        >
          Clear game filters
        </Button>
        <Button
          size="sm"
          className="ui-control-sm"
          disabled={!hasFilter(filter)}
          onClick={() => {
            close();
            games.save();
          }}
        >
          Save dynamic collection
        </Button>
      </div>
    </div>
  );
}

export function LibrarySearch({
  filter,
  change,
  items,
  games: gameOptions,
  onSubmit,
}: Omit<Selection, 'instances'> & {
  items: ItemFilters | undefined;
  games?: GameFilters;
  onSubmit?: () => void;
}) {
  const t = useGameText();
  const games = items?.identifying ? undefined : gameOptions;
  const gameCount = games ? gameFilterCount(filter) : 0;
  const count = gameCount + (items?.count ?? 0);
  const title =
    games && !games.mixed
      ? t('Game filters', '游戏筛选', '遊戲篩選')
      : t('Library filters', '游戏库筛选', '遊戲庫篩選');
  const gameControls = (close: () => void) =>
    games && <GameFilterPanel games={games} filter={filter} change={change} close={close} />;
  return (
    <div className="rail-search">
      <label className="installed-search">
        <Search aria-hidden="true" />
        <span className="sr-only">{t('Search workspace', '搜索工作区', '搜尋工作區')}</span>
        <Input
          id="library-search"
          name="workspaceQuery"
          type="search"
          value={filter.query ?? ''}
          maxLength={libraryQueryLimit}
          placeholder={t('Search', '搜索', '搜尋')}
          onChange={(event) => change({ ...filter, query: event.currentTarget.value })}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSubmit?.();
          }}
        />
      </label>
      {(games || items) && (
        <Menu
          title={title}
          trigger={<FilterButton label={title} count={count ? count.toLocaleString() : undefined} />}
          content={(close) => (
            <div id="library-filters">
              {games && items ? (
                <Tabs defaultValue={gameCount || (!items.count && !games.mixed) ? 'games' : 'items'} className="gap-4">
                  <TabsList variant="line" aria-label="Filter scope">
                    <TabsTrigger className="ui-touch-target" value="items">
                      Items{items.count ? ' (' + items.count + ')' : ''}
                    </TabsTrigger>
                    <TabsTrigger className="ui-touch-target" value="games">
                      Games{gameCount ? ' (' + gameCount + ')' : ''}
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="items">{items.controls}</TabsContent>
                  <TabsContent value="games">{gameControls(close)}</TabsContent>
                </Tabs>
              ) : (
                (items?.controls ?? gameControls(close))
              )}
            </div>
          )}
        />
      )}
    </div>
  );
}
