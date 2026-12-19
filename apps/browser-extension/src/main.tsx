import '@fontsource-variable/manrope';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { Expand, MessagesSquare, Scissors, HardDrive, CircleHelp } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Capture } from './capture';
import { Library } from './library';
import { WebLinks } from './providers';

type Intent = { tabId: number; action: 'selection' | 'article' | 'citation' | 'saved' | 'template'; time: number };
const full = new URL(location.href).searchParams.has('workspace');

function App() {
  const [section, show] = useState<'chats' | 'clip' | 'help'>('chats');
  const [pending, queue] = useState<Intent>();
  const [intent, setIntent] = useState<Intent>();
  useEffect(() => {
    if (full) return;
    let active = true;
    let key = '';
    function consume(value?: Intent) {
      if (!active || !value) return;
      void chrome.storage.session.remove(key);
      if (Date.now() - value.time > 15000) return;
      queue(value);
      show('clip');
    }
    function listen(changes: Record<string, chrome.storage.StorageChange>) {
      consume(changes[key]?.newValue as Intent | undefined);
    }
    void chrome.windows.getCurrent().then(async (win) => {
      if (!active) return;
      key = 'capture-' + win.id;
      chrome.storage.session.onChanged.addListener(listen);
      consume((await chrome.storage.session.get(key))[key] as Intent | undefined);
    });
    return () => {
      active = false;
      chrome.storage.session.onChanged.removeListener(listen);
    };
  }, []);
  return (
    <div className="shell">
      <header className="mast">
        <img src="./mark.svg" width="28" alt="" />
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
            onClick={() => void chrome.runtime.openOptionsPage()}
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
        <Library />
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
            webOrigin={import.meta.env.REZICS_WEB_ORIGIN}
            initialAction={intent?.action}
            tabId={intent?.tabId}
          />
        )}
      </main>
      {section === 'help' && (
        <main className="stack">
          <h1>Using Connect</h1>
          <WebLinks />
          <h2>What stays on this device?</h2>
          <p>
            Imports stay in this view until you close it. Save individual conversations locally to open them in another
            view. Anyone using this browser profile can read saved items. Export a backup before removing the extension.
          </p>
          <p>
            Use the toolbar on the source tab to clip a page. Open the side panel for the web clipper. Connect reads the
            page when you request it.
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
  );
}
createRoot(document.getElementById('root')!).render(<App />);
