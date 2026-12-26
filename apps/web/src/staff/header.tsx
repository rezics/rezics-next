import { siteLink } from '../threads/post-link';
import { useLocation, useRouter } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useHeaderSearchPreset } from '../search/header-search/preset';
import { ShellSearch } from '../search/header-search/shell-search';
import type { ListSearch, SearchLookup } from '../search/header-search/types';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { staffAddress, staffHref, type staffRoute } from './address';
import { StaffNavigation, useStaffGroups } from './navigation';
import { useStaffWorkspace } from './workspace';

type Route = NonNullable<ReturnType<typeof staffRoute>>;

export default function StaffHeader({ route }: { route: Route }) {
  const search = useLocation({ select: (location) => location.search });
  const active = route === 'staff' ? (staffAddress(search).view ?? 'overview') : route;
  const { revision } = useStaffWorkspace();
  const groups = useStaffGroups();
  if (route !== 'staff' && !groups.length)
    return (
      <ShellPathLink
        href={localizeHref('/platform/staff')}
        path="/platform/staff"
        className="ui-control flex items-center text-sm font-medium text-primary hover:underline"
      >
        {m.staff_tools_title()}
      </ShellPathLink>
    );
  return (
    <>
      <StaffNavigation active={active} />
      <StaffSearch
        key={JSON.stringify([revision, active])}
        accountPage={route === 'staff' && active === 'accounts'}
        reportPage={active === 'tasks'}
      />
    </>
  );
}

// A report link supplies only the report key. Never forward another visit's queue or cursor.
function reportAddress(value: string) {
  const link = siteLink(value, window.location.origin);
  let id: string | undefined = value;
  if (link) {
    const { parts, search } = link;
    const [area, path, key] = parts;
    if (
      area === 'moderation' &&
      (path === 'cases' || path === 'reports') &&
      parts.length === 3 &&
      !search.has('reportId')
    )
      id = key;
    else if (
      parts.length === 2 &&
      search.getAll('reportId').length === 1 &&
      ((area === 'moderation' && path === 'catalogue') ||
        (area === 'platform' &&
          path === 'staff' &&
          search.getAll('view').length === 1 &&
          search.get('view') === 'tasks'))
    )
      id = search.get('reportId') ?? undefined;
    else return;
  }
  return staffAddress({ view: 'tasks', reportId: id?.toLowerCase() }).reportId;
}

function StaffSearch({ accountPage, reportPage }: { accountPage: boolean; reportPage: boolean }) {
  const router = useRouter();
  const { permitted, valid, tasks, loading } = useStaffWorkspace();
  const accounts = permitted('accounts');
  const accountList = useHeaderSearchPreset()?.list;
  const reportId = useLocation({ select: (location) => staffAddress(location.search).reportId });
  // Never substitute a public input while the requested private scope is starting or denied.
  if ((accountPage && (!accounts || !accountList)) || (reportPage && !tasks)) {
    if (loading || (accountPage && accounts)) return <div className="h-10" />;
    return (
      <ShellPathLink
        href={localizeHref('/search')}
        path="/search"
        search={{}}
        className="ui-control inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <Search aria-hidden className="size-4" />
        {m.header_search_global()}
      </ShellPathLink>
    );
  }

  const lookups: SearchLookup[] = [];
  if (accounts && !accountPage) {
    lookups.push({
      id: 'accounts',
      label: m.staff_accounts_query(),
      scopeLabel: m.staff_nav_account(),
      placeholder: m.staff_nav_lookup(),
      maxLength: 65,
      onSubmit(value) {
        if (!value || !valid(accounts)) return;
        void router.navigate({ href: localizeHref(staffHref({ view: 'accounts', q: value })) });
      },
    });
  }
  let primary: ListSearch | undefined;
  if (tasks) {
    const report: SearchLookup = {
      id: 'tasks',
      label: m.staff_nav_case(),
      pattern: '(?:[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}|(?:https?://|/).+)',
      maxLength: 8192,
      onSubmit(value) {
        if (!valid(tasks) || (!value && !reportPage)) return;
        const id = reportAddress(value);
        if (value && !id) return;
        void router.navigate({ href: localizeHref(staffHref({ view: 'tasks', ...(id ? { reportId: id } : {}) })) });
      },
    };
    if (reportPage) primary = { ...report, query: '', draftKey: reportId ?? '', spellCheck: false };
    else lookups.push(report);
  }
  return <ShellSearch primary={primary} lookups={lookups} />;
}
