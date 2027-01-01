import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useAdmittedWindow } from '../../../search/use-admitted-page-trail';
import { pathManagerHref } from '../../../paths/address';
import { websiteSignInHref } from '../../../session/return-target';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Trash2, Files, Globe2, Link2, LockKeyhole, Plus, RefreshCw } from 'lucide-react';
import { pickZoneName } from '@rezics/composition';
import { SiteAvatar } from './site-avatar';
import { useRestoreClock } from './restore-clock';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@rezics/ui/shadcn/alert-dialog';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ContentItem } from '@rezics/ui/content-item';
import { cn } from '@rezics/ui/utils';
import { ShellPathLink } from '../../../shell/path-link';
import { PageHeading } from '../../../shell/page-heading';
import { m } from '../../../paraglide/messages.js';
import { LayoutIdentity, type LayoutSummary } from './layout-summary';
import { DuplicateZone } from './create';
import { ZoneFeedback, useSettlementFocus, type KeyboardActivation } from './feedback';
import { hasValidOwnerCsrfToken, type OwnerCapture, type OwnerLifetime } from '../editor/owner-lifetime';
import {
  editorHref,
  listHref,
  zonePaths,
  type CommandOutcome,
  type DuplicateCommand,
  type Failure,
  type LifecycleCommand,
  type ListInput,
  type ListOutcome,
  type OwnedZone,
} from './model';

export type WorkspaceProps = {
  locale: string;
  input: ListInput;
  outcome: ListOutcome | null;
  owner?: OwnerLifetime;
  onChange: (command: LifecycleCommand, capture?: OwnerCapture) => Promise<CommandOutcome>;
  onReload: () => void | Promise<void>;
  replaceEmpty?: (cursor: string) => void;
  duplicateLayout?: {
    submit: (command: DuplicateCommand, capture?: OwnerCapture) => Promise<CommandOutcome>;
    navigate: (href: string) => void;
  };
};

// Official control size, with wrapping for complete labels.
const ownerControlClassName = 'ui-control min-w-0 text-center';
const ownerFeedbackClassName =
  'min-w-0 [overflow-wrap:anywhere] [&_[role=alert]_:is(a,button)]:inline-flex [&_[role=alert]_:is(a,button)]:h-auto [&_[role=alert]_:is(a,button)]:max-w-full [&_[role=alert]_:is(a,button)]:items-center [&_[role=alert]_:is(a,button)]:whitespace-normal';

