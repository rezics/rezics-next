import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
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
  ListTreeIcon,
  MessagesSquareIcon,
  PaletteIcon,
  Settings2Icon,
  ShieldAlertIcon,
  ShieldBanIcon,
  TriangleAlertIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from 'lucide-react';
import { useOperationAdmission } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { ShellContextNavigation, useShellContextNavigationSelection } from '../../shell/contextual-navigation';
import { WorkspaceSectionButton } from '../../shell/workspace-section';
import { CommunityQueueLinks, useCommunityModerationAdvice } from '../../moderation/community/entry';
import { hasRealmCatalogue } from '../realm-context';
import { CommunityAvatar } from '../community-presentation-parts';
import { ContainerLifecyclePanel } from '../container-lifecycle-controls';
import type { CommunityVisitApplication } from '../contract/visit';
import { RealmMembersEntry } from '../members/entry';
import { ReadingScheduleEditor } from '../reading-schedule-view';
import { RealmBansPanel } from '../realm-bans-panel';
import { AnswerSettings } from '../realm-community/answer-settings';
import { RealmDiscussionSlowMode } from '../realm-community/publication-controls';
import { RetainedPanel } from './retained-panel';
import { RealmAppsEditor } from './apps-editor';
import { DiscussionFieldsEditor } from './discussion-fields/editor';
import { realmViewHref } from '../realm-community/views';
import { useRealmPageLifetime } from '../realm-page-lifetime';
import { realmPolicySummary } from '../realm-policy-fields';
import type { RealmPageData } from '../realm-page-model';
import { RealmAppearancePanel } from '../realm-presentation-panel';
import { RealmSetupEntry, useRealmSetupRead } from '../realm-setup-page';
import { managementOrigin, realmReturnPath, type managementSearch } from './address';
import { permittedSections, type Section } from './sections';

