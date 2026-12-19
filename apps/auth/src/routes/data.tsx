import { createFileRoute } from '@tanstack/react-router';
import { accountDataMessages } from '../account-data-messages';
import { AccountData } from '../account-data-view';

export const Route = createFileRoute('/data')({
  head: () => ({ meta: [{ title: `${accountDataMessages().heading} · REZICS` }] }),
  component: AccountData,
});
