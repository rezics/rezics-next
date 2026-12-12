import { catalogueEditor, useEditorLifetime } from './editor-lifetime';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { pickText } from '@rezics/composition';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { Tombstone } from '@rezics/ui/tombstone';
import { m } from '../../paraglide/messages.js';
import { EditorialContextNavigation } from './editorial-context-navigation';
import { useEditorialCommandFocus } from './editorial-command-focus';
import {
  editorialCommand,
  type EditorialCommand,
  type EditorialFailure,
  type EditorialRead,
  type EditorialTransport,
} from './editorial-context';
import {
  capturedMatches,
  emptyLabelRow,
  labelsFromDraft,
  policyFingerprint,
  policyPreview,
  type LabelRow,
  type SettingsPreview,
  type SettingsRead,
} from './context-settings';
import { admits, lifecycleOperation } from '../contexts/model';
import type { Actions, Result } from '../contexts/model';
import { CapturedSettings, ContextLabelRows, SettingsPicker, SettingsReview } from './context-settings-view';

const actionControlClass = 'h-auto min-h-11 min-w-11 max-w-full whitespace-normal break-words [overflow-wrap:anywhere]';

/** Private, short-lived reading. Only native lifecycle metadata can supply a tombstone. */
export const EditorialContextWorkspace = catalogueEditor(EditorialContextWorkspaceLive);