const labels = {
  overview: () => m.rw_realm_overview(),
  community: () => m.rw_realm_community(),
  bans: () => m.realm_bans_heading(),
  moderation: () => m.rw_realm_moderation(),
  publishing: () => m.rw_realm_publishing(),
  classification: () => m.rfm_title(),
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
  classification: ListTreeIcon,
  schedule: CalendarDaysIcon,
  settings: Settings2Icon,
  appearance: PaletteIcon,
  lifecycle: TriangleAlertIcon,
};
const outline = buttonVariants({ variant: 'outline', className: 'ui-control' });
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
  const admittedVisit = Boolean(
    connected &&
    lifetime?.matchesPage(page) &&
    lifetime.admission.credentialMode === 'session' &&
    realm.credentialMode === 'session' &&
    session.state === 'signed-in' &&
    session.subject &&
    lifetime.admission.sessionSubject === session.subject &&
    observation?.viewer.state === 'member' &&
    realm.presentation?.state !== 'hidden',
  );
  const orphaned = admittedVisit && realm.continuity?.ownershipState === 'orphaned';
  const currentRealm = admittedVisit && !realm.continuity?.governanceReadOnly && !orphaned;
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
  const readFields = useOperationAdmission('realm.discussion_classifications', undefined, true);
  const writeFields = useOperationAdmission('realm.discussion_fields_set', undefined, true);
  const classification = readFields === 'available' ? writeFields : readFields;
  const allowed = permittedSections(
    { manage, bans, reports, discussions },
    Boolean(head && schedule),
    hasRealmCatalogue(realm),
    classification === 'available' && Boolean(session.csrfToken),
  );
  const requested = search.section ?? 'overview';
  const selected = allowed.find((section) => section === requested);
  const needsClassification = manage && requested === 'classification';
  const checkingClassification = needsClassification && classification === 'unknown';
  const needsCatalogue = manage && requested === 'publishing' && realm.continuity?.contextId === null;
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

  const overviewLink =
    'flex min-h-10 min-w-0 items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring ui-touch-target';
  const sectionLink = (section: Section, detail?: ReactNode, variant?: 'return' | 'sidebar') => {
    const asReturn = variant === 'return';
    const Icon = asReturn ? ArrowLeftIcon : icons[section];
    const current = selected === section;
    return (
      <Link
        to="/realms/$id/manage"
        params={{ id: realm.id }}
        search={{ ...(section === 'overview' ? {} : { section }), ...(from ? { from } : {}) }}
        preload={false}
        activeOptions={{ exact: true }}
        aria-current={current ? 'page' : undefined}
        className={
          variant === 'sidebar'
            ? shellNavigationLinkClass
            : cn(
                overviewLink,
                asReturn &&
                  'hidden md:flex w-fit gap-2 px-0 text-muted-foreground hover:text-foreground hover:underline',
                current && 'bg-sidebar-accent text-sidebar-accent-foreground',
                detail && 'gap-4 px-0 py-3 text-base',
              )
        }
        onClick={(event) => {
          if (!authority.isCurrent()) {
            event.preventDefault();
            return;
          }
          if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
          choose(true, () => (title.current?.dataset.section === section ? title.current : null));
        }}
      >
        <Icon
          aria-hidden
          className={cn(
            'size-4 shrink-0 text-muted-foreground',
            asReturn && 'rtl:rotate-180',
            detail && 'size-5 self-start mt-0.5',
          )}
        />
        <span className="min-w-0">
          {asReturn ? m.rw_realm_manage() : labels[section]()}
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
  const visibility = realm.visibility === 'public' ? m.realm_setup_public() : m.realm_policy_private();
  const hasSchedule = allowed.includes('schedule');
  const groups: Section[][] = [
    ['overview', 'community', 'bans', 'moderation'],
    ['publishing', 'classification', 'schedule'],
    ['settings', 'appearance', 'lifecycle'],
  ];
  const insights = (placement: 'sidebar' | 'overview') => {
    const Row = placement === 'sidebar' ? 'li' : ListRow;
    const insightLink = placement === 'sidebar' ? shellNavigationLinkClass : overviewLink;
    return (
      <ul className="grid gap-1">
        {manage && (
          <Row>
            <Link
              className={insightLink}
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
          </Row>
        )}
        {manage && (
          <Row>
            <Link
              className={insightLink}
              to="/library/follow-counts"
              search={{ targetType: 'realm', targetId: realm.id }}
              preload={false}
              onClick={(event) => {
                if (!authority.isCurrent()) event.preventDefault();
              }}
            >
              <UserRoundCheckIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              {m.rwrealmcounts_followers()}
            </Link>
          </Row>
        )}
        {discussions && (
          <Row>
            <Link
              className={insightLink}
              to="/insights/realms/$realmId"
              params={{ realmId: realm.id }}
              preload={false}
              onClick={(event) => {
                if (!authority.isCurrent()) event.preventDefault();
              }}
            >
              <ChartNoAxesColumnIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              {manage ? m.rw_activity_reports() : m.rw_insights_title()}
            </Link>
          </Row>
        )}
      </ul>
    );
  };
  const details = next ? (
    <>
      <time dateTime={next.date} className="mt-1 block font-medium text-foreground">
        {new Intl.DateTimeFormat(locale, { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(next.date))}
      </time>
      <span className="mt-2 block text-xl font-semibold leading-snug tracking-tight text-foreground">
        {next.edition?.label || m.realm_reading_schedule_meeting()}
      </span>
      {next.reading && <span className="mt-1 line-clamp-3 leading-relaxed whitespace-pre-line">{next.reading}</span>}
    </>
  ) : (
    m.realm_reading_schedule_add()
  );

  function realmTitle(name: string) {
    return currentRealm && !restriction ? (
      <a
        className="hover:underline underline-offset-4"
        href={home}
        onClick={(event) => {
          if (!authority.isCurrent()) event.preventDefault();
        }}
      >
        {name}
      </a>
    ) : (
      name
    );
  }
  const sectionHeading = (
    <>
      <h1
        ref={title}
        data-section={selected}
        tabIndex={-1}
        className={cn(
          selected === 'appearance' && 'max-md:order-last max-md:w-full',
          'w-fit text-2xl font-semibold tracking-tight outline-none sm:text-3xl',
          (selected === 'bans' || selected === 'lifecycle') && 'sr-only',
        )}
      >
        {selected ? labels[selected]() : m.rw_realm_manage()}
      </h1>
      {selected && <WorkspaceSectionButton compact label={m.rw_realm_manage()} current={labels[selected]()} />}
    </>
  );
  const appearance = selected === 'appearance';
  return (
    <article
      data-slot="community-management-workspace"
      className="mx-auto w-full min-w-0 max-w-4xl space-y-6 text-foreground wrap-anywhere [&_button]:max-w-full [&_button]:whitespace-normal"
    >
      <header className="space-y-6">
        <div className={cn('flex flex-wrap items-center justify-between gap-2', !appearance && 'border-b pb-4')}>
          {appearance ? (
            sectionHeading
          ) : (
            <div className="flex min-w-0 flex-1 basis-44 items-center gap-3">
              <CommunityAvatar
                compact
                avatar={community?.avatar.state === 'available' ? community.avatar.value : null}
                name={realm.title}
                realmId={realm.id}
              />
              <div className="min-w-0">
                <p className="font-semibold leading-snug">{realmTitle(realm.title)}</p>
                {selected === 'bans'
                  ? sectionLink('overview', undefined, 'return')
                  : allowed.length > 0 && (
                      <p className="mt-0.5 hidden text-xs font-medium text-muted-foreground md:block">
                        {m.rw_realm_manage()}
                      </p>
                    )}
              </div>
            </div>
          )}
          {restriction !== 'removed' && (
            <a
              className={buttonVariants({ variant: 'ghost', className: 'ui-control' })}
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
        {!appearance && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">{sectionHeading}</div>
        )}
      </header>
      {allowed.length > 0 && (
        <ShellContextNavigation workspace label={m.rw_realm_manage()}>
          <div className="space-y-3">
            {groups.map((group) => {
              const links = group.filter((section) => allowed.includes(section));
              return (
                links.length > 0 && (
                  <ul key={group[0]} className="grid gap-1 border-sidebar-border not-first:border-t not-first:pt-3">
                    {links.map((section) => (
                      <li key={section}>{sectionLink(section, undefined, 'sidebar')}</li>
                    ))}
                  </ul>
                )
              );
            })}
            {(manage || discussions) && (
              <div className="border-t border-sidebar-border pt-3">
                {manage && (
                  <h3 className="mb-1 px-3 text-xs font-semibold text-muted-foreground">{m.rw_insights_title()}</h3>
                )}
                {insights('sidebar')}
              </div>
            )}
          </div>
        </ShellContextNavigation>
      )}
      {needsCatalogue && (
        <div className="space-y-3">
          <p role="status">{m.realm_catalogue_not_configured()}</p>
          {sectionLink('settings')}
        </div>
      )}
      {!selected && !recovering && !needsCatalogue && (
        <div className="space-y-3">
          <p role="status">
            {restriction === 'removed'
              ? m.container_lifecycle_removed_state()
              : restriction === 'orphaned' || orphaned
                ? m.realm_claim_orphaned()
                : !connected || advice.checking || checkingClassification
                  ? m.rw_realm_checking()
                  : needsClassification && classification === 'unavailable'
                    ? m.rfm_unavailable()
                    : m.access_denied()}
          </p>
          {connected && !advice.checking && !checkingClassification && !restriction && (
            <Button className="ui-control" variant="outline" onClick={() => void router.invalidate()}>
              {m.status_retry()}
            </Button>
          )}
        </div>
      )}
      {selected === 'overview' && (
        <div
          className={cn('grid min-w-0 gap-x-10 gap-y-6', manage && 'lg:grid-cols-[minmax(0,1.45fr)_minmax(14rem,1fr)]')}
        >
          {(manage || bans) && (
            <div className="min-w-0 space-y-4">
              {hasSchedule && (
                <ListRow as="div" className="border-b pb-3">
                  {sectionLink('schedule', details)}
                </ListRow>
              )}
              <ul className="grid gap-1">
                {manage && (
                  <ListRow>
                    {sectionLink(
                      'community',
                      community?.members.state === 'current'
                        ? m.board_community_members({ count: community.members.count })
                        : undefined,
                    )}
                  </ListRow>
                )}
                {allowed.includes('classification') && <ListRow>{sectionLink('classification')}</ListRow>}
                {manage && <ListRow>{sectionLink('settings', visibility)}</ListRow>}
                {manage && (
                  <ListRow>
                    {sectionLink(
                      'appearance',
                      community?.rules.state === 'none' && realm.nativeSource?.realm.presentation?.rules === null
                        ? m.realm_appearance_no_rules()
                        : undefined,
                    )}
                  </ListRow>
                )}
                {allowed.includes('publishing') && <ListRow>{sectionLink('publishing')}</ListRow>}
                {bans && !manage && <ListRow>{sectionLink('bans')}</ListRow>}
              </ul>
            </div>
          )}
          {(manage || reports || discussions) && (
            <div className="min-w-0 space-y-7 pt-3">
              {(manage || discussions) && (
                <section className="space-y-2">
                  <h2 className="text-lg font-semibold tracking-tight">{m.rw_insights_title()}</h2>
                  {insights('overview')}
                </section>
              )}
              {(reports || discussions || bans) && (
                <section className="space-y-3">
                  <h2 className="text-lg font-semibold tracking-tight">{m.rw_realm_moderation()}</h2>
                  <div className="flex flex-wrap items-center gap-3">
                    {discussionQueue}
                    {queue}
                    {bans && manage && sectionLink('bans')}
                  </div>
                </section>
              )}
            </div>
          )}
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
            <dt className="text-muted-foreground">{m.realm_policy_mode()}</dt>
            <dd>
              {realm.nativeSource
                ? realmPolicySummary({ visibility: realm.visibility, ...realm.nativeSource.realm })
                : visibility}
            </dd>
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
        {allowed.includes('classification') && session.subject && session.csrfToken && (
          <RetainedPanel active={selected === 'classification'}>
            <DiscussionFieldsEditor
              key={JSON.stringify([lifetime?.scopeKey, realm.id, realm.visibility, session.subject])}
              active={selected === 'classification'}
              protectedRealm={realm.visibility === 'protected'}
              isCurrent={authority.isCurrent}
              subject={session.subject}
              csrfToken={session.csrfToken}
              realmId={realm.id}
              coverSrc={application.coverSrc}
            />
          </RetainedPanel>
        )}
        {manage && session.subject && session.csrfToken && head && (
          <RetainedPanel active={selected === 'settings'}>
            <RealmAppsEditor
              key={JSON.stringify([lifetime?.scopeKey, realm.id, head, session.subject])}
              active={selected === 'settings'}
              isCurrent={authority.isCurrent}
              subject={session.subject}
              csrfToken={session.csrfToken}
              realmId={realm.id}
              head={head}
              appIds={realm.nativeSource?.realm.appIds ?? []}
            />
          </RetainedPanel>
        )}
        {manage && session.subject && (
          <RetainedPanel active={selected === 'community'}>
            {selected === 'community' && (
              <div className="flex flex-wrap items-center gap-4">
                <RealmMembersEntry realmId={realm.id} nativeCanManage={manage} appearance={false} setup={null} />
                <ResourceAccess resourceId={realm.id} />
                {bans && sectionLink('bans')}
              </div>
            )}
            {selected === 'community' && session.csrfToken && (
              <AnswerSettings
                key={JSON.stringify([authority.key, realm.id, session.subject])}
                placeId={realm.id}
                viewerId={session.subject}
                csrfToken={session.csrfToken}
                isCurrent={authority.isCurrent}
              />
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
              active={selected === 'schedule'}
              key={JSON.stringify([lifetime?.scopeKey, head])}
              application={application}
              realmId={realm.id}
              head={head}
              schedule={schedule}
            />
          </RetainedPanel>
        )}
        {manage && (
          <RetainedPanel active={selected === 'appearance'}>
            <RealmAppearancePanel
              active={selected === 'appearance'}
              realmId={realm.id}
              renderWorkspaceTitle={realmTitle}
            />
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
