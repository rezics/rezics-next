import { useEffect, useState, type ComponentProps } from 'react';
import { Expand, MessagesSquare, Scissors, HardDrive, CircleHelp } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountButton, type Companion } from '@rezics/account-sync/companion';
import { Capture } from './capture';
import { Library } from './library';
import { WebLinks } from './providers';

export type Intent = {
  tabId: number;
  action: 'selection' | 'article' | 'citation' | 'saved' | 'template';
  time: number;
};

export type ConnectProps = {
  account?: Companion;
  workspace?: boolean;
  clipLibrary?: boolean;
  section?: 'chats' | 'help' | 'clip';
  mark: string;
  library?: Omit<ComponentProps<typeof Library>, 'active'>;
  capture?: Omit<ComponentProps<typeof Capture>, 'webOrigin' | 'account' | 'active'>;
  openWorkspace: () => void;
  subscribe?: (receive: (intent: Intent) => void) => () => void;
};

export function Connect({
  account,
  workspace: full = false,
  clipLibrary,
  section: initial = 'chats',
  mark,
  library,
  capture,
  openWorkspace,
  subscribe,
}: ConnectProps) {
  const [section, show] = useState(clipLibrary ? 'clip' : initial);
  const [pending, queue] = useState<Intent>();
  useEffect(() => {
    if (full || clipLibrary || !subscribe) return;
    return subscribe((value) => {
      queue(value);
      show('clip');
    });
  }, [full, clipLibrary, subscribe]);
  return (
    <div className="connect-app">
      <div className="shell">
        <header className="mast" data-account={!!account}>
          <img src={mark} width="28" alt="" />
          <strong>
            <b>REZICS </b>
            <span>Connect</span>
          </strong>
          <div className="flex-1" />
          {account && <AccountButton account={account} />}
          <Button
            className="ui-touch-target"
            size="icon-sm"
            variant="ghost"
            aria-label="Help and permissions"
            aria-pressed={section === 'help'}
            onClick={() => show(clipLibrary && section === 'help' ? 'clip' : 'help')}
          >
            <CircleHelp />
          </Button>
          {!full && !clipLibrary && section !== 'clip' && (
            <Button
              className="ui-touch-target"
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
        {!clipLibrary && (
          <>
            <nav className="modes" aria-label="Tools">
              <Button
                className="ui-control"
                variant="ghost"
                aria-pressed={section === 'chats'}
                onClick={() => show('chats')}
              >
                <MessagesSquare />
                Conversations
              </Button>
              {!full && (
                <Button
                  className="ui-control"
                  variant="ghost"
                  aria-pressed={section === 'clip'}
                  onClick={() => show('clip')}
                >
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
              {account && !full && (
                <small className="mb-2 block">Only account clips sync. Conversations stay on this device.</small>
              )}
              <Library {...library} active={section === 'chats'} />
            </main>
          </>
        )}
        <main hidden={section !== 'clip'}>
          {!full && (
            <Capture
              {...capture}
              active={section === 'clip'}
              account={account}
              libraryOnly={clipLibrary}
              webOrigin={import.meta.env.REZICS_WEB_ORIGIN}
              request={pending}
              onHandled={() => queue(undefined)}
            />
          )}
        </main>
        {section === 'help' && (
          <main className="stack">
            {clipLibrary && (
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => show('clip')}>
                Back to clip library
              </Button>
            )}
            <h1>Using Connect</h1>
            <WebLinks />
            {account && (
              <>
                <h2>Read on another device</h2>
                <p>
                  Link your REZICS account in the header. In Web clipper, review a new clip and choose where to save it.
                  Open Saved → My account in Connect on another device to read, highlight and continue.
                </p>
                <p>
                  Account copies omit the source address and surrounding text. Check the words before saving. Keep
                  sensitive material on your device. Conversations, local files and existing clips stay separate.
                </p>
              </>
            )}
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
              Linking your REZICS account, looking up a Subject or sending a reviewed conversation to Studio can request
              permission for {import.meta.env.REZICS_WEB_ORIGIN}. You can revoke it in the browser extension settings.
            </p>
            <p>Connect never runs third-party scripts. Install REZICS Scripts separately to manage user scripts.</p>
          </main>
        )}
      </div>
    </div>
  );
}
