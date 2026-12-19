import { useEffect, useState, type ComponentProps } from 'react';
import { Expand, MessagesSquare, Scissors, HardDrive, CircleHelp } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Capture } from './capture';
import { Library } from './library';
import { WebLinks } from './providers';

export type Intent = {
  tabId: number;
  action: 'selection' | 'article' | 'citation' | 'saved' | 'template';
  time: number;
};

export type ConnectProps = {
  workspace?: boolean;
  section?: 'chats' | 'help' | 'clip';
  mark: string;
  library?: ComponentProps<typeof Library>;
  capture?: Omit<ComponentProps<typeof Capture>, 'webOrigin'>;
  openWorkspace: () => void;
  subscribe?: (receive: (intent: Intent) => void) => () => void;
};

export function Connect({
  workspace: full = false,
  section: initial = 'chats',
  mark,
  library,
  capture,
  openWorkspace,
  subscribe,
}: ConnectProps) {
  const [section, show] = useState(initial);
  const [pending, queue] = useState<Intent>();
  const [intent, setIntent] = useState<Intent>();
  useEffect(() => {
    if (full || !subscribe) return;
    return subscribe((value) => {
      queue(value);
      show('clip');
    });
  }, [full, subscribe]);
  return (
    <div className="connect-app">
      <div className="shell">
        <header className="mast">
          <img src={mark} width="28" alt="" />
          <strong>
            REZICS <span>Connect</span>
          </strong>
          <div className="flex-1" />
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Help and permissions"
            aria-pressed={section === 'help'}
            onClick={() => show('help')}
          >
            <CircleHelp />
          </Button>
          {!full && (
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label="Open saved conversations in a new tab"
              title="Open saved conversations in a new tab"
              onClick={openWorkspace}
            >
              <Expand />
            </Button>
          )}
        </header>
        <nav className="modes" aria-label="Tools">
          <Button variant="ghost" aria-pressed={section === 'chats'} onClick={() => show('chats')}>
            <MessagesSquare />
            Conversations
          </Button>
          {!full && (
            <Button variant="ghost" aria-pressed={section === 'clip'} onClick={() => show('clip')}>
              <Scissors />
              Web clipper
            </Button>
          )}
          {full && (
            <span className="inline-flex items-center gap-2">
              <HardDrive size={15} />
              On this device
            </span>
          )}
        </nav>
        <main hidden={section !== 'chats'}>
          <Library {...library} />
        </main>
        <main hidden={section !== 'clip'}>
          {pending && (
            <section className="notice stack mb-4">
              <p>Start a new clipper view for this tab? Save open edits first.</p>
              <div className="row">
                <Button
                  onClick={() => {
                    setIntent(pending);
                    queue(undefined);
                  }}
                >
                  Open {pending.action}
                </Button>
                <Button variant="outline" onClick={() => queue(undefined)}>
                  Keep current
                </Button>
              </div>
            </section>
          )}
          {!full && (
            <Capture
              key={intent?.time}
              {...(intent ? {} : capture)}
              webOrigin={import.meta.env.REZICS_WEB_ORIGIN}
              initialAction={intent?.action ?? capture?.initialAction}
              tabId={intent?.tabId ?? capture?.tabId}
            />
          )}
        </main>
        {section === 'help' && (
          <main className="stack">
            <h1>Using Connect</h1>
            <WebLinks />
            <h2>What stays on this device?</h2>
            <p>
              Imports stay in this view until you close it. Save individual conversations locally to open them in
              another view. Anyone using this browser profile can read saved items. Export a backup before removing the
              extension.
            </p>
            <p>
              Use the toolbar on the source tab to clip a page. Open the side panel for the web clipper. Connect reads
              the page when you request it.
            </p>
            <h2>Site access</h2>
            <p>
              Looking up a Subject or sending a reviewed conversation to Studio can request permission for{' '}
              {import.meta.env.REZICS_WEB_ORIGIN}. You can revoke it in the browser extension settings.
            </p>
            <p>Connect never runs third-party scripts. Install REZICS Scripts separately to manage user scripts.</p>
          </main>
        )}
      </div>
    </div>
  );
}
