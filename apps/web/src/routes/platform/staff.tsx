import { createFileRoute } from '@tanstack/react-router';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { readStaffTools } from '../../platform/staff/actions';
import { StaffToolsPage } from '../../platform/staff/page';
import { requireSignedIn } from '../../session/guard';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

const read = (signal: AbortSignal) => readStaffTools({ signal });

export const Route = createFileRoute('/platform/staff')({
  beforeLoad: requireSignedIn,
  head: ({ match }) =>
    pageHead({ title: m.staff_tools_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: () => <StaffToolsPage key={getLocale()} read={read} />,
});
