import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown } from 'lucide-react';
import { useId, useState, type ChangeEvent, type ReactNode } from 'react';
import { AppShell } from '../../../shell/shell';
import type { DiscoveryHomeData, DiscoveryShelf } from '../../../zones/previews/discovery-home';
import type { SampleDestination, SampleList, SampleWork, SampleZone } from '../../../zones/previews/sample-page';
import { PatternStory } from '../../page';
import { ZonePreview } from '../preview';

type Home = DiscoveryHomeData;
type DiscoveryTab = Home['tabs'][number];

function replaceItem<T>(items: readonly T[], index: number, item: T) {
  return items.map((previous, position) => (index === position ? item : previous));
}

function TextField({
  label,
  value,
  onChange,
  multiline,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const id = useId();
  const control = {
    id,
    value,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value),
  };
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {multiline ? <Textarea {...control} rows={3} /> : <Input {...control} />}
    </Field>
  );
}

function SettingsSection({
  title,
  summary,
  children,
  initiallyOpen,
}: {
  title: string;
  summary?: string;
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group rounded-xl border border-border bg-card"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 font-medium focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <span className="flex-1">{title}</span>
        {summary && <span className="text-sm font-normal text-muted-foreground">{summary}</span>}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
      </summary>
      <div className="grid gap-4 border-t border-border p-4">{children}</div>
    </details>
  );
}

