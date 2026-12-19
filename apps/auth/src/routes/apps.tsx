import { createFileRoute, useRouter } from '@tanstack/react-router';
import { useSyncExternalStore } from 'react';
import { appDirectoryMessages } from '../app-directory-messages';
import { AppDirectory } from '../app-directory-view';

export const Route = createFileRoute('/apps')({
  head: () => ({ meta: [{ title: `${appDirectoryMessages().heading} · REZICS` }] }),
  component: Apps,
});

function Apps() {
  const { history } = useRouter();
  const readQuery = () => history.location.search;
  const query = useSyncExternalStore(history.subscribe, readQuery, readQuery);
  return <AppDirectory query={query} />;
}
