import '@fontsource-variable/manrope';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { useCompanion } from '@rezics/account-sync/companion';
import { describeAccountClip, validAccountClip } from './capture/account-clip';
import { Connect, type Intent } from './connect';

function subscribe(receive: (intent: Intent) => void) {
  let active = true;
  let key = '';
  function consume(value?: Intent) {
    if (!active || !value) return;
    void chrome.storage.session.remove(key);
    if (Date.now() - value.time > 15000) return;
    receive(value);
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
}

const view = new URL(location.href).searchParams;
function InstalledConnect() {
  const account = useCompanion({
    area: 'connect-library',
    origin: import.meta.env.REZICS_WEB_ORIGIN,
    valid: validAccountClip,
    describe: describeAccountClip,
  });
  return (
    <Connect
      account={account}
      workspace={view.has('workspace')}
      clipLibrary={!view.has('workspace') && view.has('clips')}
      mark="./mark.svg"
      subscribe={subscribe}
      openWorkspace={() => void chrome.runtime.openOptionsPage()}
    />
  );
}

createRoot(document.getElementById('root')!).render(<InstalledConnect />);
