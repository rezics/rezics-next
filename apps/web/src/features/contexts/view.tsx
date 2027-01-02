import { useSparseNavigation } from '../../search/use-sparse-navigation';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { ChevronRight, Globe2, Plus, RefreshCw, Users } from 'lucide-react';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { ContextReturnLink } from './return-link';
import { openSubjectReview, restoreSubjectChooser } from './subject-return';
import type { SubjectChoiceReader } from './subject-choice';
import { ShellPathLink } from '../../shell/path-link';
import { pickText } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Empty, EmptyHeader, EmptyTitle } from '@rezics/ui/shadcn/empty';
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
import { ContentItem } from '@rezics/ui/content-item';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { Tombstone } from '@rezics/ui/tombstone';
import { useRegisterHeaderSearchPreset } from '../../search/header-search/preset';
import { PageHeading } from '../../shell/page-heading';
import { m } from '../../paraglide/messages.js';
import { subjectViewHref } from '../../subject/subject-href';
import { VisitedPageNavigation, type PageActivation } from '../../search/visited-page-navigation';
import type { PageMove } from '../../search/visited-pages';
import type { DirectoryWindowNavigation } from './directory-window-navigation';
import {
  directoryReturn,
  openDirectoryContext,
  ordinaryContextClick,
  restoreDirectoryRow,
  type DirectoryScope,
} from './directory-return';
import { useContextIntent } from './intent';
import { useContextCurrent } from './lifetime';
import {
  admits,
  detailHref,
  directoryHref,
  lifecycleOperation,
  type Actions,
  type Command,
  type DirectoryInput,
  type DirectoryWorkspace,
  type Failure,
  type MutationResult,
  type Result,
  type Workspace,
} from './model';
import {
  capturedMatches,
  emptyLabelRow,
  labelsFromDraft,
  policyFingerprint,
  policyPreview,
  type LabelRow,
  type SettingsPreview,
  type SettingsRead,
} from './settings';
import { CapturedSettings, ContextLabelRows, SettingsPicker, SettingsReview } from './settings-view';

const width = '@container/contexts mx-auto w-full min-w-0 max-w-4xl space-y-6 [overflow-wrap:anywhere]';
const actionClassName = 'ui-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const linkClassName =
  'inline-flex ui-touch-target min-h-9 max-w-full items-center underline underline-offset-4 [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';
