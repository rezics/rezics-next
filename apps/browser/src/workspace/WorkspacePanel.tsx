import { ListRow } from '@rezics/ui/list-row';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { ArrowUpRight, PanelsTopLeft, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { openReaderTab } from '../agent/reader-tabs';
import { matches } from './CommandBar';
import { destinations } from './destinations';
import { errorText, selectSpace, type Run, type Workspace } from './library';
import { Reader } from './Reader';
import { ReaderDrafts } from './ReaderDrafts';
import { useTabs } from './Tabs';

type PanelProps = { space: Workspace; spaces: Workspace[]; draft?: string };

function PanelIndex({ space, tabs, run }: { space: Workspace; tabs: ReturnType<typeof useTabs>['tabs']; run: Run }) {
  const [query, search] = useState('');
  const needle = query.trim().toLowerCase();
  const { live, notes, links } = destinations(space, tabs, run);
  const sections = [
    { title: 'Open tabs', entries: live },
    { title: 'Notes', entries: notes },
    { title: 'Saved resources', entries: links },
  ]
    .map(({ title, entries }) => ({ title, entries: entries.filter((entry) => matches(entry, needle)) }))
    .filter(({ entries }) => entries.length);
  return (
    <div className="pt-3">
      <Input
        type="search"
        aria-label="Find tabs, links and notes"
        placeholder="Find tabs, links and notes"
        value={query}
        autoComplete="off"
        onChange={(event) => search(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === 'Escape') search('');
          if (event.key === 'Enter' && needle) sections[0]?.entries[0]?.action();
        }}
      />
      {!sections.length && (
        <p className="empty" role="status">
          {needle ? 'No matches in this workspace.' : 'Open a tab or save a link to see it here.'}
        </p>
      )}
      {sections.map(({ title, entries }) => (
        <section className="mt-5" key={title}>
          <h2>{title}</h2>
          <ul className="rows">
            {entries.map((entry, index) => (
              <ListRow key={index}>
                <Button variant="ghost" className="row-main" onClick={entry.action} title={entry.effect}>
                  <entry.icon />
                  <span className="row-label">
                    <bdi>{entry.title}</bdi>
                    <small>{entry.detail}</small>
                  </span>
                  <span className="sr-only">{entry.effect}</span>
                </Button>
              </ListRow>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function WorkspacePanel({ space, spaces, draft }: PanelProps) {
  const [browse, show] = useState(false);
  const [failure, report] = useState('');
  const tabs = useTabs(space, spaces);
  const run: Run = async (action) => {
    report('');
    try {
      await action();
    } catch (error) {
      report(errorText(error));
    }
  };
  return (
    <main className="assistant">
      <header>
        <RezicsMark product="browser" />
        <NativeSelect
          className="min-w-0 flex-1 [&_select]:h-11 [&_select]:w-full"
          aria-label="Switch workspace"
          value={space.id}
          onChange={(event) => {
            const id = event.currentTarget.value;
            run(() => selectSpace(id));
          }}
        >
          {spaces.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
        <Button
          variant="ghost"
          className="ui-touch-target"
          title="Open Workspace"
          onClick={() => run(() => openReaderTab('workspace'))}
        >
          <span className="max-[360px]:sr-only">Workspace</span> <ArrowUpRight />
        </Button>
      </header>
      <nav className="mt-3 flex gap-1" aria-label="Side panel">
        <Button
          variant={browse ? 'ghost' : 'secondary'}
          className="ui-touch-target min-w-0 flex-1"
          aria-pressed={!browse}
          onClick={() => show(false)}
        >
          <Sparkles /> Ask REZICS
        </Button>
        <Button
          variant={browse ? 'secondary' : 'ghost'}
          className="ui-touch-target min-w-0 flex-1"
          aria-pressed={browse}
          onClick={() => show(true)}
        >
          <PanelsTopLeft /> Tabs & links
        </Button>
      </nav>
      {(failure || tabs.error) && (
        <p className="mt-3" role="alert">
          {failure || tabs.error}
        </p>
      )}
      <ReaderDrafts spaces={spaces}>
        {browse ? (
          <PanelIndex key={space.id} space={space} tabs={tabs.tabs} run={run} />
        ) : (
          <Reader key={space.id} space={space} tabs={tabs.tabs} assistant draft={draft} />
        )}
      </ReaderDrafts>
    </main>
  );
}
