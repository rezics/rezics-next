import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useRouter } from '@tanstack/react-router';
import {
  ArrowRight,
  AudioLines,
  Brush,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Layers,
  LayoutDashboard,
  Lightbulb,
} from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { AssetCards, AssetShelf } from '../assets/cards';
import { AssetShortcuts, AssetSpotlight } from '../assets/spotlight';
import { assetMark } from '../assets/navigation';
import type { AssetVisit } from './asset-visit';
import type { AssetWindow } from './asset-browser';

type Source = { visit: AssetVisit; catalogue: AssetWindow };
export function AssetSets({ visit }: { visit: AssetVisit }) {
  return (
    <div className="@container/sets">
      <ul className="grid gap-4 @xl/sets:grid-cols-3">
        {visit.data.sets.map((set) => {
          const id = 'entry-set-' + set.id;
          return (
            <li key={set.id} className="min-w-0">
              <a href={visit.link('sets/' + set.id, id)} id={id} className="group grid gap-1">
                <img loading="lazy" alt="" src={set.art} className="mb-1 aspect-[2.2] w-full rounded-lg object-cover" />
                <h3 className="font-semibold group-hover:underline">
                  {set.title} <span className="text-sm font-normal text-muted-foreground">· {set.assets.length}</span>
                </h3>
                <p className="text-sm text-pretty text-muted-foreground">{set.summary}</p>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function AssetCreators({ visit, catalogue, compact = false }: Source & { compact?: boolean }) {
  const { data } = visit;
  const selection = compact ? data.creators.slice(0, 6) : data.creators;
  return (
    <div className="@container/creators">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-6 @xl/creators:grid-cols-3">
        {selection.map((creator) => {
          const id = 'entry-creator-' + creator.id;
          const samples = data.assets.filter((work) => work.creatorId === creator.id).slice(0, 3);
          return (
            <li key={id} className="min-w-0">
              <a href={visit.creatorHref(creator.id, id)} id={id} className="group grid gap-2">
                <div className="grid aspect-[2.4] grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 overflow-hidden rounded-lg">
                  {samples.map((work) => (
                    <img
                      key={work.id}
                      loading="lazy"
                      src={work.art}
                      alt=""
                      className="size-full object-cover first:row-span-2"
                    />
                  ))}
                </div>
                <h3 className="text-sm font-semibold wrap-anywhere group-hover:underline">
                  {creator.label}
                  <span className="ms-2 text-xs font-normal text-muted-foreground tabular-nums">
                    {catalogue.authors.get(creator.id)}
                  </span>
                </h3>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Spotlight({ visit }: { visit: AssetVisit }) {
  const { data, zh, home } = visit;
  const router = useRouter();
  const index = Math.max(
    0,
    data.sets.findIndex((set) => set.id === home.get('feature')),
  );
  const item = data.sets[index]!;
  const slides = data.sets.map(({ id }) => {
    const next = new URLSearchParams(home);
    next.set('feature', id);
    return visit.href('', next);
  });
  const focus = 'entry-feature-' + item.id;
  return (
    <AssetSpotlight
      feature={{
        title: item.title,
        summary: item.summary,
        focus,
        caption: zh ? '编辑专题 · ' + item.assets.length + ' 件素材' : 'Collection · ' + item.assets.length + ' assets',
        href: visit.link('sets/' + item.id, focus),
        action: zh ? '浏览专题' : 'Explore collection',
        image: <img alt="" fetchPriority="high" src={item.art} />,
      }}
      pages={slides.length}
      index={index}
      select={(next) =>
        void router.navigate({ href: slides[next]!, resetScroll: false, hashScrollIntoView: false, replace: true })
      }
    />
  );
}

function DiscoveryShelf({ visit, catalogue }: Source) {
  const { home, data, zh } = visit;
  const router = useRouter();
  const choices = [
    { id: 'picks', label: zh ? '编辑精选' : 'Staff picks', items: data.picks },
    { id: 'new', label: zh ? '最新发布' : 'New', items: catalogue.latest },
    { id: 'updated', label: zh ? m.zone_asset_recent() : 'Updated', items: catalogue.updated },
  ];
  const active = choices.find((x) => x.id === home.get('tab')) ?? choices[0]!;
  const size = 6;
  const pages = Math.ceil(Math.min(active.items.length, 30) / size);
  const page = Math.min(Number(home.get('shelf') ?? 1), pages);
  function change(id: string, number = 1) {
    const next = new URLSearchParams(home);
    next.set('tab', id);
    if (number === 1) next.delete('shelf');
    else next.set('shelf', String(number));
    void router.navigate({ href: visit.href('', next), resetScroll: false, hashScrollIntoView: false });
  }
  const entries = active.items.slice((page - 1) * size, page * size);
  const more = 'entry-more-' + active.id;
  return (
    <Tabs
      value={active.id}
      onValueChange={(value) => {
        if (typeof value === 'string') change(value);
      }}
      className="min-w-0 gap-4"
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 border-b">
        <TabsList
          variant="line"
          className="max-w-full flex-wrap justify-start gap-x-3 rounded-none px-0 group-data-horizontal/tabs:h-auto sm:gap-x-5"
          aria-label={m.zone_asset_discover()}
        >
          {choices.map((choice) => (
            <TabsTrigger
              key={choice.id}
              value={choice.id}
              className="ui-touch-target h-auto min-h-10 flex-none px-0 text-sm font-semibold whitespace-normal"
            >
              {choice.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <div role="group" aria-label={active.label} className="ms-auto flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={page === 1}
            aria-label={m.collection_discovery_previous()}
            onClick={() => change(active.id, page - 1)}
          >
            <ChevronLeft aria-hidden />
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            {page} / {pages}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={page === pages}
            aria-label={m.collection_discovery_next()}
            onClick={() => change(active.id, page + 1)}
          >
            <ChevronRight aria-hidden />
          </Button>
        </div>
      </div>
      <TabsContent value={active.id} className="space-y-4">
        <AssetCards tiles={entries.map((work) => catalogue.tile(work, 'rank'))} />
        <a
          href={visit.link('catalogue', more, new URLSearchParams({ sort: active.id }))}
          id={more}
          className="ui-touch-target ms-auto flex w-fit items-center gap-1 text-sm font-medium hover:underline"
        >
          {m.zone_asset_all()}
          <ArrowRight aria-hidden className="size-4" />
        </a>
      </TabsContent>
    </Tabs>
  );
}

function CategoryShelf({ visit, catalogue }: Source) {
  const router = useRouter();
  const choices = visit.data.categories.filter((item) => !item.parent);
  const entry = choices.find((item) => item.id === visit.home.get('lane')) ?? choices[1]!;
  const works = visit.data.assets.filter((item) => item.intents.includes(entry.id));
  const Mark = assetMark(entry.id);
  return (
    <section className="space-y-3" aria-label={m.zone_asset_categories()}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Mark aria-hidden className="size-5" />
          {m.zone_asset_categories()}
        </h2>
        <ChoiceField
          aria-label={m.zone_asset_categories()}
          className="w-auto"
          items={choices.map(({ id, label }) => ({ label, value: id }))}
          value={entry.id}
          onValueChange={(id) => {
            const next = new URLSearchParams(visit.home);
            next.set('lane', id);
            void router.navigate({ href: visit.href('', next), resetScroll: false, hashScrollIntoView: false });
          }}
        />
      </div>
      <AssetCards tiles={works.slice(0, 6).map((work) => catalogue.tile(work, 'category'))} />
      <a
        id="entry-lane"
        href={visit.link('catalogue', 'entry-lane', new URLSearchParams({ category: entry.id }))}
        className="ui-touch-target ms-auto flex w-fit items-center gap-1 text-sm font-medium hover:underline"
      >
        {m.zone_asset_open({ name: entry.label })} · {works.length}
        <ArrowRight aria-hidden className="size-4" />
      </a>
    </section>
  );
}

export function SampleAssetHome({ visit, catalogue }: Source) {
  const { data, zh } = visit;
  const tasks = [Layers, Lightbulb, AudioLines, Clapperboard, Brush, LayoutDashboard];
  const day = Math.floor(Date.now() / 86_400_000);
  const daily = catalogue.tile(data.daily[day % data.daily.length]!, 'daily');
  return (
    <div className="min-w-0 space-y-6">
      <h1 className="sr-only">{m.zone_assets()}</h1>
      <div className="space-y-4">
        <Spotlight visit={visit} />
        <AssetShortcuts
          items={data.tasks.map(({ id, label }, i) => ({
            id,
            label,
            icon: tasks[i]!,
            href: visit.link('tasks/' + id, 'entry-task-' + id),
          }))}
        />
      </div>
      <DiscoveryShelf visit={visit} catalogue={catalogue} />
      <section aria-label={zh ? '今日推荐' : 'Pick of the day'} className="@container/daily border-y py-4">
        <a id={daily.focus} href={daily.href} className="group flex items-center gap-3 @xl/daily:gap-5">
          <span className="hidden text-sm font-semibold text-primary @xl/daily:block">
            {zh ? '今日推荐' : 'Pick of the day'}
          </span>
          <img alt="" loading="lazy" src={daily.art} className="aspect-[1.45] w-24 shrink-0 rounded-lg object-cover" />
          <div className="min-w-0 flex-1">
            <span className="text-xs text-muted-foreground @xl/daily:hidden">
              {zh ? '今日推荐' : 'Pick of the day'}
            </span>
            <h2 className="text-base font-semibold group-hover:underline">{daily.title}</h2>
            <p className="line-clamp-2 text-sm text-muted-foreground">{daily.summary}</p>
          </div>
          <ChevronRight aria-hidden className="size-4 shrink-0" />
        </a>
      </section>
      <AssetShelf title={m.zone_asset_channels()}>
        <div className="flex flex-wrap gap-2">
          {catalogue.scope.channels.map((row) => (
            <a
              key={row.id}
              href={visit.link('catalogue', 'entry-channel-' + row.id, new URLSearchParams({ channel: row.id }))}
              id={'entry-channel-' + row.id}
              className="ui-touch-target inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              {row.label}
              <span className="text-xs text-muted-foreground tabular-nums">{row.count}</span>
            </a>
          ))}
        </div>
      </AssetShelf>
      <CategoryShelf visit={visit} catalogue={catalogue} />
      <AssetShelf title={zh ? '编辑专题' : 'Collections'} href={visit.link('sets', 'entry-sets')} id="entry-sets">
        <AssetSets visit={visit} />
      </AssetShelf>
      <AssetShelf title={m.zone_asset_creators()} href={visit.link('creators', 'entry-creators')} id="entry-creators">
        <AssetCreators visit={visit} catalogue={catalogue} compact />
      </AssetShelf>
      <AssetShelf title={zh ? '配套软件' : 'Software for your next project'} href={visit.zoneHref('software')}>
        <AssetShortcuts
          items={[
            {
              id: 'audio',
              label: zh ? '剪辑声音' : 'Edit audio',
              icon: AudioLines,
              href: visit.zoneHref('software', 'tasks/edit-audio'),
            },
            {
              id: 'video',
              label: zh ? '录制与直播' : 'Record and stream',
              icon: Clapperboard,
              href: visit.zoneHref('software', 'tasks/record-and-stream'),
            },
            {
              id: 'organize',
              label: zh ? '整理文档' : 'Organize documents',
              icon: Layers,
              href: visit.zoneHref('software', 'tasks/organize-documents'),
            },
          ]}
        />
      </AssetShelf>
    </div>
  );
}
