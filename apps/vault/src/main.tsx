import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { isTauri } from '@tauri-apps/api/core';
import { createClient, type Client } from '@rezics/vault';
import { Button } from '@rezics/ui/shadcn/button';
import { ClientContext, Failure } from './ui';
import { Center } from './onboarding';
import { Session } from './session';
import { startBackups } from './backups';
import { security, text } from './messages';
import { accountEntry, browserClient, browserSync, readBrowserAccount } from './browser';
import { BrowserAccount } from './browser-account';
import './styles.css';

function App() {
  const [client, setClient] = useState<Client>();
  const [error, setError] = useState(false);
  const [offlineError, setOfflineError] = useState(false);
  useEffect(() => {
    const identity = browserClient ? { server: browserSync, current: readBrowserAccount } : undefined;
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
      <Session routing initialPage={accountEntry ? 'settings' : 'all'} backups={startBackups} />
    </ClientContext>
  );
}

function Entry() {
  const [account, showAccount] = useState(accountEntry);
  return account ? <BrowserAccount next={() => showAccount(false)} /> : <App />;
}

createRoot(document.getElementById('root')!).render(<Entry />);
