import { createFileRoute } from '@tanstack/react-router';
import { sharingMessages } from '../sharing-messages';
import { Sharing } from '../sharing-view';

export const Route = createFileRoute('/sharing')({
  head: () => ({ meta: [{ title: `${sharingMessages().heading} · REZICS` }] }),
  component: Sharing,
});
