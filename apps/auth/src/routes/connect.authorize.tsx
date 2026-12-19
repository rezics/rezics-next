import { useSyncExternalStore } from 'react';
import { createFileRoute, useRouter } from '@tanstack/react-router';
import { ConnectRequest } from '../connect-request';
import { AuthPage } from '../frame';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/connect/authorize')({
  head: () => ({ meta: [{ title: `${m.auth_consent_heading()} · REZICS` }] }),
  component: ConnectPage,
});

function ConnectPage() {
  const { history } = useRouter();
  const read = () => history.location.search;
  const query = useSyncExternalStore(history.subscribe, read, read);
  return (
    <AuthPage heading={m.auth_consent_heading()}>
      <ConnectRequest key={query} query={query} />
    </AuthPage>
  );
}
