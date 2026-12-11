import { Link, useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ListRow } from '@rezics/ui/list-row';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import {
  ArrowLeftIcon,
  ChartNoAxesColumnIcon,
  CalendarDaysIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  LayoutDashboardIcon,
  MessagesSquareIcon,
  PaletteIcon,
  Settings2Icon,
  ShieldAlertIcon,
  ShieldBanIcon,
  TriangleAlertIcon,
  UsersIcon,
} from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../../shell/contextual-navigation';
import { CommunityQueueLinks, useCommunityModerationAdvice } from '../../moderation/community/entry';
import { ContainerLifecyclePanel } from '../container-lifecycle-controls';
import type { CommunityVisitApplication } from '../contract/visit';
import { RealmMembersEntry } from '../members/entry';
import { ReadingScheduleEditor } from '../reading-schedule-view';
import { RealmBansPanel } from '../realm-bans-panel';
import { RealmDiscussionSlowMode } from '../realm-community/publication-controls';
import { RetainedPanel } from './retained-panel';
import { realmViewHref } from '../realm-community/views';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import type { RealmPageData } from '../realm-page-model';
import { RealmAppearancePanel } from '../realm-presentation-panel';
import { RealmSetupEntry, useRealmSetupRead } from '../realm-setup-page';
import { managementOrigin, permittedSections, realmReturnPath, type managementSearch, type Section } from './address';

const labels = {
  overview: () => m.rw_realm_overview(),
  community: () => m.rw_realm_community(),
  bans: () => m.realm_bans_heading(),
  moderation: () => m.rw_realm_moderation(),
  publishing: () => m.rw_realm_publishing(),
  schedule: () => m.realm_reading_schedule_heading(),
  settings: () => m.realm_view_settings(),
  appearance: () => m.realm_appearance_heading(),
  lifecycle: () => m.container_lifecycle_realm(),
};
const icons = {
  overview: LayoutDashboardIcon,
  community: UsersIcon,
  bans: ShieldBanIcon,
  moderation: ShieldAlertIcon,
  publishing: ClipboardListIcon,
  schedule: CalendarDaysIcon,
  settings: Settings2Icon,
  appearance: PaletteIcon,
  lifecycle: TriangleAlertIcon,
};
const outline = buttonVariants({ variant: 'outline', className: 'h-auto min-h-10 max-w-full whitespace-normal' });
const idle = () => () => {};
const inactive = () => false;

function SetupLink({ realmId }: { realmId: string }) {
  const setup = useRealmSetupRead(realmId);
  if (!setup) return <p role="status">{m.rw_realm_checking()}</p>;
  if (setup.kind === 'failure' && setup.reason !== 'denied') return <p role="status">{m.realm_setup_unavailable()}</p>;
  if (setup.kind !== 'ready' || setup.realm?.id !== realmId || !Object.values(setup.permitted).some(Boolean))
    return <p role="status">{m.access_denied()}</p>;
  return <RealmSetupEntry realmId={realmId} read={setup} />;
}

