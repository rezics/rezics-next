import {
  ChevronRight,
  LayoutDashboard,
  ArrowLeft,
  Flag,
  BadgeCheck,
  BookOpenCheck,
  ClipboardList,
  FileUp,
  Globe,
  History,
  KeyRound,
  Layers,
  ListChecks,
  ShieldCheck,
  UsersRound,
} from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ListRow, ListRowLink } from '@rezics/ui/list-row';
import { useRouter } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { ShellPathLink } from '../shell/path-link';
import { staffHref } from './address';
import { useStaffWorkspace, type Admitted } from './workspace';

export const destinations = {
  claims: {
    href: staffHref({ view: 'claims' }),
    label: m.realm_review_heading,
    description: m.realm_review_intro,
    icon: Flag,
  },
  workbench: {
    href: '/moderation/workbench',
    label: m.moderation_workbench_heading,
    description: m.rw_staff_workbench,
    icon: ShieldCheck,
  },
  directory: {
    href: '/moderation/workbench',
    label: m.moderation_directory_heading,
    description: m.rw_staff_directory,
    icon: Layers,
  },
  catalogue: {
    href: '/moderation/catalogue',
    label: m.moderation_manual_catalogue,
    description: m.rw_staff_catalogue,
    icon: BookOpenCheck,
  },
  verification: {
    href: '/review/account-verifications',
    label: m.av_review_title,
    description: m.rw_staff_verification,
    icon: BadgeCheck,
  },
  imports: { href: '/imports/review', label: m.prq_title, description: m.rw_staff_imports, icon: ClipboardList },
  publication: {
    href: '/catalogue/definitions/publish',
    label: m.definition_publication_title,
    description: m.rw_staff_publication,
    icon: FileUp,
  },
  exposure: { href: '/platform/exposure', label: m.exposure_title, description: m.rw_staff_exposure, icon: Globe },
  accounts: {
    href: staffHref({ view: 'accounts' }),
    label: m.staff_nav_accounts,
    description: m.staff_nav_accounts_detail,
    icon: UsersRound,
  },
  permissions: {
    href: staffHref({ view: 'permissions' }),
    label: m.staff_nav_permissions,
    description: m.staff_nav_permissions_detail,
    icon: KeyRound,
  },
  audit: {
    href: staffHref({ view: 'audit' }),
    label: m.staff_nav_audit,
    description: m.staff_nav_audit_detail,
    icon: History,
  },
  tasks: {
    href: staffHref({ view: 'tasks' }),
    label: m.staff_nav_tasks,
    description: m.staff_nav_tasks_detail,
    icon: ListChecks,
  },
} as const;

const sections = [
  { title: m.rw_staff_reviews, duties: ['tasks', 'moderation', 'catalogue', 'verification', 'claims'] },
  { title: m.staff_nav_catalogue, duties: ['imports', 'publication'] },
  { title: m.rw_staff_platform, duties: ['accounts', 'permissions', 'exposure', 'audit'] },
] as const;

export function useStaffGroups() {
  const { permitted, tasks } = useStaffWorkspace();
  return sections.flatMap(({ title, duties }) => {
    const links = duties.flatMap((key) => {
      const admission = key === 'tasks' ? tasks : permitted(key);
      if (!admission) return [];
      const destination = key === 'tasks' ? key : admission.destination;
      return [{ key, admission, ...destinations[destination] }];
    });
    return links.length ? [{ title, links }] : [];
  });
}

function useVisit() {
  const { valid } = useStaffWorkspace();
  const router = useRouter({ warn: false });
  return (event: MouseEvent<HTMLAnchorElement>, entry?: Admitted) => {
    if (entry && !valid(entry)) return event.preventDefault();
    if (
      !router ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const href = event.currentTarget.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    void router.navigate({ href });
  };
}

/** Keep the shell mounted on internal visits. Modified clicks still open a separate, scoped visit. */
export function StaffLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const visit = useVisit();
  return (
    <a href={localizeHref(href)} className={className} onClick={(event) => visit(event)}>
      {children}
    </a>
  );
}

const railLink = (current: boolean) =>
  buttonVariants({
    variant: current ? 'secondary' : 'ghost',
    className:
      'ui-control w-full min-w-0 justify-start gap-3 px-3 text-start whitespace-normal wrap-anywhere aria-[current=page]:font-semibold',
  });

export function StaffNavigation({ active }: { active: string }) {
  const visit = useVisit();
  const groups = useStaffGroups();
  return (
    <ShellContextNavigation workspace label={m.staff_nav_workspace()}>
      <div className="space-y-5">
        <ShellPathLink
          href={localizeHref('/platform/staff')}
          path="/platform/staff"
          search={{}}
          aria-current={active === 'overview' ? 'page' : undefined}
          className={railLink(active === 'overview')}
        >
          <LayoutDashboard aria-hidden />
          {m.staff_nav_overview()}
        </ShellPathLink>
        {groups.map(({ title, links }) => (
          <div key={title()} className="grid min-w-0 gap-1">
            <h3 className="mb-1 px-3 text-xs font-medium text-muted-foreground">{title()}</h3>
            {links.map(({ key, admission, href, icon: Icon, label }) => (
              <a
                key={key}
                href={localizeHref(href)}
                className={railLink(active === key)}
                aria-current={active === key ? 'page' : undefined}
                onClick={(event) => visit(event, admission)}
              >
                <Icon aria-hidden />
                {label()}
              </a>
            ))}
          </div>
        ))}
        <div className="border-t pt-2">
          <ShellPathLink href={localizeHref('/')} path="/" className={railLink(false)}>
            <ArrowLeft className="rtl:rotate-180" aria-hidden />
            {m.nav_home()}
          </ShellPathLink>
        </div>
      </div>
    </ShellContextNavigation>
  );
}

export function StaffDirectory() {
  const visit = useVisit();
  const groups = useStaffGroups();
  return (
    <section
      aria-label={m.staff_tools_title()}
      className="grid min-w-0 items-start gap-2 sm:gap-5 lg:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]"
    >
      {groups.map(({ title, links }) => (
        <div key={title()} className="border-t pt-2 sm:pt-4">
          <h2 className="mb-1 text-sm font-semibold text-muted-foreground">{title()}</h2>
          <ul className="grid min-w-0">
            {links.map(({ key, admission, href, label, icon: Icon, description }) => (
              <ListRow key={key} className="flex min-w-0 items-start gap-2 py-2.5">
                <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 sm:space-y-1">
                  <h3 className="flex flex-wrap items-baseline gap-x-3 font-semibold">
                    {label()}
                    {admission.destination === 'verification' && (
                      <span className="text-sm font-normal tabular-nums text-muted-foreground">
                        {m.av_pending()} {admission.pending}
                        {admission.more ? '+' : ''}
                      </span>
                    )}
                  </h3>
                  <p
                    id={`staff-${key}`}
                    className={
                      key === 'accounts'
                        ? 'text-sm text-muted-foreground'
                        : 'sr-only text-sm text-muted-foreground sm:not-sr-only'
                    }
                  >
                    {description()}
                  </p>
                </div>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 self-center text-muted-foreground rtl:rotate-180"
                />
                <ListRowLink
                  href={localizeHref(href)}
                  aria-describedby={`staff-${key}`}
                  onClick={(event) => visit(event, admission)}
                >
                  {label()}
                </ListRowLink>
              </ListRow>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
