import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, Columns2, Globe2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { RemoteView } from '../../../browser/src/remote/RemoteTab';
import { isServer, type Workspace } from '../../../browser/src/workspace/library';
import { FilePreview } from '../../../browser/src/workspace/LocalTab';
import { NoteTab } from '../../../browser/src/workspace/NoteTab';
import { useTabs } from '../../../browser/src/workspace/Tabs';
import { workspacePage } from '../../../../packages/browser-contract/src/workspace';

const journal = new File(
  [
    'North Pier · 14 January\n\n06:10  Recorder set up by the breakwater.\n06:25  46 oystercatchers on the sandbank.\n06:40  The south path flooded at high tide.\n\nCompare the estuary count before combining the records.',
  ],
  'Field journal.md',
  { type: 'text/markdown' },
);

function SampleFile({ name, directory }: { name: string; directory: boolean }) {
  const [open, read] = useState(false);
  return (
    <main className="viewer">
      <h1>{name}</h1>
      {open ? (
        directory ? (
          <p>North pier.txt · Estuary.txt</p>
        ) : (
          <FilePreview file={journal} />
        )
      ) : (
        <>
          <p>This example uses a sample {directory ? 'folder' : 'file'} in memory. Your device stays private.</p>
          <Button variant="outline" onClick={() => read(true)}>
            Open sample {directory ? 'folder' : 'file'}
          </Button>
        </>
      )}
    </main>
  );
}

function Page({ tab, spaces }: { tab: chrome.tabs.Tab; spaces: Workspace[] }) {
  const url = new URL(tab.url!);
  if (url.protocol === 'https:' || url.protocol === 'http:') {
    const atlas = url.host === 'atlas.example.invalid';
    const birds = url.pathname === '/shorebirds';
    return (
      <article className="mx-auto max-w-xl px-5 py-8">
        <small className="flex items-center gap-2">
          <Globe2 className="size-4" />
          {url.host} · Sample page
        </small>
        <h1 className="my-6 text-3xl font-bold tracking-tight">{tab.title}</h1>
        {atlas || birds ? (
          <>
            <p className="text-base leading-relaxed">
              {atlas
                ? 'The winter survey follows three stations from North Pier to the salt marsh. Each station reports counts taken before sunrise.'
                : 'Oystercatchers gather near the breakwater at high tide. When the tide falls, they feed on the mudflats near the estuary.'}
            </p>
            <h2 className="mb-3 mt-8 text-lg font-semibold">14 January · Morning count</h2>
            {['North Pier', 'Estuary', 'Salt marsh'].map((name, i) => (
              <div className="flex items-center justify-between border-t py-4" key={name}>
                <span>{name}</span>
                <strong className="tabular-nums">{[46, 35, 27][i]} birds</strong>
              </div>
            ))}
          </>
        ) : (
          <p className="break-all">{url.href}</p>
        )}
      </article>
    );
  }
  if (!tab.url?.startsWith(workspacePage)) return <p className="p-5">Preview only · {tab.title}</p>;
  const id = url.hash.split('=')[1];
  if (id && url.hash.startsWith('#note=')) return <NoteTab id={id} />;
  const item = spaces.flatMap((space) => space.items).find((entry) => entry.id === id);
  if (!item)
    return (
      <p className="p-5" role="status">
        This link was removed.
      </p>
    );
  if (isServer(item))
    return (
      <RemoteView
        initial={item}
        system="linux"
        start={() => ({
          close: () => {},
          pane: () => (
            <p className="remote-notice">Simulated connection. Disconnect to return to the saved destination.</p>
          ),
        })}
      />
    );
  return <SampleFile name={item.name} directory={item.kind === 'directory'} />;
}

// Stand in for the native tab strip. Keep mounted notes and sessions alive while
// their tabs are in the background. No web, filesystem or native host requests.
export function WindowSession({
  space,
  spaces,
  active,
  home,
  children,
}: {
  space: Workspace;
  spaces: Workspace[];
  active?: number;
  home: () => void;
  children: ReactNode;
}) {
  const { tabs, allTabs } = useTabs(space, spaces);
  const selected = tabs.find((t) => t.id === active);
  const split = (selected?.splitViewId ?? -1) >= 0;
  const visible = tabs.filter(
    (tab) => selected && (tab.id === active || (split && tab.splitViewId === selected.splitViewId)),
  );
  const [opened, keep] = useState<number[]>([]);
  const primary = visible[0]?.id,
    secondary = visible[1]?.id;
  useEffect(() => {
    if (primary == null) return;
    keep((ids) => [...new Set([...ids, primary, ...(secondary == null ? [] : [secondary])])]);
    window.scrollTo(0, 0);
    document
      .querySelector<HTMLButtonElement>('[data-selected-tab]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [primary, secondary]);
  return (
    <>
      <div hidden={!!selected}>{children}</div>
      <div
        hidden={!selected}
        onClick={(event) => {
          if (
            event.defaultPrevented ||
            !(event.target instanceof Element) ||
            !event.target.closest('a[href^="./index.html"]')
          )
            return;
          event.preventDefault();
          home();
        }}
      >
        <nav className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background p-2" aria-label="Preview tabs">
          <Button variant="outline" className="ui-touch-target" onClick={home}>
            <ArrowLeft />
            Workspace
          </Button>
          <NativeSelect
            aria-label="Choose preview tab"
            className="min-w-0 flex-1 md:hidden [&_select]:h-11"
            value={active ?? ''}
            onChange={(event) => void chrome.tabs.update(Number(event.currentTarget.value), { active: true })}
          >
            {tabs.map((tab) => (
              <option key={tab.id} value={tab.id}>
                {tab.title}
              </option>
            ))}
          </NativeSelect>
          <div className="hidden min-w-0 gap-1 overflow-x-auto md:flex">
            {tabs.map((tab) => (
              <Button
                key={tab.id}
                variant={visible.includes(tab) ? 'secondary' : 'ghost'}
                className="ui-touch-target max-w-56"
                aria-pressed={visible.includes(tab)}
                data-selected-tab={tab.id === selected?.id ? '' : undefined}
                onClick={() => void chrome.tabs.update(tab.id, { active: true })}
              >
                {(tab.splitViewId ?? -1) >= 0 && <Columns2 />}
                <bdi className="truncate">{tab.title}</bdi>
              </Button>
            ))}
          </div>
        </nav>
        <div className={split ? 'grid grid-cols-1 divide-y md:grid-cols-2 md:divide-x md:divide-y-0' : ''}>
          {allTabs
            .filter((tab) => opened.includes(tab.id) || visible.includes(tab))
            .map((tab) => (
              <section
                hidden={!visible.includes(tab)}
                key={tab.id}
                aria-label={tab.title}
                className="min-w-0 md:h-[calc(100dvh-4rem)] md:overflow-auto [&_.remote-tab]:h-full [&_.work>div.grid]:grid-cols-1"
              >
                <Page tab={tab} spaces={spaces} />
              </section>
            ))}
        </div>
      </div>
    </>
  );
}