function EditorialContextWorkspaceLive({
  id,
  locale,
  transport,
  reviewHref,
  createHref,
  children,
}: {
  id?: string;
  locale: string;
  transport: EditorialTransport;
  reviewHref?: (id: string) => string;
  createHref?: string;
  children?: ((id: string) => ReactNode) | undefined;
}) {
  const lifetime = useEditorLifetime();
  const o = { locale: locale as never };
  const fieldId = useId();
  const [currentId, setCurrentId] = useState(id);
  const [reading, setReading] = useState<EditorialRead>();
  const [creation, setCreation] = useState<Result<Actions>>();
  const [rows, setRows] = useState<LabelRow[]>(() => [emptyLabelRow(locale)]);
  const [selected, setSelected] = useState<string | null>(null);
  const [inventory, setInventory] = useState<SettingsRead | undefined>();
  const [captured, setCaptured] = useState<SettingsRead | undefined>();
  const [changed, setChanged] = useState(false);
  const preview = useRef<SettingsPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const commandFocus = useEditorialCommandFocus(lifetime.active, busy);
  const [pending, setPending] = useState<EditorialCommand>();
  const [failure, setFailure] = useState<EditorialFailure>();
  const [confirmation, setConfirmation] = useState<'delete' | 'restore'>();
  const [notice, setNotice] = useState<EditorialCommand['operation']>();
  const [restoreBlocked, setRestoreBlocked] = useState(false);
  const running = useRef(false);
  const session = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  const creationRead = useRef(0);
  const active = reading?.ok ? (reading.context ?? undefined) : undefined;
  const nativeLifecycle = reading?.ok ? reading.lifecycle : null;
  const displayedContext = active ?? (nativeLifecycle?.state === 'deleted' ? nativeLifecycle : undefined);
  const name = displayedContext && pickText(displayedContext.labels, locale);
  const review = active && !busy && !pending && reviewHref?.(active.id);
  const action = reading?.ok ? lifecycleOperation(reading) : null;
  const eligibleAttempt = !!action && !restoreBlocked && !!reading?.ok && admits(reading.actions, action);
  const createAllowed = !!creation && admits(creation, 'create');
  const settingsReady =
    selected === null || (inventory?.kind === 'ready' && !!policyPreview(inventory.snapshot, selected).settings);
  // A control admits only the observation that rendered it. Replay belongs to the
  // unresolved command instead, so later session/read observations cannot re-key it.
  const observed = { pending, restoreBlocked, reading, creation };
  const observation = useRef<typeof observed | undefined>(undefined);
  observation.current = observed;
  function admitted() {
    return lifetime.active() && mounted.current && !running.current && !busy && observation.current === observed;
  }
  function retireControls() {
    observation.current = undefined;
  }

  async function refreshCreation() {
    const request = ++creationRead.current;
    setCreation(undefined);
    try {
      const next = await transport.creation(session.current);
      if (request !== creationRead.current || !lifetime.active() || !mounted.current) return;
      session.current = next.session ?? session.current;
      setCreation(next);
    } catch {
      if (request === creationRead.current && lifetime.active() && mounted.current)
        setCreation({ kind: 'unavailable' });
    }
  }

  async function refresh(target = currentId) {
    if (!lifetime.active()) return;
    if (!target || running.current) return;
    retireControls();
    running.current = true;
    setBusy(true);
    // Do not retain private labels or review payloads across a failed current read.
    setReading(undefined);
    setConfirmation(undefined);
    if (!pending) setFailure(undefined);
    try {
      const next = await transport.read({ id: target, ...(session.current ? { session: session.current } : {}) });
      if (!lifetime.active()) return;
      if (!mounted.current) return;
      session.current = next.session ?? session.current;
      setReading(next);
      if (next.ok) setRestoreBlocked(false);
    } catch {
      if (!lifetime.active()) return;
      if (mounted.current) setReading({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  useEffect(() => {
    mounted.current = true;
    if (id) void refresh(id);
    else void refreshCreation();
    return () => {
      mounted.current = false;
      creationRead.current++;
    };
    // Route/session identity remounts this private workspace. Mutations own subsequent reads.
  }, [id, transport]);
  useEffect(() => {
    const source = transport.settings;
    if (!source || !lifetime.active()) return;
    let cancelled = false;
    setInventory({ kind: 'loading' });
    void Promise.resolve()
      .then(() => source.choices(session.current))
      .then((latest) => {
        if (!cancelled && mounted.current && lifetime.active()) setInventory(latest);
      })
      .catch(() => {
        if (!cancelled && mounted.current && lifetime.active()) setInventory({ kind: 'unavailable' });
      });
    return () => {
      cancelled = true;
    };
  }, [transport.settings, lifetime]);
  useEffect(() => {
    const digest = active?.settings?.release;
    const source = transport.settings;
    if (!source || !digest || !lifetime.active()) return;
    let cancelled = false;
    setCaptured({ kind: 'loading' });
    void Promise.resolve()
      .then(() => source.captured(digest, session.current))
      .then((latest) => {
        if (!cancelled && mounted.current && lifetime.active()) setCaptured(latest);
      })
      .catch(() => {
        if (!cancelled && mounted.current && lifetime.active()) setCaptured({ kind: 'unavailable' });
      });
    return () => {
      cancelled = true;
    };
  }, [active?.settings?.release, transport, lifetime]);

  function submit(operation: EditorialCommand['operation']) {
    if (!admitted() || pending) return;
    if (operation === 'create') {
      if (currentId || !createAllowed || !settingsReady || !labelsFromDraft(rows)) return;
      void confirmCreate();
      return;
    }
    if (!currentId || !eligibleAttempt || operation !== action || confirmation !== action) return;
    let command: EditorialCommand;
    try {
      command = editorialCommand({
        operation,
        key: crypto.randomUUID(),
        ...(session.current ? { session: session.current } : {}),
        id: currentId,
      });
    } catch {
      setFailure({ ok: false, reason: 'invalid' });
      return;
    }
    setPending(command);
    void execute(command);
  }
  async function confirmCreate() {
    if (!admitted() || pending || currentId) return;
    const labels = labelsFromDraft(rows);
    if (!labels) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const latestActions = await transport.creation(session.current);
      if (!lifetime.active() || !mounted.current) return;
      session.current = latestActions.session ?? session.current;
      setCreation(latestActions);
      if (latestActions.kind !== 'ready') {
        setFailure({ ok: false, reason: latestActions.kind === 'unavailable' ? 'unavailable' : 'denied' });
        return;
      }
      if (!admits(latestActions, 'create')) {
        setFailure({ ok: false, reason: 'denied' });
        return;
      }

      let settings = selected ?? undefined;
      const snapshot = inventory?.kind === 'ready' ? inventory.snapshot : null;
      if (selected) {
        if (!transport.settings) {
          setFailure({ ok: false, reason: 'unavailable' });
          return;
        }
        let latest: SettingsRead;
        try {
          latest = await transport.settings.choices(session.current);
        } catch {
          latest = { kind: 'unavailable' };
        }
        if (!lifetime.active() || !mounted.current) return;
        session.current = ('session' in latest ? latest.session : undefined) ?? session.current;
        setInventory(latest);
        if (latest.kind !== 'ready') {
          setFailure({ ok: false, reason: latest.kind === 'denied' ? 'denied' : 'unavailable' });
          return;
        }
        const next = policyPreview(latest.snapshot, selected);
        const previous = snapshot ? policyPreview(snapshot, selected) : next;
        if (!next.settings) {
          setFailure({ ok: false, reason: 'invalid' });
          return;
        }
        if (policyFingerprint(previous) !== policyFingerprint(next)) {
          setChanged(true);
          return;
        }
        settings = next.settings;
        preview.current = next;
      } else {
        preview.current = snapshot ? policyPreview(snapshot, null) : { settings: null, release: '', defaults: {} };
      }
      let command: EditorialCommand;
      try {
        command = editorialCommand({
          operation: 'create',
          key: crypto.randomUUID(),
          ...(session.current ? { session: session.current } : {}),
          labels,
          ...(settings ? { settings } : {}),
        });
      } catch {
        setFailure({ ok: false, reason: 'invalid' });
        return;
      }
      setChanged(false);
      setPending(command);
      await execute(command);
    } catch {
      if (lifetime.active() && mounted.current) setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (running.current && lifetime.active() && mounted.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }
  function retry(command: EditorialCommand) {
    if (!lifetime.active() || !mounted.current || running.current) return;
    if (observation.current?.pending !== command || observation.current.restoreBlocked) return;
    void execute(command);
  }
  async function execute(command: EditorialCommand) {
    const focus = commandFocus.begin();
    retireControls();
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    setNotice(undefined);
    setConfirmation(undefined);
    setReading(undefined);
    try {
      const result = await transport.submit(command);
      if (!lifetime.active()) return;
      if (!mounted.current) return;
      session.current = result.session ?? session.current;
      if (!result.ok) {
        setFailure(result);
        if (command.operation === 'restore' && result.reason === 'conflict') setRestoreBlocked(true);
        return;
      }
      // Drop all cached Context content before the ordinary reread. No cascade or cleanup claim.
      setReading(undefined);
      setCurrentId(result.id);
      setNotice(result.operation);
      setPending(undefined);
      setRows([emptyLabelRow(locale)]);
      running.current = false;
      await refresh(result.id);
      if (!lifetime.active()) return;
    } catch {
      if (!lifetime.active()) return;
      if (mounted.current) setFailure({ ok: false, reason: 'unavailable' });
    } finally {
      if (!lifetime.active()) return;
      running.current = false;
      if (mounted.current) focus?.finish();
      if (mounted.current) setBusy(false);
    }
  }
  const errorText = (reason: EditorialFailure['reason']) =>
    reason === 'denied'
      ? m.editorial_denied({}, o)
      : reason === 'missing'
        ? m.editorial_missing({}, o)
        : reason === 'invalid'
          ? m.editorial_invalid({}, o)
          : reason === 'conflict'
            ? m.editorial_conflict({}, o)
            : m.editorial_unavailable({}, o);
  const uncertain = pending && failure?.reason === 'unavailable';
  const draftDirty = rows.some((row) => row.text !== '' || row.language !== locale) || selected !== null;
  // Protect the sent command, not an ordinary read (including the read after confirmed success).
  const commandUnsettled = !!pending && (busy || !!uncertain);
  return (
    <section
      ref={commandFocus.workspace}
      onKeyDownCapture={commandFocus.onKeyDownCapture}
      onClickCapture={commandFocus.onClickCapture}
      onPointerDownCapture={commandFocus.onPointerDownCapture}
      aria-label={m.editorial_title({}, o)}
      aria-busy={busy}
      className="min-w-0 space-y-6"
      data-editorial-workspace
    >
      <EditorialContextNavigation
        locale={locale}
        dirty={!currentId && draftDirty}
        unsettled={commandUnsettled}
        onLeave={lifetime.retire}
      />
      <ContentItemFrame as="div" className="min-w-0 space-y-4 [overflow-wrap:anywhere]" data-editorial-panel>
        <header className="min-w-0 space-y-1">
          {displayedContext && (
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>{displayedContext.kind === 'global' ? m.ctxw_global({}, o) : m.ctxw_community({}, o)}</span>
              {active && nativeLifecycle?.state === 'active' && (
                <span className="font-medium text-foreground">{m.rwcontextselect_active({}, o)}</span>
              )}
            </p>
          )}
          <ContentItemHeading
            level={2}
            id={`${fieldId}-title`}
            dir="auto"
            lang={name?.lang ?? undefined}
            className="text-xl leading-snug font-semibold"
          >
            {displayedContext ? name?.text || m.context_unnamed({}, o) : m.editorial_title({}, o)}
          </ContentItemHeading>
          {!currentId && <p className="text-sm text-muted-foreground">{m.editorial_intro({}, o)}</p>}
          {active && reading?.ok && reading.lifecycleUnavailable && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.rwcontextselect_partial({}, o)}
            </p>
          )}
        </header>
        <div
          ref={commandFocus.result}
          role="group"
          aria-label={m.editorial_title({}, o)}
          aria-describedby={`${fieldId}-result`}
          tabIndex={-1}
          hidden={!(busy || notice || nativeLifecycle?.state === 'deleted' || failure || (reading && !reading.ok))}
          data-editorial-result
        >
          <div id={`${fieldId}-result`} className="space-y-3">
            {busy && <p role="status">{m.candidate_loading({}, o)}</p>}
            {notice && !(notice === 'delete' && nativeLifecycle?.state === 'deleted') && (
              <p role="status">
                {notice === 'delete'
                  ? m.editorial_deleted({}, o)
                  : notice === 'restore'
                    ? m.editorial_restored({}, o)
                    : m.editorial_created({}, o)}
              </p>
            )}
            {nativeLifecycle?.state === 'deleted' && !active && (
              <div role="status" className="space-y-2">
                <Tombstone
                  shape="row"
                  reason="deleted"
                  labels={{
                    deleted: notice === 'delete' ? m.editorial_deleted({}, o) : m.rwcontextselect_deleted({}, o),
                  }}
                />
                <p>{m.ctxw_deleted_help({}, o)}</p>
                {nativeLifecycle.deletedAt ? (
                  <p>
                    {m.ctxw_deleted_at({}, o)}{' '}
                    <time dateTime={nativeLifecycle.deletedAt}>{nativeLifecycle.deletedAt}</time>
                  </p>
                ) : null}
                {nativeLifecycle.purgeAfter ? (
                  <p>
                    {m.ctxw_purge_after({}, o)}{' '}
                    <time dateTime={nativeLifecycle.purgeAfter}>{nativeLifecycle.purgeAfter}</time>
                  </p>
                ) : null}
                <p>{m.ctxw_restore_help({}, o)}</p>
              </div>
            )}
            {failure && <p role="alert">{errorText(failure.reason)}</p>}
            {reading && !reading.ok && (
              <p role="status">
                {reading.reason === 'unavailable'
                  ? m.ctxw_unavailable({}, o)
                  : reading.reason === 'denied'
                    ? m.ctxw_denied({}, o)
                    : errorText(reading.reason)}
              </p>
            )}
          </div>
        </div>
        {!currentId && (
          <form
            className="max-w-xl space-y-4"
            data-editorial-form
            onSubmit={(event) => {
              event.preventDefault();
              void submit('create');
            }}
          >
            <p>{m.editorial_empty({}, o)}</p>
            <ContextLabelRows
              locale={locale}
              rows={rows}
              disabled={busy || !!pending}
              languageLabel={m.catalogue_create_language({}, o)}
              nameLabel={m.catalogue_create_label({}, o)}
              nameHelp={m.ctxw_label_help({}, o)}
              control=""
              onChange={(next) => {
                if (!admitted() || pending) return;
                retireControls();
                setRows(next);
                setFailure(undefined);
                setChanged(false);
              }}
            />
            {transport.settings ? (
              <SettingsPicker
                locale={locale}
                inventory={inventory}
                selected={selected}
                disabled={busy || !!pending}
                control=""
                onSelect={(id) => {
                  if (!admitted() || pending) return;
                  retireControls();
                  setSelected(id);
                  setChanged(false);
                }}
                onReload={() => {
                  const source = transport.settings;
                  if (!source || !lifetime.active()) return;
                  void Promise.resolve()
                    .then(() => source.choices(session.current))
                    .then((latest) => {
                      if (mounted.current && lifetime.active()) setInventory(latest);
                    })
                    .catch(() => {
                      if (mounted.current && lifetime.active()) setInventory({ kind: 'unavailable' });
                    });
                }}
              />
            ) : null}
            {labelsFromDraft(rows) ? (
              <SettingsReview
                locale={locale}
                labels={labelsFromDraft(rows)!}
                preview={
                  inventory?.kind === 'ready'
                    ? policyPreview(inventory.snapshot, selected)
                    : { settings: selected, release: '', defaults: {} }
                }
                snapshot={inventory?.kind === 'ready' ? inventory.snapshot : null}
                changed={changed}
              />
            ) : null}
            {creation === undefined ? <p role="status">{m.candidate_loading({}, o)}</p> : null}
            {creation && (creation.kind === 'denied' || creation.kind === 'signed-out') ? (
              <p role="status">{m.ctxw_denied({}, o)}</p>
            ) : null}
            {creation && creation.kind !== 'ready' && creation.kind !== 'denied' && creation.kind !== 'signed-out' ? (
              <div className="space-y-2">
                <p role="status">{m.ctxw_actions_unavailable({}, o)}</p>
                <Button
                  type="button"
                  variant="outline"
                  className={actionControlClass}
                  disabled={busy || !!pending}
                  onClick={() => void refreshCreation()}
                >
                  {m.candidate_reload({}, o)}
                </Button>
              </div>
            ) : null}
            {creation?.kind === 'ready' && !createAllowed ? <p role="status">{m.ctxw_denied({}, o)}</p> : null}
            {!pending && (
              <Button
                type="submit"
                className={actionControlClass}
                data-editorial-control
                disabled={busy || !createAllowed || !settingsReady || !labelsFromDraft(rows)}
              >
                {m.editorial_create({}, o)}
              </Button>
            )}
          </form>
        )}
        {review && (
          <div
            className="grid min-w-0 items-center gap-3 sm:grid-cols-[auto_minmax(0,1fr)]"
            data-editorial-action-row
          >
            <a
              href={review}
              aria-describedby={`${fieldId}-title ${fieldId}-review`}
              className={buttonVariants({ className: actionControlClass })}
              data-editorial-control
              onClick={(event) => {
                if (!admitted()) event.preventDefault();
              }}
            >
              {m.editorial_review({}, o)}
            </a>
            <p id={`${fieldId}-review`} className="text-sm text-muted-foreground">
              {m.rwcontextselect_review_help({}, o)}
            </p>
          </div>
        )}
        {active?.kind === 'global' && <p>{m.editorial_global({}, o)}</p>}
        {active && (
          <CapturedSettings
            locale={locale}
            captured={{ settings: active.settings, defaults: active.defaults }}
            snapshot={captured?.kind === 'ready' ? captured.snapshot : null}
            {...(captured ? { labels: captured.kind === 'ready' ? 'ready' : captured.kind } : {})}
            {...(preview.current ? { preview: preview.current } : {})}
            mismatch={!!preview.current && notice === 'create' && !capturedMatches(preview.current, active)}
          />
        )}
        {(currentId || pending) && (
          <div
            role="group"
            aria-labelledby={currentId ? `${fieldId}-status` : undefined}
            className="min-w-0 space-y-3 border-t pt-4"
            data-content-item-slot="state"
          >
            {currentId && (
              <ContentItemHeading id={`${fieldId}-status`} level={3} className="text-base font-semibold">
                {m.rwcontextselect_status({}, o)}
              </ContentItemHeading>
            )}
            {currentId && <p className="text-sm text-muted-foreground">{m.editorial_authority({}, o)}</p>}
            {currentId && reading?.ok && reading.actions.kind !== 'ready' ? (
              <p role="status">
                {reading.actions.kind === 'denied' || reading.actions.kind === 'signed-out'
                  ? m.ctxw_denied({}, o)
                  : m.ctxw_actions_unavailable({}, o)}
              </p>
            ) : null}
            {currentId &&
            !pending &&
            ((reading && !reading.ok && reading.reason === 'unavailable') ||
              (reading?.ok && (reading.lifecycleUnavailable || reading.actions.kind === 'unavailable'))) ? (
              <Button
                type="button"
                variant="outline"
                className={actionControlClass}
                disabled={busy}
                onClick={() => void refresh()}
              >
                {m.ctxw_reread({}, o)}
              </Button>
            ) : null}
            {currentId &&
            reading?.ok &&
            reading.actions.kind === 'ready' &&
            !eligibleAttempt &&
            !restoreBlocked &&
            (nativeLifecycle?.state === 'deleted' || (active?.kind === 'community' && action)) ? (
              <p role="status">{m.ctxw_no_action({}, o)}</p>
            ) : null}
            {confirmation && (
              <p>
                {confirmation === 'delete' ? m.editorial_confirm_delete({}, o) : m.editorial_confirm_restore({}, o)}
              </p>
            )}
            <div className="flex flex-wrap gap-3" data-editorial-action-row>
              {pending ? (
                <>
                  {uncertain && currentId ? (
                    <Button
                      variant="outline"
                      className={actionControlClass}
                      data-editorial-control
                      disabled={busy}
                      onClick={() => void refresh()}
                    >
                      {m.ctxw_reread({}, o)}
                    </Button>
                  ) : null}
                  {!restoreBlocked && (
                    <Button
                      className={actionControlClass}
                      data-editorial-control
                      disabled={busy}
                      onClick={() => retry(pending)}
                    >
                      {m.editorial_retry({}, o)}
                    </Button>
                  )}
                  {!uncertain && (
                    <Button
                      variant="outline"
                      className={actionControlClass}
                      data-editorial-control
                      disabled={busy}
                      onClick={() => {
                        if (!admitted() || uncertain) return;
                        retireControls();
                        setPending(undefined);
                        setFailure(undefined);
                        if (currentId) void refresh();
                      }}
                    >
                      {m.editorial_revise({}, o)}
                    </Button>
                  )}
                </>
              ) : (
                eligibleAttempt && (
                  <>
                    <Button
                      variant={action === 'delete' ? 'destructive' : 'default'}
                      className={actionControlClass}
                      data-editorial-control
                      disabled={busy}
                      onClick={() => {
                        if (!admitted() || !eligibleAttempt || pending) return;
                        if (confirmation) submit(action);
                        else {
                          retireControls();
                          setConfirmation(action);
                        }
                      }}
                    >
                      {confirmation
                        ? m.contribution_confirm({}, o)
                        : action === 'delete'
                          ? m.editorial_delete({}, o)
                          : m.editorial_restore({}, o)}
                    </Button>
                    {confirmation && (
                      <Button
                        variant="outline"
                        className={actionControlClass}
                        data-editorial-control
                        onClick={() => {
                          if (!admitted()) return;
                          retireControls();
                          setConfirmation(undefined);
                        }}
                      >
                        {m.candidate_cancel({}, o)}
                      </Button>
                    )}
                  </>
                )
              )}
              {currentId && !pending && (
                <Button
                  variant="outline"
                  className={actionControlClass}
                  data-editorial-control
                  disabled={busy}
                  onClick={() => admitted() && void refresh()}
                >
                  {m.candidate_reload({}, o)}
                </Button>
              )}
            </div>
          </div>
        )}
        {currentId && !pending && (
          <div className="flex min-w-0 flex-wrap gap-x-5 gap-y-1 border-t pt-2" data-editorial-action-row>
            {active && (!id || children) && (
              <a
                className={buttonVariants({ variant: 'link', className: `${actionControlClass} px-0 underline` })}
                data-editorial-control
                href={`/${locale}/contexts/${encodeURIComponent(active.id)}${createHref?.includes('?') ? createHref.slice(createHref.indexOf('?')) : ''}`}
              >
                {m.editorial_open({}, o)}
              </a>
            )}
            <a
              className={buttonVariants({ variant: 'link', className: `${actionControlClass} px-0 underline` })}
              data-editorial-control
              href={createHref ?? `/${locale}/contexts/new`}
            >
              {m.editorial_create({}, o)}
            </a>
          </div>
        )}
      </ContentItemFrame>
      {active && !busy && children?.(active.id)}
    </section>
  );
}
