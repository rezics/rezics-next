import { buttonVariants } from '@rezics/ui/shadcn/button';
import {
  ArrowLeft,
  BookOpen,
  ChartNoAxesColumn,
  CircleCheck,
  FilePenLine,
  History,
  Inbox,
  LayoutDashboard,
  type LucideIcon,
} from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { localizeHref } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '../shell/navigation-view';
import type { Days } from './activity';
import type { Scope } from './contract';
import { bookInsightsHref, queueHref } from './links';

type Props = { scope: Scope; days: Days; ready: boolean };
type Destination = [LucideIcon, string, string];

export function WorkspaceNavigation({ scope, days, ready }: Props) {
  const realm = scope.kind === 'realm';
  const links: Destination[] = realm
    ? [
        [Inbox, m.rw_insights_queue(), queueHref(scope.id, false)],
        [CircleCheck, m.moderation_workbench_queue_resolved(), queueHref(scope.id, true)],
      ]
    : [
        [LayoutDashboard, m.rw_studio_overview(), '/studio'],
        [BookOpen, m.rw_studio_works(), '/studio?books=1'],
        [FilePenLine, m.nav_drafts(), '/studio?section=drafts'],
        [History, m.rw_studio_history(), '/studio?section=history'],
      ];
  const current = realm
    ? '/insights/realms/' + scope.id + '?days=' + days
    : bookInsightsHref(
        days,
        scope.kind === 'inventory' ? undefined : scope.id,
        scope.kind === 'version' ? scope.revisionId : undefined,
      );
  const [back, label]: [string, string] = realm
    ? ready
      ? ['/realms/' + scope.id + '/manage?section=moderation', m.rw_insights_manage()]
      : ['/realms/' + scope.id, m.realm_claim_status_back()]
    : scope.kind === 'version'
      ? [bookInsightsHref(days, scope.id), m.rw_insights_book()]
      : scope.kind === 'book'
        ? [bookInsightsHref(days), m.rw_insights_switch_book()]
        : ['/studio', m.studio_title()];
  return (
    <>
      {ready && (
        <ShellContextNavigation workspace label={realm ? m.rw_realm_manage() : m.studio_title()}>
          <ul className="grid min-w-0 gap-1">
            {links.map(([Icon, name, href]) => (
              <li key={href}>
                <a className={shellNavigationLinkClass} href={localizeHref(href)}>
                  <Icon aria-hidden className="size-4 shrink-0" />
                  {name}
                </a>
              </li>
            ))}
            <li>
              <a className={shellNavigationLinkClass} aria-current="page" href={localizeHref(current)}>
                <ChartNoAxesColumn aria-hidden className="size-4 shrink-0" />
                {realm ? m.rw_activity_reports() : m.rw_insights_title()}
              </a>
            </li>
            <li className="mt-3 border-t border-sidebar-border pt-3">
              <a className={shellNavigationLinkClass} href={localizeHref(realm ? '/realms/' + scope.id : '/')}>
                <ArrowLeft aria-hidden className="size-4 shrink-0" />
                {realm ? m.realm_claim_status_back() : m.nav_home()}
              </a>
            </li>
          </ul>
        </ShellContextNavigation>
      )}
      <a
        className={buttonVariants({
          variant: 'ghost',
          className: '-ms-2 h-auto min-h-10 max-w-full px-2 text-start whitespace-normal pointer-coarse:min-h-11',
        })}
        href={localizeHref(back)}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        {label}
      </a>
    </>
  );
}