function OrderedItems<T>({
  items,
  label,
  itemName,
  render,
  onChange,
}: {
  items: readonly T[];
  label: string;
  itemName: (item: T) => string;
  render?: ((item: T, index: number) => ReactNode) | undefined;
  onChange: (items: T[]) => void;
}) {
  function move(index: number, offset: number) {
    const next = [...items];
    const other = index + offset;
    [next[index], next[other]] = [next[other]!, next[index]!];
    onChange(next);
  }
  return (
    <ol aria-label={label} className="divide-y divide-border">
      {items.map((item, index) => {
        const name = itemName(item);
        return (
          <li key={index} className="grid gap-2 py-2">
            <div className="flex min-h-9 items-center justify-between gap-3">
              <span className="text-sm font-medium">{name}</span>
              <div className="flex shrink-0 gap-1">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Move ${name} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp />
                </Button>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={`Move ${name} down`}
                  disabled={index === items.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown />
                </Button>
              </div>
            </div>
            {render?.(item, index)}
          </li>
        );
      })}
    </ol>
  );
}

function RouteSelect({
  pages,
  label,
  path,
  onChange,
}: {
  pages: SampleZone['pages'];
  label: string;
  path: string;
  onChange: (path: string) => void;
}) {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <NativeSelect className="w-full" id={id} value={path} onChange={(event) => onChange(event.target.value)}>
        {Array.from(pages, ([route, page]) => (
          <NativeSelectOption key={route} value={route}>
            {route ? `${page.title} · /${route}` : 'Home · /'}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </Field>
  );
}

function DestinationLabel({
  destination,
  onChange,
  pages,
  showLabel = true,
}: {
  destination: SampleDestination;
  onChange: (value: SampleDestination) => void;
  pages?: SampleZone['pages'];
  showLabel?: boolean;
}) {
  const query = new URLSearchParams(destination.search).toString();
  return (
    <div className="grid gap-1.5">
      {showLabel && (
        <TextField
          label="Link label"
          value={destination.label}
          onChange={(label) => onChange({ ...destination, label })}
        />
      )}
      {pages && !destination.zone && (
        <RouteSelect
          pages={pages}
          label="Destination page"
          path={destination.path}
          onChange={(path) => onChange({ label: destination.label, path })}
        />
      )}
      <p className="break-all text-sm text-muted-foreground">
        {destination.zone ? `${destination.zone} ` : ''}/{destination.path}
        {query ? `?${query}` : ''}
      </p>
    </div>
  );
}

function ShelfSettings({
  shelf,
  onChange,
  showEntries = true,
}: {
  shelf: DiscoveryShelf;
  onChange: (shelf: DiscoveryShelf) => void;
  showEntries?: boolean;
}) {
  return (
    <>
      <DestinationLabel
        destination={shelf.destination}
        onChange={(destination) => onChange({ ...shelf, destination })}
      />
      {showEntries && (
        <OrderedItems
          label="Shelf entries"
          items={shelf.works}
          itemName={(work) => work.title}
          onChange={(works) => onChange({ ...shelf, works })}
        />
      )}
    </>
  );
}

function TabSettings({ tabs, onChange }: { tabs: Home['tabs']; onChange: (tabs: Home['tabs']) => void }) {
  function edit(index: number, value: DiscoveryTab) {
    const next: [DiscoveryTab, ...DiscoveryTab[]] = [...tabs];
    next[index] = value;
    onChange(next);
  }
  return tabs.map((tab, index) => (
    <SettingsSection key={tab.id} title={tab.label} summary={String(tab.works.length)}>
      <TextField label="Tab name" value={tab.label} onChange={(label) => edit(index, { ...tab, label })} />
      <ShelfSettings shelf={tab} onChange={(shelf) => edit(index, { ...tab, ...shelf })} />
    </SettingsSection>
  ));
}

function HomeSettings({ zone, update }: { zone: SampleZone; update: (value: Partial<Home>) => void }) {
  const { home, pages } = zone;
  const { overview, spotlight, collection } = home;
  const catalogueWorks = new Map<string, SampleWork>();
  for (const shelf of [...home.tabs, ...home.categories]) {
    for (const work of shelf.works) catalogueWorks.set(work.id, work);
  }
  return (
    <>
      <TextField label="Zone name" value={home.title} onChange={(title) => update({ title })} />
      {(['featured', 'daily'] as const).map((key) => {
        const title = key === 'featured' ? 'Featured carousel' : 'Daily picks';
        return (
          <SettingsSection
            key={key}
            title={title}
            summary={`${home[key].length} picks`}
            initiallyOpen={key === 'featured'}
          >
            <OrderedItems
              label={title}
              items={home[key]}
              itemName={({ work }) => work.title}
              onChange={(items) => update({ [key]: items })}
              render={({ destination, work }, index) => {
                const choices = [...catalogueWorks.values()].filter(
                  (candidate) =>
                    candidate.id === work.id || !home[key].some((selection) => selection.work.id === candidate.id),
                );
                if (!choices.includes(work)) choices.unshift(work);
                const setPick = (item: { destination: SampleDestination; work: SampleWork }) =>
                  update({ [key]: replaceItem(home[key], index, item) });
                return (
                  <div className="grid gap-3">
                    <NativeSelect
                      className="w-full"
                      aria-label={`Entry for ${work.title}`}
                      value={work.id}
                      onChange={(event) => {
                        const selected = catalogueWorks.get(event.target.value);
                        if (selected) setPick({ destination, work: selected });
                      }}
                    >
                      {choices.map((candidate) => (
                        <NativeSelectOption key={candidate.id} value={candidate.id}>
                          {candidate.title}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <DestinationLabel
                      destination={destination}
                      pages={pages}
                      showLabel={key === 'featured'}
                      onChange={(item) => setPick({ work, destination: item })}
                    />
                  </div>
                );
              }}
            />
          </SettingsSection>
        );
      })}
      {overview && (
        <SettingsSection title="Catalogue shortcut" summary={overview.title}>
          <TextField
            label="Title"
            value={overview.title}
            onChange={(title) => update({ overview: { ...overview, title } })}
          />
          <TextField
            label="Description"
            value={overview.description}
            multiline
            onChange={(description) => update({ overview: { ...overview, description } })}
          />
          <DestinationLabel
            destination={overview.destination}
            onChange={(destination) => update({ overview: { ...overview, destination } })}
          />
        </SettingsSection>
      )}
      <SettingsSection title="Discovery tabs" summary={String(home.tabs.length)}>
        <TabSettings tabs={home.tabs} onChange={(tabs) => update({ tabs })} />
      </SettingsSection>
      <SettingsSection title="Categories">
        {home.categories.map((shelf, index) => {
          if (home.catalogue === 'works' && !shelf.destination.path.startsWith('works/')) return null;
          if (
            home.catalogue === 'works' &&
            home.tabs.some(({ destination }) => destination.path === shelf.destination.path)
          )
            return null;
          return (
            <SettingsSection key={shelf.destination.path} title={shelf.destination.label}>
              <ShelfSettings
                shelf={shelf}
                showEntries={home.catalogue !== 'works'}
                onChange={(value) => update({ categories: replaceItem(home.categories, index, value) })}
              />
            </SettingsSection>
          );
        })}
      </SettingsSection>
      {spotlight && (
        <SettingsSection title="Spotlight" summary={spotlight.title}>
          <TextField
            label="Title"
            value={spotlight.title}
            onChange={(title) => update({ spotlight: { ...spotlight, title } })}
          />
          <TextField
            label="Description"
            value={spotlight.description ?? ''}
            multiline
            onChange={(description) => update({ spotlight: { ...spotlight, description } })}
          />
          <ShelfSettings shelf={spotlight} onChange={(shelf) => update({ spotlight: { ...spotlight, ...shelf } })} />
        </SettingsSection>
      )}
      {collection && (
        <SettingsSection title="Collection feature" summary={collection.title}>
          <TextField
            label="Title"
            value={collection.title}
            onChange={(title) => update({ collection: { ...collection, title } })}
          />
          <TextField
            label="Description"
            value={collection.description ?? ''}
            multiline
            onChange={(description) => update({ collection: { ...collection, description } })}
          />
          <TabSettings tabs={collection.tabs} onChange={(tabs) => update({ collection: { ...collection, tabs } })} />
        </SettingsSection>
      )}
    </>
  );
}

function ListSettings({ list, onChange }: { list: SampleList; onChange: (list: SampleList) => void }) {
  return (
    <>
      <TextField label="Page title" value={list.title} onChange={(title) => onChange({ ...list, title })} />
      <TextField
        label="Introduction"
        value={list.description ?? ''}
        multiline
        onChange={(description) => onChange({ ...list, description })}
      />
      <OrderedItems
        label="Page entries"
        items={list.entries}
        itemName={({ work }) => work.title}
        onChange={(entries) => onChange({ ...list, entries })}
        render={
          list.entries.some(({ note }) => note !== undefined)
            ? (entry, index) => (
                <TextField
                  label={`Reading note for ${entry.work.title}`}
                  value={entry.note ?? ''}
                  multiline
                  onChange={(note) =>
                    onChange({ ...list, entries: replaceItem(list.entries, index, { ...entry, note }) })
                  }
                />
              )
            : undefined
        }
      />
    </>
  );
}

export function EditorialZoneSettings({ zone }: { zone: SampleZone }) {
  const [saved, setSaved] = useState(zone);
  const [draft, setDraft] = useState(zone);
  const [tab, setTab] = useState('home');
  const [route, setRoute] = useState('');
  const [preview, setPreview] = useState(false);
  const dirty = draft !== saved;
  const selected = draft.pages.get(route);
  if (preview) {
    return (
      <ZonePreview
        kind={zone.slug}
        preview={saved}
        path={tab === 'pages' ? route : ''}
        toolbar={
          <div className="flex items-center gap-3 border-b border-border bg-background p-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setPreview(false)}>
              <ArrowLeft /> Back to settings
            </Button>
            <span className="text-sm text-muted-foreground">Saved preview</span>
          </div>
        }
      />
    );
  }
  return (
    <PatternStory visitor="Signed In" path={`/my/zones/${zone.slug}/edit`}>
      <AppShell>
        <article className="mx-auto grid max-w-5xl gap-5 p-4 sm:p-6">
          <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold">{zone.name} Zone settings</h1>
              <p role="status" className="text-sm text-muted-foreground">
                {dirty ? 'Unsaved changes' : 'Saved configuration'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {dirty && (
                <Button type="button" variant="ghost" onClick={() => setDraft(saved)}>
                  Discard changes
                </Button>
              )}
              <Button type="button" variant="outline" disabled={dirty} onClick={() => setPreview(true)}>
                Preview saved Zone
              </Button>
              <Button type="button" disabled={!dirty || !draft.name.trim()} onClick={() => setSaved(draft)}>
                Save changes
              </Button>
            </div>
          </header>
          <Tabs value={tab} onValueChange={setTab} className="grid min-w-0 gap-4">
            <TabsList className="max-w-full" aria-label="Zone settings">
              <TabsTrigger value="home">Home</TabsTrigger>
              <TabsTrigger value="navigation">Navigation</TabsTrigger>
              <TabsTrigger value="pages">Pages</TabsTrigger>
            </TabsList>
            <TabsContent value="home" className="grid gap-3">
              <HomeSettings
                zone={draft}
                update={(patch) =>
                  setDraft({ ...draft, name: patch.title ?? draft.name, home: { ...draft.home, ...patch } })
                }
              />
            </TabsContent>
            <TabsContent value="navigation" className="grid gap-3">
              {draft.menu.map((group, index) => {
                const update = (value: typeof group) =>
                  setDraft({ ...draft, menu: replaceItem(draft.menu, index, value) });
                return (
                  <SettingsSection key={index} title={group.label} summary={String(group.links.length)}>
                    <TextField
                      label="Group name"
                      value={group.label}
                      onChange={(label) => update({ ...group, label })}
                    />
                    <OrderedItems
                      label="Navigation links"
                      items={group.links}
                      itemName={(link) => link.label}
                      onChange={(links) => update({ ...group, links })}
                      render={(link, position) => (
                        <DestinationLabel
                          destination={link}
                          pages={draft.pages}
                          onChange={(item) => update({ ...group, links: replaceItem(group.links, position, item) })}
                        />
                      )}
                    />
                  </SettingsSection>
                );
              })}
            </TabsContent>
            <TabsContent value="pages" className="grid gap-4">
              <RouteSelect pages={draft.pages} label="Page to configure or preview" path={route} onChange={setRoute} />
              {selected?.list ? (
                <ListSettings
                  list={selected.list}
                  onChange={(list) => {
                    const pages = new Map(draft.pages);
                    pages.set(route, { ...selected, title: list.title, list });
                    setDraft({ ...draft, pages });
                  }}
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  {route
                    ? 'This page uses the sample catalogue or work record.'
                    : 'Edit the home content on the Home tab.'}
                </p>
              )}
            </TabsContent>
          </Tabs>
        </article>
      </AppShell>
    </PatternStory>
  );
}
