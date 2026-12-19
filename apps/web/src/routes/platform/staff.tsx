import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { StaffToolsPage } from '../../staff/page';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

import { staffAddress } from '../../staff/address';

export const Route = createFileRoute('/platform/staff')({
  beforeLoad: requireSignedIn,
  validateSearch: staffAddress,
  head: ({ match }) =>
    pageHead({ title: m.staff_tools_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <StaffToolsPage key={getLocale()} address={Route.useSearch()} />,
});
