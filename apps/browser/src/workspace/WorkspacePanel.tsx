import { ListRow } from '@rezics/ui/list-row';
import { RezicsMark } from '@rezics/ui/rezics-mark';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { ArrowUpRight, PanelsTopLeft, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { openReaderTab } from '../agent/reader-tabs';
import { matchingCommands } from './CommandBar';
import { WorkspaceAccount, useShelf } from './WorkspaceAccount';
import { destinations } from './destinations';
import { errorText, selectSpace, type Run, type Workspace } from './library';
import { Reader } from './Reader';
import { ReaderDrafts } from './ReaderDrafts';
import { useTabs } from './Tabs';

type PanelProps = { space: Workspace; spaces: Workspace[]; draft?: string };

function PanelIndex({ space, tabs, run }: { space: Workspace; tabs: ReturnType<typeof useTabs>['tabs']; run: Run }) {
  const [query, search] = useState('');
  const needle = query.trim().toLowerCase();
  const { active, personal, choose } = useShelf();
  const { live, notes, links } = destinations(space, tabs, run, active?.notes);
  const sections = [
    { title: 'Open tabs', entries: live },
    { title: active ? 'Account notes' : 'Workspace notes', entries: notes },
    { title: 'Saved resources', entries: links },
  ]
    .map(({ title, entries }) => ({ title, entries: matchingCommands(entries, needle) }))
    .filter(({ entries }) => entries.length);
  return (
    <div className="pt-3">
      {personal && (
        <div className="actions mb-2" role="group" aria-label="Note library">
          <Button
            className="ui-control"
            size="sm"
            variant={active ? 'secondary' : 'ghost'}
            aria-pressed={!!active}
            onClick={() => choose(true)}
          >
            Account notes
          </Button>
          <Button
            className="ui-control"
            size="sm"
            variant={active ? 'ghost' : 'secondary'}
            aria-pressed={!active}
            onClick={() => choose(false)}
          >
            This workspace
          </Button>
        </div>
      )}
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
              <ListRow key={entry.tab?.id ?? index}>
                <Button variant="ghost" className="row-main" onClick={entry.action} title={entry.effect}>
                  <entry.icon />
                  <span className="row-label">
                    <bdi className={entry.tab ? 'local-name' : undefined}>{entry.title}</bdi>
                    <small className={entry.tab ? 'destination' : undefined}>{entry.detail}</small>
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

export function WorkspacePanel(props: PanelProps) {
  return (
    <WorkspaceAccount>
      <Panel {...props} />
    </WorkspaceAccount>
  );
}
function Panel({ space, spaces, draft }: PanelProps) {
  const shelf = useShelf();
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
        <ChoiceField
          aria-label="Switch workspace"
          className="min-h-11 flex-1"
          value={space.id}
          items={spaces.map((space) => ({ value: space.id, label: space.name }))}
          onValueChange={(id) => run(() => selectSpace(id))}
        />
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
          <PanelIndex key={space.id + (shelf.personal?.owner ?? '')} space={space} tabs={tabs.tabs} run={run} />
        ) : (
          <Reader key={space.id} space={space} tabs={tabs.tabs} assistant draft={draft} />
        )}
      </ReaderDrafts>
    </main>
  );
}
