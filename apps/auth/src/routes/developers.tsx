import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { developerOrganizationSelection } from '../developer-apps';
import { DeveloperConsole } from '../developer-console';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/developers')({
  head: () => ({ meta: [{ title: `${m.auth_home_developers()} · REZICS` }] }),
  component: Developers,
});

function Developers() {
  const { history } = useRouter();
  const readQuery = () => history.location.search;
  const query = useSyncExternalStore(history.subscribe, readQuery, readQuery);
  return <DeveloperConsole organizationId={developerOrganizationSelection(query)} />;
}
