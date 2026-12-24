import { ArrowLeft } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellPathLink } from '../shell/path-link';
import { staffHref } from '../staff/address';
import { useStaffDuty } from '../staff/workspace';
import { routedId } from './resource-access/data';

export function InterventionReturn({ accountId }: { accountId: string }) {
  const staff = useStaffDuty('accounts') && routedId(accountId);
  const path = staff ? '/platform/staff' : routedId(accountId) ? (`/accounts/${accountId}` as const) : '/accounts';
  const search = staff ? { view: 'accounts' as const, q: accountId } : undefined;
  return (
    <ShellPathLink
      path={path}
      search={search ?? {}}
      href={localizeHref(search ? staffHref(search) : path)}
      className="inline-flex ui-control items-center gap-2 text-sm font-medium text-muted-foreground hover:underline"
    >
      <ArrowLeft aria-hidden className="size-4 rtl:rotate-180" />
      {staff ? m.staff_nav_accounts() : m.managed_detail_title()}
    </ShellPathLink>
  );
}
