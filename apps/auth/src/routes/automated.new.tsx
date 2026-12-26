import { operatorCreationSelection } from '@rezics/auth-contract';
import { createFileRoute, useLocation } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { AutomatedAccountCreatePage } from '../automated-account-create-page';

export const Route = createFileRoute('/automated/new')({
  head: () => ({ meta: [{ title: `${m.auth_automated_heading()} · REZICS` }] }),
  component: function AutomatedCreationRoute() {
    const linked = useLocation({ select: (location) => operatorCreationSelection('#' + location.hash) });
    return <AutomatedAccountCreatePage linked={linked} />;
  },
});

export { AutomatedAccountCreatePage } from '../automated-account-create-page';