function DeleteZone({
  zone,
  locale,
  disabled,
  onConfirm,
  captureActivation,
  isCurrent,
}: {
  zone: OwnedZone;
  locale: string;
  disabled: boolean;
  onConfirm: (activation: KeyboardActivation | null) => void;
  captureActivation: (event?: { detail: number }, restoreTo?: HTMLElement | null) => KeyboardActivation | null;
  isCurrent: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = { locale: locale as never };
  const title = pickZoneName(zone, locale).text || m.zones_owner_unnamed({}, options);
  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (isCurrent()) setOpen(value);
      }}
    >
      <AlertDialogTrigger
        render={
          <Button
            title={m.zones_owner_trash_action({}, options)}
            ref={trigger}
            className="ui-control-sm min-w-0 text-center text-muted-foreground hover:text-destructive"
            size="sm"
            variant="ghost"
            disabled={disabled}
          />
        }
      >
        <Trash2 aria-hidden="true" />
        <span className="sr-only">{m.zones_owner_trash_action({}, options)}</span>
      </AlertDialogTrigger>
      <AlertDialogContent className="min-w-0">
        <AlertDialogHeader className="min-w-0 *:min-w-0 *:max-w-full">
          <AlertDialogTitle className="whitespace-normal [overflow-wrap:anywhere]">
            {m.zones_owner_confirm_title({ title }, options)}
          </AlertDialogTitle>
          <div className="[&_div]:justify-center sm:[&_div]:justify-start">
            <LayoutIdentity zone={zone} locale={locale} identify compact />
          </div>
          <AlertDialogDescription className="whitespace-normal [overflow-wrap:anywhere]">
            {m.zones_owner_confirm_description({}, options)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="min-w-0 sm:flex-wrap">
          <AlertDialogCancel
            className={ownerControlClassName}
            onClick={(event) => {
              if (!isCurrent()) event.preventDefault();
            }}
          >
            {m.zones_owner_cancel({}, options)}
          </AlertDialogCancel>
          <AlertDialogAction
            className={ownerControlClassName}
            variant="destructive"
            onClick={(event) => {
              if (!isCurrent()) {
                event.preventDefault();
                return;
              }
              setOpen(false);
              onConfirm(captureActivation(event, trigger.current));
            }}
          >
            {m.zones_owner_trash_action({}, options)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const noSubscription = () => () => {};
const fixtureSnapshot = () => null;
export function ZonesOwnerWorkspace(props: WorkspaceProps) {
  const snapshot = useSyncExternalStore(
    props.owner?.subscribe ?? noSubscription,
    props.owner?.snapshot ?? fixtureSnapshot,
    props.owner?.snapshot ?? fixtureSnapshot,
  );
  return <OwnerVisit key={snapshot?.incarnation ?? 'fixture'} {...props} />;
}

function OwnerVisit({
  locale,
  input,
  outcome,
  owner,
  onChange,
  onReload,
  replaceEmpty,
  duplicateLayout,
}: WorkspaceProps) {
  const options = { locale: locale as never };
  const settlementFocus = useSettlementFocus();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const retained = useRef<LifecycleCommand | null>(null);
  const retryFocus = useRef<KeyboardActivation | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const outcomeRegion = useRef<HTMLElement>(null);
  const [pending, setPending] = useState<LifecycleCommand | null>(null);
  const [attempted, setAttempted] = useState<{ command: LifecycleCommand; zone: OwnedZone | null } | null>(null);
  const [checked, setChecked] = useState<CommandOutcome | null>(null);
  const [result, setResult] = useState<CommandOutcome | null>(null);
  const [duplicate, setDuplicate] = useState<{
    source: LayoutSummary;
    name: ReturnType<typeof pickZoneName>;
    admission: OwnerCapture | null | undefined;
  } | null>(null);
  const [reloadFailure, setReloadFailure] = useState<Failure | null>(null);
  const paths = zonePaths(locale);
  const number = new Intl.NumberFormat(locale);
  const capture = owner?.capture();
  const currentRead = !owner || owner.owns(outcome?.ownerObservation);
  const visibleOutcome = owner && !currentRead ? null : outcome;
  const now = useRestoreClock(input.deleted && visibleOutcome?.kind === 'ready' ? visibleOutcome.page.zones : []);

  async function submit(
    command: LifecycleCommand,
    activation: KeyboardActivation | null = null,
    zone: OwnedZone | null = null,
  ) {
    const admission = capture;
    if (owner && !owner.isCurrent(admission)) return;
    if (owner && (!admission || !hasValidOwnerCsrfToken(admission.csrfToken) || !owner.owns(outcome?.ownerObservation)))
      return;
    if (inFlight.current || (retained.current && retained.current !== command)) return;
    const original = retained.current ?? structuredClone(command);
    retained.current = original;
    setAttempted({ command: original, zone });
    setReloadFailure(null);
    inFlight.current = true;
    setBusy(true);
    setPending(original);
    let changed: CommandOutcome;
    let received = true;
    try {
      changed = await onChange(structuredClone(original), admission ?? undefined);
    } catch {
      changed = { kind: 'unavailable' };
      received = false;
    }
    const ownerCurrent = !owner || owner.isCurrent(admission);
    const responseMatches =
      !owner ||
      !received ||
      (!!admission &&
        changed.ownerObservation?.reader === admission.observation.reader &&
        changed.ownerObservation?.admission === admission.observation.admission);
    if (!ownerCurrent || !responseMatches) {
      owner?.retire(admission ?? undefined);
      return;
    }
    setChecked(null);
    setResult(changed);
    // Delivery uncertainty retains the original CAS and key; reload never silently retries a command.
    if (changed.kind !== 'unavailable') {
      retained.current = null;
      setPending(null);
    }
    inFlight.current = false;
    setBusy(false);
    settlementFocus.focusResult(
      () => outcomeRegion.current,
      activation,
      () => !owner || owner.isCurrent(admission),
    );
    if (changed.kind === 'saved') {
      try {
        if (!owner || owner.isCurrent(admission)) await onReload();
      } catch {
        if (!owner || owner.isCurrent(admission))
          setReloadFailure({ kind: 'unavailable', ...(admission ? { ownerObservation: admission.observation } : {}) });
      }
    }
  }

  const zones = visibleOutcome?.kind === 'ready' ? visibleOutcome.page.zones : [];
  const { pending: following, cycle } = useAdmittedWindow(
    JSON.stringify([locale, input.deleted, capture?.sessionSignature]),
    input.cursor,
    visibleOutcome?.kind === 'ready' ? visibleOutcome.page.next : null,
    visibleOutcome?.kind === 'ready' ? 'ready' : visibleOutcome ? 'reset' : 'pending',
    replaceEmpty ? 'owned-zones' : undefined,
    // A lifecycle result or retained command still belongs to this address.
    replaceEmpty &&
      owner &&
      capture &&
      !zones.length &&
      !busy &&
      !result &&
      !attempted &&
      !duplicate &&
      !reloadFailure &&
      !pending
      ? (cursor) => {
          if (owner.isCurrent(capture) && owner.owns(visibleOutcome?.ownerObservation) && !inFlight.current)
            replaceEmpty(cursor);
        }
      : undefined,
  );
  const currentZones = zones.filter((zone) => result?.kind !== 'saved' || zone.id !== result.zone.id);
  const names = currentZones.map((item) => pickZoneName(item, locale));
  const identifiers = currentZones.map((item) => item.id);
  const layouts = identityPeers(
    currentZones,
    (item) => item.id,
    (item, index) => [names[index]!.text, ...item.navigation.slice(0, 3).map(({ route }) => route)],
  );
  const savedZone = result?.kind === 'saved' ? result.zone : null;
  const visibilityLabels = {
    private: m.zones_owner_private,
    unlisted: m.zones_owner_unlisted,
    public: m.zones_owner_public,
  };
  const savedName = savedZone ? pickZoneName(savedZone, locale) : null;
  const savedInTrash = !!savedZone?.deletedAt;
  const attemptedName = attempted?.zone ? pickZoneName(attempted.zone, locale) : null;
  const rejected = result?.kind === 'conflict' || result?.kind === 'missing' ? result : null;
  const reviewed = !!rejected && rejected === checked && visibleOutcome?.kind === 'ready';
  const blocked =
    busy ||
    pending !== null ||
    (!!rejected && !reviewed) ||
    !currentRead ||
    (!!owner && (!capture || !hasValidOwnerCsrfToken(capture.csrfToken)));
  useEffect(() => {
    if (visibleOutcome?.kind !== 'ready' || !retryFocus.current) return;
    const activation = retryFocus.current;
    retryFocus.current = null;
    settlementFocus.focusResult(
      () => list.current?.querySelector<HTMLElement>('a, button:enabled') ?? list.current,
      activation,
      () => !owner || owner.isCurrent(capture),
    );
  }, [visibleOutcome, owner, capture, settlementFocus]);
  // A lost response still owns its sealed command. A definite rejection can update the same
  // list without erasing the attempted operation or treating a list entry as its receipt.
  useVisibleRead(
    rejected,
    rejected && rejected !== checked && !reloadFailure && currentRead && !busy && !pending ? 0 : null,
    () => void refresh(null, rejected),
  );
  async function refresh(activation: KeyboardActivation | null = null, preserve: CommandOutcome | null = null) {
    if (busy || pending || inFlight.current || retained.current) return;
    const admission = capture;
    if (owner && !owner.isCurrent(admission)) return;
    retryFocus.current = activation;
    setBusy(true);
    try {
      await onReload();
      if (!owner || owner.isCurrent(admission)) {
        if (preserve) setChecked(preserve);
        else {
          setResult(null);
          setAttempted(null);
        }
        setReloadFailure(null);
      }
    } catch {
      if (!owner || owner.isCurrent(admission))
        setReloadFailure({ kind: 'unavailable', ...(admission ? { ownerObservation: admission.observation } : {}) });
    } finally {
      if (!owner || owner.isCurrent(admission)) setBusy(false);
    }
  }
  const createClass = cn(buttonVariants({ size: 'lg' }), 'ui-control-lg min-w-0 text-center');
  const header = (
    <header className="flex flex-wrap items-start justify-between gap-3">
      <PageHeading className="min-w-0 flex-1 basis-44">{m.zones_owner_title({}, options)}</PageHeading>
      {outcome?.kind === 'signed-out' ? (
        <a href={websiteSignInHref(paths.create)} className={createClass}>
          <Plus aria-hidden="true" />
          {m.zones_owner_create({}, options)}
        </a>
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {!input.deleted && (
            <ShellPathLink
              path="/my/zones/new"
              search={{ starter: 'simple' }}
              href={paths.create + '?starter=simple'}
              className={createClass}
            >
              <Plus aria-hidden="true" />
              {m.zone_guide_write({}, options)}
            </ShellPathLink>
          )}
          <ShellPathLink
            path="/my/zones/new"
            className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'ui-control-lg')}
            href={paths.create}
          >
            {m.zones_owner_create({}, options)}
          </ShellPathLink>
        </div>
      )}
    </header>
  );
  if (outcome?.kind === 'signed-out')
    return (
      <article className={`mx-auto w-full max-w-4xl space-y-4 text-foreground ${ownerFeedbackClassName}`}>
        {header}
        <ZoneFeedback failure={outcome} locale={locale} returnTo={listHref(locale, input)} />
      </article>
    );
  if (owner && !owner.isCurrent(capture)) return <p role="status">{m.zones_owner_loading({}, options)}</p>;
  if (duplicate && duplicateLayout && (!owner || owner.isCurrent(duplicate.admission)))
    return (
      <DuplicateZone
        locale={locale}
        session="signed-in"
        {...(owner ? { owner } : {})}
        source={duplicate.source}
        listCursor={input.cursor}
        sourceName={duplicate.name}
        returnTo={listHref(locale, input)}
        onDuplicate={(command, admission) => {
          if (owner && (admission !== duplicate.admission || !owner.isCurrent(admission)))
            return Promise.resolve({ kind: 'stale' });
          return duplicateLayout.submit(command, admission);
        }}
        onNavigate={duplicateLayout.navigate}
      />
    );
  return (
    <article
      onClickCapture={(event) => {
        if (owner && !owner.isCurrent(capture)) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      className={`mx-auto w-full max-w-4xl space-y-4 text-foreground ${ownerFeedbackClassName}`}
      aria-busy={busy || !visibleOutcome}
    >
      <div className="space-y-4">
        {header}
        <nav
          aria-label={m.zones_owner_views({}, options)}
          className="flex flex-wrap items-center gap-2 border-b border-border pb-3"
        >
          <a
            className={cn(buttonVariants({ variant: input.deleted ? 'ghost' : 'secondary' }), ownerControlClassName)}
            href={listHref(locale, { deleted: false })}
            aria-current={!input.deleted ? 'page' : undefined}
          >
            {m.zones_owner_active({}, options)}
          </a>
          <a
            className={cn(buttonVariants({ variant: input.deleted ? 'secondary' : 'ghost' }), ownerControlClassName)}
            href={listHref(locale, { deleted: true })}
            aria-current={input.deleted ? 'page' : undefined}
          >
            {m.zones_owner_trash({}, options)}
          </a>
          <Button
            className={cn(ownerControlClassName, 'ms-auto text-muted-foreground')}
            variant="ghost"
            disabled={busy || pending !== null}
            onClick={() => void refresh()}
          >
            <RefreshCw aria-hidden="true" />
            {m.zones_owner_refresh({}, options)}
          </Button>
        </nav>
      </div>
      {input.deleted && currentZones.length ? (
        <p className="text-sm text-muted-foreground">{m.zones_owner_trash_help({}, options)}</p>
      ) : null}
      {savedZone ? (
        <section
          ref={outcomeRegion}
          tabIndex={-1}
          role="status"
          className="min-w-0 space-y-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <p>{savedInTrash ? m.zones_owner_trashed({}, options) : m.zones_owner_restored({}, options)}</p>
          <p className="min-w-0 [overflow-wrap:anywhere]">
            <strong lang={savedName?.lang ?? undefined}>{savedName?.text || m.zones_owner_unnamed({}, options)}</strong>
          </p>
          <p>
            {savedInTrash
              ? m.zone_guide_restore_as({ visibility: visibilityLabels[savedZone.visibility]({}, options) }, options)
              : m.zone_editor_current_visibility(
                  { visibility: visibilityLabels[savedZone.visibility]({}, options) },
                  options,
                )}
          </p>
          <LayoutIdentity zone={savedZone} locale={locale} compact identify />
          <div className="flex flex-wrap items-center gap-2">
            {!savedInTrash && (
              <a className={cn(buttonVariants(), ownerControlClassName)} href={zonePaths(locale, savedZone.id).edit}>
                {m.zones_owner_configure({}, options)}
              </a>
            )}
            <a
              className={cn(buttonVariants({ variant: 'outline' }), ownerControlClassName)}
              href={listHref(locale, { deleted: savedInTrash })}
            >
              {savedInTrash ? m.zones_owner_trash({}, options) : m.zones_owner_active({}, options)}
            </a>
          </div>
        </section>
      ) : null}
      {result && result.kind !== 'saved' ? (
        <section
          ref={outcomeRegion}
          tabIndex={-1}
          className="min-w-0 space-y-3 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {attempted ? (
            <p className="min-w-0 [overflow-wrap:anywhere]">
              <strong lang={attemptedName?.lang ?? undefined}>
                {attemptedName?.text || m.zones_owner_unnamed({}, options)}
              </strong>{' '}
              {attempted.command.operation === 'delete'
                ? m.zones_owner_trash_action({}, options)
                : m.zones_owner_restore({}, options)}
            </p>
          ) : null}
          {attempted?.zone && <LayoutIdentity zone={attempted.zone} locale={locale} compact identify />}
          <ZoneFeedback
            failure={result}
            locale={locale}
            retryPending={busy}
            onRetry={
              busy || reviewed
                ? undefined
                : (event) => {
                    const activation = settlementFocus.captureActivation(event, event.currentTarget);
                    if (pending) {
                      if (retained.current === pending) void submit(pending, activation, attempted?.zone ?? null);
                    } else void refresh();
                  }
            }
          />
        </section>
      ) : null}
      {reloadFailure ? (
        <ZoneFeedback
          listRead
          failure={reloadFailure}
          locale={locale}
          retryPending={busy}
          onRetry={() => void refresh()}
        />
      ) : null}
      {!visibleOutcome || following ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">{m.zones_owner_loading({}, options)}</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : visibleOutcome.kind !== 'ready' ? (
        <ZoneFeedback
          listRead
          failure={visibleOutcome}
          locale={locale}
          retryPending={busy}
          onRetry={(event) => void refresh(settlementFocus.captureActivation(event))}
        />
      ) : currentZones.length === 0 && (input.cursor || visibleOutcome.page.next) ? (
        <p role="status" className="py-4 text-muted-foreground">
          {cycle ? m.search_window_repeated({}, options) : m.zone_directory_empty_page({}, options)}
        </p>
      ) : currentZones.length === 0 ? (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">
            {input.deleted ? m.zones_owner_empty_trash({}, options) : m.zones_owner_empty({}, options)}
          </h2>
          <p className="text-muted-foreground">
            {input.deleted ? m.zones_owner_trash_help({}, options) : m.zone_guide_empty({}, options)}
          </p>
        </section>
      ) : (
        <ul
          ref={list}
          tabIndex={-1}
          className="divide-y divide-border"
          aria-label={input.deleted ? m.zones_owner_trash({}, options) : m.zones_owner_active({}, options)}
        >
          {currentZones.map((zone, index) => {
            const ambiguous = layouts.has(zone.id);
            const name = names[index]!;
            const title = name.text || m.zones_owner_unnamed({}, options);
            const repeated = names.some((other, i) => i !== index && other.text === name.text);
            const linkTitle =
              !repeated && name.text
                ? title
                : title +
                  ' · ' +
                  (ambiguous || !name.text
                    ? shortenIdentifier(zone.id, identifiers)
                    : zone.navigation
                        .slice(0, 3)
                        .map(({ route }) => route || m.zone_home({}, options))
                        .join(', '));
            const zoneLinks = zonePaths(locale, zone.id);
            const deadline = zone.restoreUntil ? Date.parse(zone.restoreUntil) : NaN;
            const hasDeadline = Number.isFinite(deadline);
            const expired = hasDeadline && deadline <= now;
            const VisibilityIcon = { private: LockKeyhole, unlisted: Link2, public: Globe2 }[zone.visibility];
            const visibility = visibilityLabels[zone.visibility];
            return (
              <ContentItem
                key={zone.id}
                className="px-1 [&_[data-content-item-slot=title]]:line-clamp-none [&_[data-content-item-slot=title]]:[overflow-wrap:anywhere]"
                {...(!input.deleted
                  ? {
                      href: editorHref(locale, zone.id, input.cursor),
                      primaryLinkLabel: m.zones_owner_configure_named({ title: linkTitle }, options),
                    }
                  : {})}
                title={title}
                context={
                  input.deleted
                    ? undefined
                    : (heading) => (
                        <div className="flex flex-wrap items-center gap-2">
                          {heading}
                          <span className="text-sm text-muted-foreground" aria-hidden>
                            {m.zone_guide_edit({}, options)}
                          </span>
                        </div>
                      )
                }
                {...(name.lang ? { titleLang: name.lang } : {})}
                visual={<SiteAvatar zone={zone} />}
                metadata={
                  <>
                    <span className="inline-flex items-center gap-1.5">
                      <VisibilityIcon aria-hidden="true" className="size-3.5 shrink-0" />
                      {input.deleted
                        ? m.zone_guide_restore_as({ visibility: visibility({}, options) }, options)
                        : visibility({}, options)}
                    </span>
                    {!input.deleted && zone.navigation.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Files aria-hidden="true" className="size-3.5 shrink-0" />
                        {m.rw_curation_visible_pages({ count: number.format(zone.navigation.length) }, options)}
                      </span>
                    ) : null}
                    {input.deleted && hasDeadline && zone.restoreUntil ? (
                      <span className="[overflow-wrap:anywhere]">
                        {m.zones_owner_deadline({}, options)}{' '}
                        <time className="whitespace-normal" dateTime={zone.restoreUntil}>
                          {new Intl.DateTimeFormat(locale, {
                            dateStyle: 'medium',
                            timeStyle: 'long',
                            timeZone: 'UTC',
                          }).format(deadline)}
                        </time>
                      </span>
                    ) : null}
                  </>
                }
                preview={
                  <LayoutIdentity
                    zone={zone}
                    locale={locale}
                    compact
                    identify={!name.text || ambiguous}
                    peers={identifiers}
                  />
                }
                actions={
                  input.deleted ? (
                    <div className="flex max-w-full flex-wrap items-center gap-2">
                      <Button
                        className={ownerControlClassName}
                        variant="outline"
                        disabled={blocked || !hasDeadline || expired}
                        onClick={(event) =>
                          void submit(
                            {
                              id: zone.id,
                              revision: zone.revision,
                              key: crypto.randomUUID(),
                              operation: 'restore',
                            },
                            settlementFocus.captureActivation(event, event.currentTarget),
                            zone,
                          )
                        }
                      >
                        {busy && pending?.id === zone.id
                          ? m.zones_owner_working({}, options)
                          : m.zones_owner_restore({}, options)}
                      </Button>
                      {!hasDeadline || expired ? (
                        <span role="status">
                          {expired ? m.zones_owner_expired({}, options) : m.zone_editor_option_unavailable({}, options)}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <a
                        className={cn(
                          buttonVariants({ variant: 'outline', size: 'sm' }),
                          'ui-control-sm min-w-0 text-center',
                        )}
                        href={zoneLinks.reader}
                      >
                        {m.zones_owner_open({}, options)}
                      </a>
                      <a
                        href={pathManagerHref(locale, { family: 'zone', targetId: zone.id })}
                        className={cn(
                          buttonVariants({ variant: 'ghost', size: 'sm' }),
                          'ui-control-sm min-w-0 text-center',
                        )}
                        aria-label={m.paths_heading({}, options) + ' · ' + linkTitle}
                      >
                        {m.paths_heading({}, options)}
                      </a>
                      {duplicateLayout && !zone.deletedAt ? (
                        <Button
                          type="button"
                          className="ui-control-sm min-w-0 text-center"
                          variant="ghost"
                          size="sm"
                          disabled={blocked}
                          onClick={() => {
                            if (
                              blocked ||
                              (owner && (!owner.isCurrent(capture) || !owner.owns(outcome?.ownerObservation)))
                            )
                              return;
                            setDuplicate({
                              source: { id: zone.id, revision: zone.revision, navigation: zone.navigation },
                              name: name.text ? name : { text: title },
                              admission: capture,
                            });
                          }}
                        >
                          {m.zones_duplicate_layout({}, options)}
                        </Button>
                      ) : null}
                      <DeleteZone
                        zone={zone}
                        locale={locale}
                        disabled={blocked}
                        captureActivation={settlementFocus.captureActivation}
                        isCurrent={() => !owner || owner.isCurrent(capture)}
                        onConfirm={(activation) =>
                          void submit(
                            {
                              id: zone.id,
                              revision: zone.revision,
                              key: crypto.randomUUID(),
                              operation: 'delete',
                            },
                            activation,
                            zone,
                          )
                        }
                      />
                    </>
                  )
                }
              />
            );
          })}
        </ul>
      )}
      {visibleOutcome?.kind === 'ready' && visibleOutcome.page.next && !cycle && !following ? (
        <a
          className={cn(buttonVariants({ variant: 'outline' }), ownerControlClassName)}
          href={listHref(locale, { deleted: input.deleted, cursor: visibleOutcome.page.next })}
        >
          {m.zones_owner_next({}, options)}
        </a>
      ) : null}
      {input.cursor ? (
        <a
          className={cn(buttonVariants({ variant: 'link' }), ownerControlClassName, 'w-fit')}
          href={listHref(locale, { deleted: input.deleted })}
        >
          {m.zones_owner_start({}, options)}
        </a>
      ) : null}
    </article>
  );
}