export function RealmManagement({
  page,
  application,
  search,
}: {
  page: RealmPageData;
  application: CommunityVisitApplication;
  search: ReturnType<typeof managementSearch>;
}) {
  const { realm } = page;
  const { session, locale, Departure, ResourceAccess } = application;
  const lifetime = useRealmPageLifetime();
  const connected = useSyncExternalStore(lifetime?.subscribe ?? idle, lifetime?.current ?? inactive, inactive);
  const observation = realm.nativeObservation;
  const [restriction, restrict] = useState<'removed' | 'orphaned'>();
  const currentRealm = Boolean(
    connected &&
    lifetime?.matchesPage(page) &&
    lifetime.admission.credentialMode === 'session' &&
    realm.credentialMode === 'session' &&
    session.state === 'signed-in' &&
    session.subject &&
    lifetime.admission.sessionSubject === session.subject &&
    observation?.viewer.state === 'member' &&
    realm.presentation?.state !== 'hidden' &&
    !realm.continuity?.governanceReadOnly &&
    realm.continuity?.ownershipState !== 'orphaned',
  );
  const active = currentRealm && !restriction;
  // Preserve the original removal receipt and recovery link while retiring all other tools.
  const recovering = currentRealm && restriction === 'removed' && observation?.actions.manage === 'admitted';
  const advice = useCommunityModerationAdvice({ realmId: realm.id, active, visit: lifetime?.scopeKey ?? '' });
  const manage = active && observation?.actions.manage === 'admitted';
  const bans = active && advice.banRealmId === realm.id;
  const reports = active && advice.targets.some((target) => target.kind === 'realm' && target.id === realm.id);
  const discussions = active && advice.discussionRealmId === realm.id;
  const head = realm.nativeSource?.realm.headRevisionId;
  const schedule = realm.readingSchedule;
  const allowed = permittedSections({ manage, bans, reports, discussions }, Boolean(head && schedule));
  const requested = search.section ?? 'overview';
  const selected = allowed.find((section) => section === requested);
  const from = managementOrigin(search.from, realm, locale);
  const home = realmReturnPath(realm, locale);
  const navigate = useNavigate();
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const choose = useShellContextNavigationSelection(lifetime ?? undefined);
  const authority = useMemo(
    () => ({ key: lifetime?.scopeKey ?? '', isCurrent: () => !!lifetime?.current() && lifetime.matchesPage(page) }),
    [lifetime, page],
  );
  const onRestriction = useCallback((next: 'removed' | 'orphaned') => restrict(next), []);

  useLayoutEffect(() => {
    if (!connected || !lifetime?.current()) return;
    const focus = document.activeElement;
    if (focus === document.body || focus?.id === 'main-content' || focus?.closest('[hidden], [inert]'))
      title.current?.focus({ preventScroll: true });
  }, [connected, requested, lifetime]);

  const sectionLink = (section: Section, detail?: ReactNode) => {
    const Icon = icons[section];
    const current = selected === section;
    return (
      <Link
        to="/realms/$id/manage"
        params={{ id: realm.id }}
        search={{ ...(section === 'overview' ? {} : { section }), ...(from ? { from } : {}) }}
        preload={false}
        activeOptions={{ exact: true }}
        aria-current={current ? 'page' : undefined}
        className={cn(
          'flex min-h-10 min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11',
          current && 'bg-sidebar-accent text-sidebar-accent-foreground',
        )}
        onClick={(event) => {
          if (!authority.isCurrent()) {
            event.preventDefault();
            return;
          }
          if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          choose(true, () => (title.current?.dataset.section === section ? title.current : null));
        }}
      >
        <Icon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0">
          {labels[section]()}
          {detail && <span className="mt-1 block text-sm font-normal text-muted-foreground">{detail}</span>}
        </span>
        {detail && <ChevronRightIcon aria-hidden className="ms-auto size-4 shrink-0" />}
      </Link>
    );
  };

  const community = realm.presentation?.state === 'available' ? realm.presentation.value : null;
  const queue = reports && <CommunityQueueLinks targets={[{ kind: 'realm', id: realm.id }]} />;
  const discussionQueue = discussions && (
    <Link
      className={outline}
      to="/moderation/workbench"
      search={{ place: realm.id, realm: realm.id, queue: 'reports' }}
    >
      {m.rw_realm_discussion_reports()}
    </Link>
  );
  const today = new Date().toISOString().slice(0, 10);
  const next = schedule?.filter((event) => event.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const details = next ? (
    <>
      <time dateTime={next.date}>
        {new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(next.date))}
      </time>
      {' · '}
      {next.edition?.label || next.reading || m.realm_reading_schedule_meeting()}
    </>
  ) : (
    m.realm_reading_schedule_add()
  );

  return (
    <article
      data-slot="community-management-workspace"
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 text-foreground wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal"
    >
      <header className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
          <p className="min-w-0 font-medium">{realm.title}</p>
          {restriction !== 'removed' && (
            <a
              className={buttonVariants({ variant: 'ghost', className: 'h-auto min-h-10 whitespace-normal' })}
              href={from ?? home}
              onClick={(event) => {
                if (!authority.isCurrent()) {
                  event.preventDefault();
                  return;
                }
                if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
                event.preventDefault();
                void navigate({ href: from ?? home });
              }}
            >
              <ArrowLeftIcon aria-hidden />
              {m.rw_realm_view()}
            </a>
          )}
        </div>
        <h1
          ref={title}
          data-section={selected}
          tabIndex={-1}
          className={cn(
            'text-2xl font-semibold tracking-tight focus-visible:outline-ring',
            (selected === 'appearance' || selected === 'bans' || selected === 'lifecycle') && 'sr-only',
          )}
        >
          {selected ? labels[selected]() : m.rw_realm_manage()}
        </h1>
      </header>
      {allowed.length > 0 && (
        <ShellContextNavigation workspace label={m.rw_realm_manage()}>
          <ul className="grid gap-1">
            {allowed.map((section) => (
              <ListRow
                key={section}
                className={cn(
                  (section === 'schedule' ||
                    section === 'appearance' ||
                    section === 'lifecycle' ||
                    (section === 'bans' && manage)) &&
                    'ps-4',
                )}
              >
                {sectionLink(section)}
              </ListRow>
            ))}
            {manage && (
              <ListRow>
                <Link
                  className="flex min-h-10 items-center gap-3 px-2 py-2 text-sm font-medium wrap-anywhere pointer-coarse:min-h-11"
                  to="/insights/participation/$realmId"
                  params={{ realmId: realm.id }}
                  search={from ? { from } : {}}
                  preload={false}
                  onClick={(event) => {
                    if (!authority.isCurrent()) event.preventDefault();
                  }}
                >
                  <MessagesSquareIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  {m.rw_activity_title()}
                </Link>
              </ListRow>
            )}
            {discussions && (
              <ListRow>
                <Link
                  className="flex min-h-10 items-center gap-3 px-2 py-2 text-sm font-medium wrap-anywhere pointer-coarse:min-h-11"
                  to="/insights/realms/$realmId"
                  params={{ realmId: realm.id }}
                  preload={false}
                >
                  <ChartNoAxesColumnIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  {manage ? m.rw_activity_reports() : m.rw_insights_title()}
                </Link>
              </ListRow>
            )}
          </ul>
        </ShellContextNavigation>
      )}
      {!selected && !recovering && (
        <div className="space-y-3">
          <p role="status">
            {restriction === 'removed'
              ? m.container_lifecycle_removed_state()
              : restriction === 'orphaned'
                ? m.container_lifecycle_orphaned()
                : !connected || advice.checking
                  ? m.rw_realm_checking()
                  : m.access_denied()}
          </p>
          {connected && !advice.checking && !restriction && (
            <Button variant="outline" onClick={() => void router.invalidate()}>
              {m.status_retry()}
            </Button>
          )}
        </div>
      )}
      {selected === 'overview' && (
        <div className="space-y-5">
          {(reports || discussions) && (
            <div className="flex flex-wrap gap-3">
              {discussionQueue}
              {queue}
            </div>
          )}
          <ul className="space-y-2">
            {allowed.includes('schedule') && <ListRow>{sectionLink('schedule', details)}</ListRow>}
            {manage && community?.rules.state === 'none' && realm.nativeSource?.realm.presentation?.rules === null && (
              <ListRow>{sectionLink('appearance', m.realm_appearance_no_rules())}</ListRow>
            )}
            {manage && (
              <ListRow>
                {sectionLink(
                  'community',
                  community?.members.state === 'current'
                    ? m.board_community_members({ count: community.members.count })
                    : m.board_community_members_unknown(),
                )}
              </ListRow>
            )}
            {bans && <ListRow>{sectionLink('bans')}</ListRow>}
            {manage && (
              <ListRow>
                {sectionLink(
                  'settings',
                  realm.visibility === 'public' ? m.realm_setup_public() : m.realm_setup_protected(),
                )}
              </ListRow>
            )}
          </ul>
        </div>
      )}
      {selected === 'moderation' && (
        <div className="flex flex-wrap gap-3">
          {discussionQueue}
          {discussions && (
            <Link
              className={outline}
              to="/moderation/workbench"
              search={{ place: realm.id, realm: realm.id, queue: 'appeals' }}
            >
              {m.moderation_workbench_queue_appeals()}
            </Link>
          )}
          {queue}
          {reports && (
            <Link
              className={outline}
              to="/moderation/workbench"
              search={{ scope: 'realm', container: realm.id, queue: 'resolved' }}
            >
              {m.moderation_workbench_queue_resolved()}
            </Link>
          )}
        </div>
      )}
      {selected === 'publishing' && (
        <div className="flex flex-wrap gap-3">
          <a className={outline} href={realmViewHref(home, 'publications')}>
            {m.realm_published_heading()}
          </a>
          <Link className={outline} to="/realms/$id/questions" params={{ id: realm.id }}>
            {m.realm_question_management_link()}
          </Link>
          {allowed.includes('schedule') && sectionLink('schedule')}
        </div>
      )}
      {selected === 'settings' && (
        <div className="space-y-4">
          <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{m.realm_setup_visibility()}</dt>
            <dd>{realm.visibility === 'public' ? m.realm_setup_public() : m.realm_setup_protected()}</dd>
            {realm.address && (
              <>
                <dt className="text-muted-foreground">{m.realm_setup_address()}</dt>
                <dd>{realm.address}</dd>
              </>
            )}
          </dl>
          <SetupLink realmId={realm.id} />
          {sectionLink('appearance')}
        </div>
      )}
      <Departure>
        {manage && session.subject && (
          <RetainedPanel active={selected === 'community'}>
            {selected === 'community' && (
              <div className="flex flex-wrap items-center gap-4">
                <RealmMembersEntry realmId={realm.id} nativeCanManage={manage} appearance={false} setup={null} />
                <ResourceAccess resourceId={realm.id} />
                {bans && sectionLink('bans')}
              </div>
            )}
            <RealmDiscussionSlowMode placeId={realm.id} viewerId={session.subject} authority={authority} />
          </RetainedPanel>
        )}
        {bans && (
          <RetainedPanel active={selected === 'bans'}>
            <RealmBansPanel realmId={realm.id} />
          </RetainedPanel>
        )}
        {manage && schedule && head && (
          <RetainedPanel active={selected === 'schedule'}>
            <ReadingScheduleEditor
              key={head}
              application={application}
              realmId={realm.id}
              head={head}
              schedule={schedule}
            />
          </RetainedPanel>
        )}
        {manage && (
          <RetainedPanel active={selected === 'appearance'}>
            <RealmAppearancePanel realmId={realm.id} workspace />
          </RetainedPanel>
        )}
        {(manage || recovering) && (
          <RetainedPanel active={recovering || selected === 'lifecycle'}>
            <ContainerLifecyclePanel
              target={{ kind: 'realm', id: realm.id }}
              title={realm.title}
              onRestriction={onRestriction}
            />
          </RetainedPanel>
        )}
      </Departure>
    </article>
  );
}
