import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { vaultTabTitles } from '@rezics/browser-contract/workspace';
import { createClient, type Client } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ClientContext, Failure } from './ui';
import { Center } from './onboarding';
import { Session } from './session';
import { startBackups } from './backups';
import { security, text } from './messages';
import {
  browserClient,
  browserSync,
  hostedSync,
  readBrowserAccount,
  readHostedAccount,
  syncEntry,
  updateVaultTitle,
} from './browser';
import { BrowserAccount } from './browser-account';
import './styles.css';

function App() {
  const [client, setClient] = useState<Client>();
  const [error, setError] = useState(false);
  const [offlineError, setOfflineError] = useState(false);
  useEffect(() => {
    const identity = browserClient
      ? { server: browserSync, current: readBrowserAccount }
      : hostedSync
        ? { server: hostedSync, current: readHostedAccount }
        : undefined;
    void createClient(identity).then(setClient, () => setError(true));
    if (import.meta.env.PROD && import.meta.env.MODE !== 'extension' && !isTauri() && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .register(document.querySelector('meta[name=vault-sync]') ? './sw.js?hosted' : './sw.js')
        .catch(() => setOfflineError(true));
    }
  }, []);
  if (error)
    return (
      <Center>
        <Failure message={text.unavailable} />
        <Button onClick={() => location.reload()}>{text.retry}</Button>
      </Center>
    );
  if (!client)
    return (
      <Center>
        <p role="status">{text.loading}</p>
      </Center>
    );
  return (
    <ClientContext value={client}>
      {offlineError && <Failure message={security.offline} />}
      <Session routing initialPage={syncEntry ? 'settings' : 'all'} backups={startBackups} />
    </ClientContext>
  );
}

// Chromium can rewrite a browser command to a fragment in the current Vault
// document. Cross this boundary with a real navigation so pagehide locks any
// open client and the account screen never starts encrypted storage.
if (browserClient) {
  updateVaultTitle();
  window.addEventListener('hashchange', (event) => {
    if (new URL(event.oldURL).hash === '#account' || location.hash === '#account') location.reload();
    else updateVaultTitle();
  });
}

if (browserClient && location.hash.startsWith('#credential-')) {
  document.title = 'Website passkey · REZICS Vault';
  void import('./provider-entry').then(({ startProvider }) => startProvider());
} else {
  const root = createRoot(document.getElementById('root')!);
  if (browserClient && location.hash === '#account') {
    document.title = vaultTabTitles.account;
    root.render(
      <BrowserAccount
        next={() => {
          location.hash = 'sync';
        }}
      />,
    );
  } else root.render(<App />);
}
