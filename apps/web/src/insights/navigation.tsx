import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import {
  ArrowLeft,
  BookOpen,
  ChartNoAxesColumn,
  CircleCheck,
  FilePenLine,
  History,
  Inbox,
  LayoutDashboard,
  MessagesSquare,
  type LucideIcon,
} from 'lucide-react';
import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { productName } from '../shell/product-navigation';
import { m } from '../paraglide/messages.js';
import { getLocale, localizeHref } from '../paraglide/runtime.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import type { Days } from './activity';
import type { Result, Scope } from './contract';
import { bookInsightsHref, queueHref } from './links';

type Selection = { range: 'current' | 'previous'; day: number | null; action: string };
type Origin = {
  reader: string;
  days: Days;
  source: string;
  sourceKey: string;
  target: string;
  targetKey: string;
  selection: Selection;
};

// One pair of local history entries. No rows, authorization or return data travel with the destination.
const origins = new WeakMap<AnyRouter, Origin>();

function ordinary(event: MouseEvent, link: HTMLAnchorElement) {
  return (
    !event.defaultPrevented &&
    event.button === 0 &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    (!link.target || link.target === '_self') &&
    !link.hasAttribute('download')
  );
}

function matches(origin: Origin, router: AnyRouter, reader: string, days: Days) {
  const { href, state } = router.history.location;
  return (
    origin.reader === reader &&
    origin.days === days &&
    origin.source === href &&
    origin.sourceKey === state.__TSR_key
  );
}

export type RecordVisit = ReturnType<typeof useRecordVisit>;

export function useRecordVisit(reader: string, days: Days, result: Result | null) {
  const router = useRouter();
  const root = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const [arrival, setArrival] = useState(() => {
    const origin = origins.get(router);
    return origin && matches(origin, router, reader, days) ? origin : undefined;
  });
  const returning = arrival && matches(arrival, router, reader, days) && origins.get(router) === arrival;

  useLayoutEffect(() => {
    if (!arrival) return;
    const page = root.current;
    if (!page) return;
    const document = page.ownerDocument;
    const resting = () => document.activeElement === document.body || document.activeElement?.id === 'main-content';
    if (!returning || result) {
      if (origins.get(router) === arrival) origins.delete(router);
      setArrival(undefined);
      if (returning && (result?.kind === 'book' || result?.kind === 'realm') && !moved.current && resting()) {
        const action = Array.from(page.querySelectorAll<HTMLAnchorElement>('a[data-content-item-link]')).find(
          (link) => link.dataset.contentItemLink === arrival.selection.action,
        );
        const target = action ?? page.querySelector<HTMLElement>('[data-event-heading]');
        target?.focus({ preventScroll: true });
        target?.scrollIntoView?.({ block: 'nearest' });
      }
      return;
    }
    const cancel = () => {
      moved.current = true;
    };
    const focus = () => {
      if (!resting()) cancel();
    };
    document.addEventListener('focusin', focus, true);
    document.addEventListener('keydown', cancel, true);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('wheel', cancel, true);
    return () => {
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('keydown', cancel, true);
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('wheel', cancel, true);
    };
  }, [router, arrival, result, returning]);

  function open(event: MouseEvent, range: Selection['range'], day: number | null) {
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[data-content-item-link]') : null;
    const action = link?.dataset.contentItemLink;
    const target = link?.getAttribute('href');
    if (!link || !action || !target || !ordinary(event, link)) return;
    const from = router.history.location;
    const sourceKey = from.state.__TSR_key;
    const resolved = router.state.resolvedLocation;
    if (!sourceKey || !resolved || sourceKey !== resolved.state.__TSR_key || from.href !== resolved.publicHref) return;
    event.preventDefault();
    origins.delete(router);
    const stop = router.history.subscribe(({ location, action: navigation }) => {
      stop();
      const targetKey = location.state.__TSR_key;
      if (
        navigation.type === 'PUSH' &&
        targetKey &&
        location.href === target &&
        location.state.__TSR_index === from.state.__TSR_index + 1
      )
        origins.set(router, {
          reader,
          days,
          source: from.href,
          sourceKey,
          target,
          targetKey,
          selection: { range, day, action },
        });
    });
    void router.navigate({ href: target }).finally(stop);
  }

  function back(event: MouseEvent<HTMLAnchorElement>) {
    const origin = origins.get(router);
    const { href, state } = router.history.location;
    if (
      origin?.reader === reader &&
      origin.targetKey === state.__TSR_key &&
      origin.target === href &&
      ordinary(event, event.currentTarget) &&
      router.history.canGoBack()
    ) {
      event.preventDefault();
      router.history.back();
    }
  }

  return { root, open, back, selection: returning ? arrival?.selection : undefined };
}

type Props = { scope: Scope; days: Days; ready: boolean; visit: RecordVisit | undefined };
type Destination = [LucideIcon, string, string];

type Rail =
  | { realmId: string; activity: string; conversations?: never }
  | { realmId?: never; activity: string; conversations?: string };

export function InsightsRail({ realmId, activity, conversations }: Rail) {
  const links: Destination[] = realmId
    ? [
        [Inbox, m.rw_insights_queue(), queueHref(realmId, false)],
        [CircleCheck, m.moderation_workbench_queue_resolved(), queueHref(realmId, true)],
        [ChartNoAxesColumn, m.rw_activity_reports(), activity],
      ]
    : [
        [LayoutDashboard, m.rw_studio_overview(), '/studio'],
        [BookOpen, m.rw_studio_works(), '/studio?books=1'],
        [FilePenLine, m.nav_drafts(), '/studio?section=drafts'],
        [History, m.rw_studio_history(), '/studio?section=history'],
        [ChartNoAxesColumn, m.rw_insights_title(), activity],
        [MessagesSquare, m.rwcreatorreply_title(), conversations ?? '/insights/conversations'],
      ];
  return (
    <ShellContextNavigation workspace label={realmId ? m.rw_realm_manage() : productName('studio', getLocale())}>
      <ul className="grid min-w-0 gap-1">
        {links.map(([Icon, name, href]) => (
          <li key={href}>
            <a
              className={shellNavigationLinkClass}
              aria-current={href === (conversations ?? activity) ? 'page' : undefined}
              href={localizeHref(href)}
            >
              <Icon aria-hidden className="size-4 shrink-0" />
              <span className="min-w-0 wrap-anywhere">{name}</span>
            </a>
          </li>
        ))}
        <li className="mt-3 border-t border-sidebar-border pt-3">
          <a className={shellNavigationLinkClass} href={localizeHref(realmId ? '/realms/' + realmId : '/')}>
            <ArrowLeft aria-hidden className="size-4 shrink-0" />
            {realmId ? m.realm_claim_status_back() : m.nav_home()}
          </a>
        </li>
      </ul>
    </ShellContextNavigation>
  );
}

export function WorkspaceNavigation({ scope, days, ready, visit }: Props) {
  const realm = scope.kind === 'realm';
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
        : ['/studio', productName('studio', getLocale())];
  return (
    <>
      {ready && (realm ? <InsightsRail realmId={scope.id} activity={current} /> : <InsightsRail activity={current} />)}
      <a
        className={buttonVariants({
          variant: 'ghost',
          className: 'ui-control -ms-2 px-2 text-start',
        })}
        href={localizeHref(back)}
        onClick={scope.kind === 'version' && ready ? visit?.back : undefined}
      >
        <ArrowLeft aria-hidden className="size-4 shrink-0" />
        {label}
      </a>
    </>
  );
}
