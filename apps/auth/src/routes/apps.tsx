import { createFileRoute } from '@tanstack/react-router';
import { appDirectoryMessages } from '../app-directory-messages';
import { AppDirectory } from '../app-directory-view';

export const Route = createFileRoute('/apps')({
  head: () => ({ meta: [{ title: `${appDirectoryMessages().heading} · REZICS` }] }),
  component: AppDirectory,
});