const options = (locale: string) => ({ locale: locale as never });
function failureText(kind: Failure['kind'], locale: string) {
  const o = options(locale);
  switch (kind) {
    case 'signed-out':
      return m.ctxw_signed_out({}, o);
    case 'denied':
      return m.ctxw_denied({}, o);
    case 'missing':
      return m.ctxw_missing({}, o);
    case 'invalid':
      return m.ctxw_invalid({}, o);
    case 'conflict':
      return m.ctxw_conflict({}, o);
    case 'stale':
      return m.ctxw_stale({}, o);
    case 'unknown':
      return m.ctxw_unknown({}, o);
    default:
      return m.ctxw_unavailable({}, o);
  }
}
export function ContextFeedback({ failure, locale, retry }: { failure: Failure; locale: string; retry?: () => void }) {
  return (
    <div role="alert" className="space-y-3">
      <p>{failureText(failure.kind, locale)}</p>
      {retry ? (
        <Button className={actionClassName} variant="outline" onClick={retry}>
          {m.ctxw_reread({}, options(locale))}
        </Button>
      ) : null}
      {failure.kind === 'signed-out' ? (
        <a className={linkClassName} href={`/auth/sign-in?return_to=${encodeURIComponent(directoryHref(locale))}`}>
          {m.account_sign_in({}, options(locale))}
        </a>
      ) : null}
    </div>
  );
}
function ContextDeparture({
  locale,
  protect,
  unsettled,
  current,
  onLeave,
}: {
  locale: string;
  protect: boolean;
  unsettled: boolean;
  current: () => boolean;
  onLeave: () => void;
}) {
  const router = useRouter({ warn: false });
  return router ? (
    <ContextRouterDeparture
      locale={locale}
      protect={protect}
      unsettled={unsettled}
      current={current}
      onLeave={onLeave}
    />
  ) : null;
}
function ContextRouterDeparture({
  locale,
  protect,
  unsettled,
  current,
  onLeave,
}: {
  locale: string;
  protect: boolean;
  unsettled: boolean;
  current: () => boolean;
  onLeave: () => void;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const stayButton = useRef<HTMLButtonElement>(null);
  const resolved = useRef(false);
  const leaving = useRef(false);
  const shouldBlockFn = useCallback(() => {
    if (!protect || !current()) return false;
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    resolved.current = false;
    leaving.current = false;
    return true;
  }, [protect, current]);
  const blocker = useBlocker({
    shouldBlockFn,
    disabled: !protect,
    enableBeforeUnload: () => protect && current(),
    withResolver: true,
  });
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  useLayoutEffect(
    () => () => {
      const pending = blockerRef.current;
      if (pending.status === 'blocked' && !resolved.current) {
        resolved.current = true;
        pending.reset();
      }
    },
    [],
  );
  useEffect(() => {
    if ((!protect || !current()) && blocker.status === 'blocked' && !resolved.current) {
      resolved.current = true;
      blocker.reset();
    }
  }, [protect, current, blocker]);

  function resolve(leave: boolean) {
    if (!current() || blocker.status !== 'blocked' || resolved.current) return;
    resolved.current = true;
    leaving.current = leave;
    if (leave) {
      onLeave();
      blocker.proceed();
    } else blocker.reset();
  }

  const o = options(locale);
  return (
    <AlertDialog open={blocker.status === 'blocked'} onOpenChange={(open) => !open && resolve(false)}>
      <AlertDialogContent
        initialFocus={stayButton}
        finalFocus={() => (leaving.current ? false : returnFocus.current?.isConnected ? returnFocus.current : false)}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{m.zone_editor_leave({}, o)}</AlertDialogTitle>
          <AlertDialogDescription>
            {unsettled ? m.thread_authoring_leave_pending({}, o) : m.thread_authoring_leave_unsaved({}, o)}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="ui-control" ref={stayButton}>
            {m.thread_authoring_stay({}, o)}
          </AlertDialogCancel>
          <AlertDialogAction className="ui-control" variant="destructive" onClick={() => resolve(true)}>
            {unsettled ? m.thread_authoring_leave({}, o) : m.zone_editor_discard({}, o)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
function RefreshContext({ locale, disabled, onRefresh }: { locale: string; disabled: boolean; onRefresh: () => void }) {
  const label = m.ctxw_reread({}, options(locale));
  return (
    <Button
      type="button"
      title={label}
      variant="ghost"
      size="icon"
      className="size-11 shrink-0"
      disabled={disabled}
      onClick={onRefresh}
    >
      <RefreshCw aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </Button>
  );
}
function CreationPermission({ actions, locale }: { actions: Result<Actions> | null; locale: string }) {
  const o = options(locale);
  if (actions && admits(actions, 'create')) return null;
  return (
    <p role="status" className="text-sm text-muted-foreground">
      {!actions
        ? m.ctxw_loading({}, o)
        : actions.kind === 'denied' || actions.kind === 'signed-out' || actions.kind === 'ready'
          ? m.ctxw_denied({}, o)
          : m.ctxw_actions_unavailable({}, o)}
    </p>
  );
}
function MutationFeedback({ intent, locale }: { intent: ReturnType<typeof useContextIntent>; locale: string }) {
  const o = options(locale);
  const result = intent.result;
  if (intent.busy) return <p role="status">{m.ctxw_loading({}, o)}</p>;
  if (!result) return null;
  return (
    <div
      ref={intent.feedback as RefObject<HTMLDivElement>}
      tabIndex={-1}
      role={result.kind === 'confirmed' ? 'status' : 'alert'}
      className="space-y-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p>{result.kind === 'confirmed' ? m.ctxw_confirmed({}, o) : failureText(result.kind, locale)}</p>
      {result.kind === 'confirmed' && result.operation === 'create' && result.current.kind !== 'ready' ? (
        <ContextFeedback failure={result.current} locale={locale} />
      ) : null}
      {result.kind === 'unknown' && intent.pending ? (
        <Button className={actionClassName} onClick={() => void intent.submit(intent.pending)}>
          {m.ctxw_retry_same({}, o)}
        </Button>
      ) : null}
      {intent.pending && intent.pending.operation !== 'create' ? (
        <Button className={actionClassName} variant="outline" onClick={() => void intent.refresh()}>
          {m.ctxw_reread({}, o)}
        </Button>
      ) : null}
    </div>
  );
}
export function ContextDirectoryView({
  locale,
  input,
  data,
  reload,
  navigation,
  directoryScope,
}: {
  locale: string;
  input: DirectoryInput;
  data: DirectoryWorkspace | null;
  reload: () => Promise<unknown>;
  navigation?: DirectoryWindowNavigation;
  directoryScope?: DirectoryScope;
}) {
  const o = options(locale);
  const live = useContextCurrent();
  const router = useRouter({ warn: false });
  const heading = useRef<HTMLHeadingElement>(null);
  const directory = directoryHref(locale, input);
  const page = data?.page;
  const trail = navigation?.target ? undefined : navigation?.trail;
  const href = (cursor: string | undefined) => directoryHref(locale, { ...input, cursor });
  const { pending, cycle } = useSparseNavigation({
    turn: navigation?.sparse,
    cursor: input.cursor ?? null,
    prior: trail?.prior,
    next:
      router && navigation && !navigation.target && page?.kind === 'ready' && !page.value.contexts.length
        ? page.value.next
        : null,
    replace(cursor) {
      if (!live() || !router || !navigation || navigation.target) return;
      navigation.follow(cursor);
      void router.navigate({ href: href(cursor), replace: true });
    },
  });
  useLayoutEffect(() => {
    if (pending || !live() || !data || !heading.current) return;
    if (data.page.kind !== 'ready') {
      navigation?.failed();
      return;
    }
    navigation?.handoff(heading.current);
    if (router && directoryScope) restoreDirectoryRow(router, directoryScope, directory, heading.current);
  }, [pending, data, live, navigation, router, directoryScope, directory]);
  const move = (
    { href, trigger, keyboard }: PageActivation,
    cursor: string | undefined,
    direction: PageMove,
  ): void | false => {
    if (!live()) return;
    if (!router) return false;
    navigation?.stage(direction, cursor, keyboard ? trigger : undefined);
    void router.navigate({ href });
  };
  const searchId = useId();
  const inHeader = useRegisterHeaderSearchPreset(
    useMemo(() => {
      if (!router || (page?.kind !== 'ready' && page?.kind !== 'stale' && page?.kind !== 'unavailable')) return null;
      return {
        isCurrent: live,
        list: {
          label: m.ctxw_search({}, options(locale)),
          scopeLabel: m.ctxw_scope({}, options(locale)),
          query: input.query ?? '',
          maxLength: 256,
          onSubmit(query: string) {
            if (live()) void router.navigate({ href: directoryHref(locale, { query, deleted: input.deleted }) });
          },
        },
      };
    }, [router, page?.kind, live, locale, input.query, input.deleted]),
  );
  const pages = (footer = false) =>
    !pending &&
    page?.kind === 'ready' && (
      <VisitedPageNavigation
        locale={locale}
        section={m.ctxw_title({}, o)}
        current={input.cursor}
        offered={cycle ? null : page.value.next}
        trail={trail}
        footer={footer}
        href={href}
        onMove={move}
      />
    );
  const canCreate = data && admits(data.creation, 'create');
  const emptyTitle =
    page?.kind === 'ready' && page.value.next
      ? m.ctxw_empty_page({}, o)
      : input.cursor
        ? m.ctxw_empty_final_page({}, o)
        : input.query
          ? m.ctxw_no_matches({}, o)
          : m.ctxw_empty({}, o);
  return (
    <article className={width} aria-busy={!data || pending}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <PageHeading ref={heading} tabIndex={-1}>
            {m.ctxw_title({}, o)}
          </PageHeading>
        </div>
        <div className="grid justify-items-start gap-2 sm:max-w-64">
          {canCreate ? (
            <ShellPathLink
              path="/my/contexts/new"
              className={buttonVariants({ size: 'lg', className: 'ui-control-lg' })}
              href={`${directoryHref(locale)}/new`}
            >
              <Plus aria-hidden="true" />
              {m.ctxw_create({}, o)}
            </ShellPathLink>
          ) : (
            <Button className={actionClassName} disabled>
              {m.ctxw_create({}, o)}
            </Button>
          )}
          {data && !canCreate ? <CreationPermission actions={data?.creation ?? null} locale={locale} /> : null}
          {data &&
          data.creation.kind !== 'ready' &&
          data.creation.kind !== 'denied' &&
          data.creation.kind !== 'signed-out' ? (
            <Button
              type="button"
              variant="outline"
              className={actionClassName}
              onClick={() => void reload().catch(() => {})}
            >
              {m.ctxw_reread({}, o)}
            </Button>
          ) : null}
        </div>
      </header>
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-3">
        <nav aria-label={m.ctxw_views({}, o)} className="inline-flex max-w-full flex-wrap gap-2">
          <ShellPathLink
            path="/my/contexts"
            className={cn(buttonVariants({ variant: input.deleted ? 'ghost' : 'secondary' }), actionClassName)}
            search={input.query ? { query: input.query } : {}}
            aria-current={!input.deleted ? 'page' : undefined}
            href={directoryHref(locale, { query: input.query })}
          >
            {m.ctxw_active({}, o)}
          </ShellPathLink>
          <ShellPathLink
            path="/my/contexts"
            className={cn(buttonVariants({ variant: input.deleted ? 'secondary' : 'ghost' }), actionClassName)}
            search={{ ...(input.query ? { query: input.query } : {}), deleted: 'true' }}
            aria-current={input.deleted ? 'page' : undefined}
            href={directoryHref(locale, { query: input.query, deleted: true })}
          >
            {m.ctxw_deleted({}, o)}
          </ShellPathLink>
        </nav>
        {pages()}
        {!inHeader && (
          <form
            action={directoryHref(locale)}
            method="get"
            role="search"
            aria-label={m.ctxw_search({}, o)}
            className="flex w-full min-w-0 max-w-md flex-wrap items-end gap-2 sm:flex-1"
          >
            <Field className="min-w-0 flex-1 basis-36">
              <FieldLabel className="sr-only" htmlFor={searchId}>
                {m.ctxw_search({}, o)}
              </FieldLabel>
              <Input
                id={searchId}
                name="query"
                type="search"
                placeholder={m.ctxw_search({}, o)}
                maxLength={256}
                defaultValue={input.query ?? ''}
              />
            </Field>
            {input.deleted ? <input type="hidden" name="deleted" value="true" /> : null}
            <Button className={actionClassName} type="submit" variant="outline">
              {m.ctxw_search_action({}, o)}
            </Button>
          </form>
        )}
      </div>
      {!page || pending ? (
        <div role="status" className="space-y-4">
          <span className="sr-only">{m.ctxw_loading({}, o)}</span>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : page.kind !== 'ready' ? (
        <>
          <ContextFeedback failure={page} locale={locale} />
          <div className="flex flex-wrap gap-2">
            {page.kind !== 'stale' && (
              <Button
                className={actionClassName}
                variant="secondary"
                onClick={(event) => {
                  if (live()) {
                    navigation?.retry(input.cursor, event.detail === 0 ? event.currentTarget : undefined);
                    void reload();
                  }
                }}
              >
                {m.prq_retry_page({}, o)}
              </Button>
            )}
            {input.cursor && (
              <a
                className={cn(buttonVariants({ variant: 'outline' }), actionClassName)}
                href={href(undefined)}
                onClick={(event) => {
                  if (
                    !router ||
                    event.defaultPrevented ||
                    event.button !== 0 ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.shiftKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  move(
                    { href: href(undefined), trigger: event.currentTarget, keyboard: event.detail === 0 },
                    undefined,
                    'first',
                  );
                }}
              >
                {m.library_collections_first_page({}, o)}
              </a>
            )}
          </div>
        </>
      ) : cycle ? (
        <ContextFeedback locale={locale} failure={{ kind: 'stale' }} />
      ) : page.value.contexts.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{emptyTitle}</EmptyTitle>
          </EmptyHeader>
          {input.query ? (
            <ShellPathLink
              path="/my/contexts"
              search={input.deleted ? { deleted: 'true' } : {}}
              href={directoryHref(locale, { deleted: input.deleted })}
              className={cn(buttonVariants({ variant: 'outline' }), actionClassName)}
            >
              {m.library_labels_address_clear({}, o)}
            </ShellPathLink>
          ) : null}
        </Empty>
      ) : (
        <ul aria-label={m.ctxw_title({}, o)} className="divide-y divide-border border-y border-border">
          {page.value.contexts.map((entry) => {
            const title = pickText(entry.labels, locale);
            const kind = entry.kind === 'global' ? m.ctxw_global({}, o) : m.ctxw_community({}, o);
            const KindIcon = entry.kind === 'global' ? Globe2 : Users;
            return (
              <ContentItem
                key={entry.id}
                title={title.text || m.context_unnamed({}, o)}
                {...(title.lang ? { titleLang: title.lang } : {})}
                href={detailHref(locale, entry.id)}
                primaryLinkDataSlot="context"
                onClick={(event: React.MouseEvent<HTMLLIElement>) => {
                  if (!live()) event.preventDefault();
                  else if (router && directoryScope)
                    openDirectoryContext(event, router, directoryScope, directory, locale, entry.id, trail);
                }}
                className="min-h-12 items-center px-1 py-3 sm:py-3 [&_[data-content-item-slot=trailing]]:pointer-events-none"
                visual={
                  <span title={kind}>
                    <KindIcon aria-hidden="true" className="size-5 text-muted-foreground" />
                    {entry.kind !== 'global' && <span className="sr-only">{kind}</span>}
                  </span>
                }
                railPlacement="beside"
                trailing={entry.kind === 'global' && <span className="text-sm text-muted-foreground">{kind}</span>}
                metadata={
                  entry.state === 'deleted' && (
                    <>
                      {!entry.purgeAfter ? <span>{m.ctxw_deleted({}, o)}</span> : null}
                      {entry.purgeAfter ? (
                        <span>
                          {m.ctxw_purge_after({}, o)} <ServerDate value={entry.purgeAfter} locale={locale} />
                        </span>
                      ) : null}
                    </>
                  )
                }
              />
            );
          })}
        </ul>
      )}
      {page?.kind === 'ready' && page.value.contexts.length > 5 && pages(true)}
    </article>
  );
}
export function ContextCreateView({
  locale,
  actions,
  submit,
  reload,
  settings,
  loadSettings,
}: {
  locale: string;
  actions: Result<Actions> | null;
  submit: (command: Command) => Promise<MutationResult>;
  reload: () => Promise<unknown>;
  settings?: SettingsRead | null;
  loadSettings?: (digest?: string) => Promise<SettingsRead | undefined>;
}) {
  const current = useContextCurrent();
  const o = options(locale);
  const [rows, setRows] = useState<LabelRow[]>(() => [emptyLabelRow(locale)]);
  const [selected, setSelected] = useState<string | null>(null);
  const [inventory, setInventory] = useState<SettingsRead | null | undefined>(settings);
  const inventoryRef = useRef<SettingsRead | null | undefined>(inventory);
  inventoryRef.current = inventory;
  const [captured, setCaptured] = useState<SettingsRead | null>(null);
  const [changed, setChanged] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const preparingRef = useRef(false);
  const preview = useRef<SettingsPreview | null>(null);
  const intent = useContextIntent(submit, reload);
  const locked = intent.busy || !!intent.pending || preparing;
  const creationReady = (!intent.result || intent.reviewed) && !!actions && admits(actions, 'create');
  const created = intent.result?.kind === 'confirmed' ? intent.result : null;
  const createdContext = created?.created ?? (created?.current.kind === 'ready' ? created.current.value.context : null);
  const createdName = createdContext && pickText(createdContext.labels, locale);
  const snapshot = inventory?.kind === 'ready' ? inventory.snapshot : null;
  const capturedLabels =
    createdContext?.settings &&
    (snapshot?.digest === createdContext.settings.release
      ? 'ready'
      : captured
        ? captured.kind === 'ready'
          ? 'ready'
          : captured.kind
        : null);
  const review = snapshot ? policyPreview(snapshot, selected) : { settings: selected, release: '', defaults: {} };
  const draftLabels = labelsFromDraft(rows);
  const settingsReady = selected === null || (snapshot !== null && !!policyPreview(snapshot, selected).settings);
  useEffect(() => {
    if (settings) setInventory(settings);
  }, [settings]);
  useEffect(() => {
    if (
      !current() ||
      !loadSettings ||
      (settings && settings.kind !== 'loading') ||
      (inventoryRef.current && inventoryRef.current.kind !== 'loading')
    )
      return;
    let cancelled = false;
    setInventory({ kind: 'loading' });
    void loadSettings()
      .then((latest) => {
        if (!cancelled && current() && latest) setInventory(latest);
      })
      .catch(() => {
        if (!cancelled && current()) setInventory({ kind: 'unavailable' });
      });
    return () => {
      cancelled = true;
    };
  }, [current, loadSettings, settings]);
  const capturedDigest = createdContext?.settings?.release;
  useEffect(() => {
    if (!current() || !loadSettings || !capturedDigest) return;
    if (snapshot?.digest === capturedDigest) return;
    let cancelled = false;
    setCaptured({ kind: 'loading' });
    void loadSettings(capturedDigest)
      .then((latest) => {
        if (!cancelled && current() && latest) setCaptured(latest);
      })
      .catch(() => {
        if (!cancelled && current()) setCaptured({ kind: 'unavailable' });
      });
    return () => {
      cancelled = true;
    };
  }, [capturedDigest, current, loadSettings, snapshot]);
  async function confirm() {
    if (!current() || !actions || !creationReady || locked || preparingRef.current) return;
    const labels = labelsFromDraft(rows);
    if (!labels) return;
    preparingRef.current = true;
    setPreparing(true);
    try {
      let settingsId = selected ?? undefined;
      if (selected) {
        if (!loadSettings) {
          setInventory({ kind: 'unavailable' });
          return;
        }
        let latest: SettingsRead;
        try {
          latest = (await loadSettings()) ?? { kind: 'unavailable' };
        } catch {
          latest = { kind: 'unavailable' };
        }
        if (!current()) return;
        setInventory(latest);
        if (latest.kind !== 'ready') return;
        const next = policyPreview(latest.snapshot, selected);
        const previous = snapshot ? policyPreview(snapshot, selected) : next;
        if (!next.settings) return;
        if (policyFingerprint(previous) !== policyFingerprint(next)) {
          setChanged(true);
          return;
        }
        settingsId = next.settings;
        preview.current = next;
      } else {
        preview.current = review;
      }
      setChanged(false);
      await intent.submit({
        operation: 'create',
        labels,
        key: crypto.randomUUID(),
        ...(actions.session ? { session: actions.session } : {}),
        ...(settingsId ? { settings: settingsId } : {}),
      });
    } finally {
      preparingRef.current = false;
      if (current()) setPreparing(false);
    }
  }
  return (
    <article className={width}>
      <header className="space-y-2">
        <ContextReturnLink locale={locale} />
        <div className="flex items-center justify-between gap-2">
          <PageHeading lang={createdName?.lang ?? undefined} dir="auto">
            {created && createdName?.text ? (
              <ShellPathLink
                className="hover:underline"
                path={`/my/contexts/${encodeURIComponent(created.id)}`}
                href={detailHref(locale, created.id)}
              >
                {createdName.text}
              </ShellPathLink>
            ) : (
              m.ctxw_create({}, o)
            )}
          </PageHeading>
          {!created &&
            actions &&
            !intent.pending &&
            (creationReady ? (
              <RefreshContext locale={locale} disabled={locked} onRefresh={() => void intent.refresh()} />
            ) : (
              <Button
                className={actionClassName}
                variant="outline"
                disabled={locked}
                onClick={() => void intent.refresh()}
              >
                {m.ctxw_reread({}, o)}
              </Button>
            ))}
        </div>
        {!created && <p className="max-w-prose text-sm text-muted-foreground">{m.editorial_intro({}, o)}</p>}
        {!created && <CreationPermission actions={actions} locale={locale} />}
      </header>
      <MutationFeedback intent={intent} locale={locale} />
      {created ? (
        <div className="space-y-5">
          <ShellPathLink
            className={cn(buttonVariants(), actionClassName)}
            path={`/my/contexts/${encodeURIComponent(created.id)}`}
            href={detailHref(locale, created.id)}
          >
            {m.ctxw_open({}, o)}
          </ShellPathLink>
          {createdContext ? (
            <CapturedSettings
              locale={locale}
              captured={{ settings: createdContext.settings, defaults: createdContext.defaults }}
              snapshot={
                snapshot && createdContext.settings && snapshot.digest === createdContext.settings.release
                  ? snapshot
                  : captured?.kind === 'ready' && captured.snapshot.digest === createdContext.settings?.release
                    ? captured.snapshot
                    : null
              }
              {...(capturedLabels ? { labels: capturedLabels } : {})}
              {...(preview.current ? { preview: preview.current } : {})}
              mismatch={!!preview.current && !capturedMatches(preview.current, createdContext)}
            />
          ) : null}
        </div>
      ) : (
        <form
          className="grid min-w-0 gap-6 border-t border-border pt-5 @min-[42rem]/contexts:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @min-[42rem]/contexts:gap-8"
          aria-busy={intent.busy || preparing}
          onSubmit={(event) => {
            event.preventDefault();
            void confirm();
          }}
        >
          <div className="min-w-0 space-y-6">
            <ContextLabelRows
              locale={locale}
              rows={rows}
              disabled={locked}
              {...(intent.result?.kind === 'invalid' && rows[0] ? { invalidId: `${rows[0].id}-text` } : {})}
              onChange={(next) => {
                if (current()) {
                  setRows(next);
                  setChanged(false);
                }
              }}
            />
            {loadSettings || settings ? (
              <SettingsPicker
                locale={locale}
                inventory={inventory}
                selected={selected}
                disabled={locked}
                onSelect={(id) => {
                  if (current() && !locked) {
                    setSelected(id);
                    setChanged(false);
                  }
                }}
                {...(loadSettings
                  ? {
                      onReload: () => {
                        void loadSettings().then((latest) => {
                          if (current() && latest) setInventory(latest);
                        });
                      },
                    }
                  : {})}
              />
            ) : null}
          </div>
          <div className="min-w-0 space-y-4">
            {draftLabels && settingsReady ? (
              <SettingsReview
                locale={locale}
                labels={draftLabels}
                preview={review}
                snapshot={snapshot}
                changed={changed}
              />
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button
                className="ui-control-lg"
                size="lg"
                type="submit"
                disabled={locked || !creationReady || !settingsReady || !draftLabels}
              >
                {m.ctxw_create({}, o)}
              </Button>
            </div>
          </div>
        </form>
      )}
      <ContextDeparture
        locale={locale}
        protect={
          current() &&
          (!!intent.pending ||
            (!created && (rows.some((row) => row.text !== '' || row.language !== locale) || selected !== null)))
        }
        unsettled={intent.busy || intent.result?.kind === 'unknown'}
        current={current}
        onLeave={() => {
          setRows([emptyLabelRow(locale)]);
          setSelected(null);
          intent.retire();
        }}
      />
    </article>
  );
}
function ServerDate({ value, locale }: { value: string; locale: string }) {
  const date = new Date(value);
  return (
    <time dateTime={value}>
      {Number.isNaN(date.getTime())
        ? value
        : new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(date)}
    </time>
  );
}
type PickerChoice =
  | { kind: 'selected'; subject: EntityPickerSubject }
  | { kind: 'restored'; subject: EntityPickerSubject; lang: string | null }
  | { kind: 'loading' }
  | null;

function SubjectJourney({
  id,
  locale,
  search,
  restoreChoice,
  directoryScope,
}: {
  id: string;
  locale: string;
  search: EntityPickerSearch;
  restoreChoice?: SubjectChoiceReader;
  directoryScope?: DirectoryScope;
}) {
  const current = useContextCurrent();
  const router = useRouter({ warn: false });
  const section = useRef<HTMLElement>(null);
  const reviewLink = useRef<HTMLAnchorElement>(null);
  const detail = detailHref(locale, id);
  const [choice, setChoice] = useState<PickerChoice>(null);
  const pending = useRef<AbortController | null>(null);
  const interacted = useRef(false);
  function cancelRestore() {
    interacted.current = true;
    if (!pending.current) return;
    pending.current.abort();
    pending.current = null;
    setChoice((previous) => (previous?.kind === 'loading' ? null : previous));
  }
  useLayoutEffect(() => {
    if (!router || !directoryScope) return;
    const controller = new AbortController();
    const entry = router.history.location.state.__TSR_key;
    const live = () => !controller.signal.aborted && current() && entry === router.history.location.state.__TSR_key;
    // Let effect replay retire its first mount before consuming the one-use return.
    const restore = async () => {
      await Promise.resolve();
      if (!live() || !section.current) return;
      const subject = restoreSubjectChooser(router, directoryScope, detail, section.current);
      if (!subject || !restoreChoice || interacted.current) return;
      pending.current = controller;
      setChoice({ kind: 'loading' });
      const fresh = await restoreChoice(subject, controller.signal).catch(() => null);
      if (!live()) return;
      pending.current = null;
      if (!fresh || fresh.id !== subject || fresh.context !== id || !fresh.title.trim()) {
        setChoice(null);
        return;
      }
      setChoice({
        kind: 'restored',
        lang: fresh.lang,
        subject: { id: subject, title: fresh.title, types: [fresh.type], typeLabel: '', cover: null },
      });
    };
    void restore();
    return () => {
      controller.abort();
      if (pending.current === controller) pending.current = null;
    };
  }, [current, router, directoryScope, detail, id, restoreChoice]);
  const selected = useId();
  const o = options(locale);
  const subject = choice && choice.kind !== 'loading' ? choice.subject : undefined;
  const review =
    subject &&
    subjectViewHref(
      { id: subject.id, label: subject.title },
      locale,
      'context-review',
      `?${new URLSearchParams({ context: id })}`,
    );
  return (
    <section
      ref={section}
      className="min-w-0 max-w-xl space-y-3"
      onInputCapture={cancelRestore}
      onCompositionStartCapture={cancelRestore}
    >
      <h2 className="text-xl font-semibold">{m.rw_curation_review_subject({}, o)}</h2>
      <EntityPicker
        search={search}
        value={subject ? [subject] : []}
        onValueChange={([next]) => {
          if (!current()) return;
          cancelRestore();
          setChoice(next ? { kind: 'selected', subject: next } : null);
        }}
        label={m.ctxw_choose_subject({}, o)}
        placeholder={m.ctxw_choose_subject({}, o)}
        src={(id, variant) => `/media/images/${id}/${variant}`}
      />
      {choice?.kind === 'loading' && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.rwctxrestore_loading({}, o)}
        </p>
      )}
      {subject && review ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
          <div id={selected} role="status" className="min-w-0 flex-1 basis-40">
            <p
              dir="auto"
              lang={choice?.kind === 'restored' ? (choice.lang ?? undefined) : undefined}
              className="font-medium"
            >
              {subject.title || m.subject_value_unlabelled({}, o)}
            </p>
            <p className="text-sm text-muted-foreground">
              {choice?.kind === 'restored' ? m.rwctxrestore_recent({}, o) : subject.typeLabel}
              {subject.year != null ? ` · ${subject.year}` : null}
            </p>
          </div>
          <a
            ref={reviewLink}
            className={cn(buttonVariants(), actionClassName, 'w-full @min-[24rem]/contexts:w-auto')}
            aria-describedby={selected}
            href={review}
            onClick={(event) => {
              if (
                !current() ||
                reviewLink.current !== event.currentTarget ||
                event.currentTarget.getAttribute('href') !== review
              ) {
                event.preventDefault();
                return;
              }
              if (!router || !ordinaryContextClick(event, event.currentTarget)) return;
              event.preventDefault();
              void openSubjectReview(router, directoryScope, detail, subject.id, review, event.detail === 0);
            }}
          >
            {m.ctxw_review_subject({}, o)}
            <ChevronRight aria-hidden="true" className="shrink-0 rtl:rotate-180" />
          </a>
        </div>
      ) : null}
    </section>
  );
}
export function ContextDetailView({
  id,
  directoryScope,
  locale,
  data,
  submit,
  reload,
  search,
  restoreChoice,
  settings,
  loadSettings,
}: {
  id: string;
  directoryScope?: DirectoryScope;
  locale: string;
  data: Result<Workspace> | null;
  submit: (command: Command) => Promise<MutationResult>;
  reload: () => Promise<unknown>;
  search?: EntityPickerSearch;
  restoreChoice?: SubjectChoiceReader;
  settings?: SettingsRead | null;
  loadSettings?: (digest?: string) => Promise<SettingsRead | undefined>;
}) {
  const live = useContextCurrent();
  const router = useRouter({ warn: false });
  const back = router && directoryScope && directoryReturn(router, directoryScope, detailHref(locale, id), live);
  const o = options(locale);
  const intent = useContextIntent(submit, reload);
  const [confirm, setConfirm] = useState(false);
  const [captured, setCaptured] = useState<SettingsRead | null | undefined>(settings);
  const visible = !intent.busy && (!intent.result || intent.result.kind === 'confirmed' || intent.reviewed);
  const current = visible && data?.kind === 'ready' ? data.value : null;
  const canChoose =
    !intent.pending && !!search && current?.context?.id === id && current.lifecycle?.state !== 'deleted';
  useLayoutEffect(() => {
    if (data && live() && router && directoryScope && !canChoose)
      restoreSubjectChooser(router, directoryScope, detailHref(locale, id), null);
  }, [data, live, router, directoryScope, canChoose, locale, id]);
  const digest = current?.context?.settings?.release;
  useEffect(() => {
    if (settings) setCaptured(settings);
  }, [settings]);
  useEffect(() => {
    if (!live() || !loadSettings || !digest) return;
    let cancelled = false;
    setCaptured({ kind: 'loading' });
    void loadSettings(digest).then((latest) => {
      if (!cancelled && live() && latest) setCaptured(latest);
    });
    return () => {
      cancelled = true;
    };
  }, [digest, loadSettings, live]);
  const resource = current?.context ?? current?.lifecycle;
  const operation = current ? lifecycleOperation(current) : null;
  const allowed = !!(operation && current && admits(current.actions, operation));
  const restoring = current?.lifecycle?.state === 'deleted';
  const name = resource && pickText(resource.labels, locale);
  return (
    <article className={width} aria-busy={intent.busy || !data}>
      <header className="space-y-2 border-b border-border pb-4">
        <ContextReturnLink locale={locale} {...(back ? { back } : {})} />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1 basis-52 space-y-1.5">
            <PageHeading lang={name?.lang ?? undefined} dir="auto">
              {resource ? name?.text || m.context_unnamed({}, o) : m.editorial_title({}, o)}
            </PageHeading>
            {resource ? (
              <p className="text-sm text-muted-foreground">
                {resource.kind === 'global' ? m.ctxw_global_help({}, o) : m.ctxw_community({}, o)}
              </p>
            ) : null}
          </div>
          {!intent.pending &&
            data &&
            data.kind !== 'signed-out' &&
            (resource && current?.actions.kind === 'ready' && !current.lifecycleUnavailable ? (
              <RefreshContext locale={locale} disabled={intent.busy} onRefresh={() => void intent.refresh()} />
            ) : (
              <Button
                className={actionClassName}
                variant="outline"
                disabled={intent.busy}
                onClick={() => void intent.refresh()}
              >
                {m.ctxw_reread({}, o)}
              </Button>
            ))}
        </div>
      </header>
      <MutationFeedback intent={intent} locale={locale} />
      {!data ? (
        <p role="status">{m.ctxw_loading({}, o)}</p>
      ) : visible && data.kind !== 'ready' ? (
        <ContextFeedback failure={data} locale={locale} />
      ) : null}
      {current && resource ? (
        <>
          {current.lifecycle?.state === 'deleted' ? (
            <section className="space-y-3">
              <Tombstone shape="row" reason="deleted" labels={{ deleted: m.ctxw_deleted({}, o) }} />
              <p>{m.ctxw_deleted_help({}, o)}</p>
              <dl className="space-y-2 text-sm">
                {current.lifecycle.deletedAt ? (
                  <div>
                    <dt className="font-semibold">{m.ctxw_deleted_at({}, o)}</dt>
                    <dd>
                      <ServerDate value={current.lifecycle.deletedAt} locale={locale} />
                    </dd>
                  </div>
                ) : null}
                {current.lifecycle.purgeAfter ? (
                  <div>
                    <dt className="font-semibold">{m.ctxw_purge_after({}, o)}</dt>
                    <dd>
                      <ServerDate value={current.lifecycle.purgeAfter} locale={locale} />
                    </dd>
                  </div>
                ) : null}
              </dl>
              <p className="text-sm text-muted-foreground">{m.ctxw_restore_help({}, o)}</p>
            </section>
          ) : null}
          {current.context ? (
            <div
              className={cn(
                'grid min-w-0 gap-6',
                canChoose &&
                  '@min-[42rem]/contexts:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @min-[42rem]/contexts:gap-8',
              )}
            >
              {canChoose && search && (
                <SubjectJourney
                  key={`${id}:${locale}`}
                  id={id}
                  locale={locale}
                  search={search}
                  {...(restoreChoice ? { restoreChoice } : {})}
                  {...(directoryScope ? { directoryScope } : {})}
                />
              )}
              <div
                className={cn(
                  'min-w-0',
                  canChoose &&
                    'border-t border-border pt-5 @min-[42rem]/contexts:border-s @min-[42rem]/contexts:border-t-0 @min-[42rem]/contexts:ps-6 @min-[42rem]/contexts:pt-0',
                )}
              >
                <CapturedSettings
                  locale={locale}
                  captured={{ settings: current.context.settings, defaults: current.context.defaults }}
                  snapshot={captured?.kind === 'ready' ? captured.snapshot : null}
                  {...(captured ? { labels: captured.kind === 'ready' ? 'ready' : captured.kind } : {})}
                />
              </div>
            </div>
          ) : null}
          {current.lifecycleUnavailable ? (
            <p role="status" className="text-sm text-muted-foreground">
              {m.ctxw_lifecycle_unavailable({}, o)}
            </p>
          ) : null}
          {resource.kind === 'community' ? (
            <section className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
              <AlertDialog
                open={confirm}
                onOpenChange={(open) => {
                  if (live()) setConfirm(open);
                }}
              >
                <AlertDialogTrigger
                  render={
                    <Button
                      className={actionClassName}
                      variant={operation === 'delete' ? 'destructive' : 'outline'}
                      disabled={!allowed || intent.busy || !!intent.pending}
                    />
                  }
                >
                  {restoring ? m.ctxw_restore({}, o) : m.ctxw_delete({}, o)}
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{restoring ? m.ctxw_restore({}, o) : m.ctxw_delete({}, o)}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {restoring ? m.ctxw_restore_help({}, o) : m.ctxw_delete_help({}, o)}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className={actionClassName}>{m.ctxw_cancel({}, o)}</AlertDialogCancel>
                    <AlertDialogAction
                      className={actionClassName}
                      variant={operation === 'delete' ? 'destructive' : 'default'}
                      disabled={!allowed || !!intent.pending}
                      onClick={() => {
                        if (!live()) return;
                        setConfirm(false);
                        if (operation && allowed && !intent.pending)
                          void intent.submit({
                            operation,
                            id,
                            key: crypto.randomUUID(),
                            ...(data?.session ? { session: data.session } : {}),
                          });
                      }}
                    >
                      {restoring ? m.ctxw_restore({}, o) : m.ctxw_delete({}, o)}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              {!allowed ? (
                <p className="text-sm text-muted-foreground">
                  {current.actions.kind === 'ready' ? m.ctxw_no_action({}, o) : m.ctxw_actions_unavailable({}, o)}
                </p>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
      <ContextDeparture
        locale={locale}
        protect={live() && !!intent.pending}
        unsettled={intent.busy || intent.result?.kind === 'unknown'}
        current={live}
        onLeave={intent.retire}
      />
    </article>
  );
}
