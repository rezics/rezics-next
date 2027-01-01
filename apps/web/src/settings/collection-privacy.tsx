import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { QueryClientContext } from '@tanstack/react-query';
import { LockKeyholeIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent,
} from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { AccountConfirmationDialog } from '../accounts/confirmation-dialog';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Alert, AlertDescription, AlertTitle } from '@rezics/ui/shadcn/alert';
import { ListRow, ListRowControl, ListRowLink } from '@rezics/ui/list-row';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSettingsOperation, useSettingsSession } from './adapters/shell';
import type { CollectionVisibility } from './ports/library';
import { readOwnedCollection, readOwnedCollectionsPage, saveCollectionVisibility } from './actions';
import type { OwnedCollection } from './preferences';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { usePreferenceRetry } from './preference-failure-retry';
import type { CollectionPrivacyFailure } from './collection-privacy-data';
import type { CollectionNavigation } from './privacy-navigation';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { collectionPrivacyNeedsNavigationDecision } from './settings-draft-state';
import {
  CollectionPrivacyEditor,
  CollectionPrivacyPager,
  type CollectionPrivacyIO,
  type CollectionPrivacyPageRead,
} from './collection-privacy-recovery';

import {
  SettingsSessionOwner,
  useSettingsSessionOwner,
  useSettingsLiveness,
  useSettingsDisposal,
} from './settings-session-owner';

const preferenceActionClassName = 'ui-control';
const noPagerSubscribe = () => () => {};
const noPagerSnapshot = () => null;
type PagerActivationKind = 'keyboard' | 'pointer';
type PagerAction = 'retry' | 'refresh' | 'page';
type PagerFocusIntent = { action: PagerAction; activation: PagerActivationKind; opener: HTMLButtonElement };

function canReceivePagerFocus(target: HTMLElement | null): target is HTMLElement {
  if (
    !target?.isConnected ||
    target.matches(':disabled') ||
    target.getAttribute('aria-disabled') === 'true' ||
    target.closest('[hidden], [inert], [aria-hidden="true"]')
  )
    return false;
  const style = target.ownerDocument.defaultView?.getComputedStyle(target);
  if (style?.display === 'none' || style?.visibility === 'hidden' || style?.visibility === 'collapse') return false;
  const rect = target.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function visibilityOptions(collection: OwnedCollection): CollectionVisibility[] {
  return [...new Set([collection.visibility, ...collection.allowedVisibilityActions])];
}
export function collectionPrivacyIO(
  owner: SettingsSessionOwner,
  transport = {
    save: (data: Parameters<CollectionPrivacyIO['save']>[0], token: string) =>
      saveCollectionVisibility({ data, headers: { 'X-CSRF-Token': token } }),
    read: (data: string) => readOwnedCollection({ data }),
  },
): CollectionPrivacyIO {
  return {
    save: (data) => owner.guard((token) => transport.save(data, token)),
    read: (id) => owner.guardRead(() => transport.read(id)),
  };
}
const nativePageRead: CollectionPrivacyPageRead = (data) => readOwnedCollectionsPage({ data });
const ListRestartContext = createContext<CollectionPrivacyPager | null>(null);

function label(value: CollectionVisibility) {
  return value === 'private'
    ? m.settings_privacy_private()
    : value === 'unlisted'
      ? m.settings_privacy_unlisted()
      : m.settings_privacy_public();
}
function explanation(value: CollectionVisibility) {
  return value === 'private'
    ? m.settings_privacy_private_text()
    : value === 'unlisted'
      ? m.settings_privacy_unlisted_text()
      : m.settings_privacy_public_text();
}
function failureText(failure: CollectionPrivacyFailure | 'invalid' | undefined | null) {
  return failure === 'closed'
    ? m.settings_privacy_closed()
    : failure === 'forbidden'
      ? m.settings_privacy_forbidden()
      : failure === 'invalid'
        ? m.settings_privacy_refused()
        : m.settings_privacy_unavailable();
}

type CollectionRowProps = {
  collection: OwnedCollection;
  io?: CollectionPrivacyIO;
  navigation?: CollectionNavigation | undefined;
};
type OwnedRowProps = CollectionRowProps & { owner: SettingsSessionOwner | null };

export function CollectionRow(props: CollectionRowProps) {
  const client = useContext(QueryClientContext);
  const owner = useSettingsSessionOwner(undefined, undefined, !!props.io);
  // Explicit isolated IO has no session or exposure producer. An installed owner still takes precedence.
  if (!client) return <CollectionRowView {...props} owner={owner} canSave={!!props.io} canRead={!!props.io} />;
  return <AdmittedCollectionRow {...props} owner={owner} />;
}

function AdmittedCollectionRow(props: OwnedRowProps) {
  const canSave = useSettingsOperation('collection.update');
  const canRead = useSettingsOperation('collection.get');
  return <CollectionRowView {...props} canSave={canSave} canRead={canRead} />;
}

function CollectionRowView({
  collection,
  io,
  owner,
  canSave,
  canRead,
  navigation,
}: OwnedRowProps & { canSave: boolean; canRead: boolean }) {
  const ambient = useSettingsAmbient();
  const mayWrite = () => (owner ? owner.isCurrent() : !!io);
  const readAdmission = useRef(canRead);
  useLayoutEffect(() => {
    readAdmission.current = canRead;
  }, [canRead]);
  const isCurrent = useSettingsLiveness(owner?.readCurrent ?? (() => !!io));
  const [editor] = useState(
    () =>
      new CollectionPrivacyEditor(
        collection,
        owner
          ? collectionPrivacyIO(owner, io ? { save: (data) => io.save(data), read: (id) => io.read(id) } : undefined)
          : (io ?? {
              save: async () => {
                throw new Error('Settings viewer unavailable');
              },
              read: async () => {
                throw new Error('Settings viewer unavailable');
              },
            }),
        ambient,
        isCurrent,
        () => isCurrent() && mayWrite(),
        () => readAdmission.current,
      ),
  );
  useSettingsDisposal(editor.dispose);
  const pager = useContext(ListRestartContext);
  const pageState = useSyncExternalStore(
    pager?.subscribe ?? noPagerSubscribe,
    pager?.snapshot ?? noPagerSnapshot,
    pager?.snapshot ?? noPagerSnapshot,
  );
  const state = useSyncExternalStore(editor.subscribe, editor.snapshot, editor.snapshot);
  useSettingsNavigationDraft(
    'collection-privacy',
    isCurrent() && collectionPrivacyNeedsNavigationDecision(state),
    () => isCurrent() && collectionPrivacyNeedsNavigationDecision(editor.snapshot()),
    editor,
  );
  useLayoutEffect(() => pager?.registerRow(editor), [editor, pager]);
  useLayoutEffect(() => editor.receive(collection), [collection, editor]);
  const commandWaiting = usePreferenceRetry(undefined, editor.commandRetryDeadline());
  const readWaiting = usePreferenceRetry(undefined, editor.currentReadRetryDeadline());
  const waiting = commandWaiting || readWaiting;
  const id = useId();
  const visibilityTrigger = useRef<HTMLButtonElement>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const busy = state.phase === 'saving' || state.phase === 'reloading' || !!pageState?.loading;
  const { current, desired, phase } = state;
  const showReload =
    !!state.failure ||
    (phase === 'review'
      ? !current?.allowedVisibilityActions.includes(desired)
      : phase !== 'uncertain' || !editor.hasCurrentUpdateAdvice());
  const changesId = state.attempt || state.intent ? `${id}-changes` : undefined;
  const rowDescription = [`${id}-title`, `${id}-current`, changesId].filter(Boolean).join(' ');
  const saveChoice = (event: MouseEvent<HTMLButtonElement>) => {
    if (pageState?.loading) return;
    if (event.detail === 0) visibilityTrigger.current?.focus();
    void editor.submit();
  };
  const abandonAction =
    state.attempt && ['uncertain', 'readback'].includes(phase) ? (
      <Button
        className={preferenceActionClassName}
        type="button"
        variant="outline"
        disabled={busy || waiting}
        onClick={() => setConfirmAbandon(true)}
      >
        {m.settings_privacy_stop_tracking()}
      </Button>
    ) : null;
  const discardAction = editor.hasDiscardableDraft() ? (
    <Button
      className={preferenceActionClassName}
      type="button"
      variant="outline"
      disabled={busy}
      aria-describedby={current ? rowDescription : undefined}
      onClick={(event) => {
        editor.useCurrent();
        if (event.detail === 0) visibilityTrigger.current?.focus();
      }}
    >
      {current && !state.attempt ? m.settings_privacy_use_current() : m.settings_privacy_discard_choice()}
    </Button>
  ) : null;
  const abandonmentDialog = state.attempt ? (
    <AccountConfirmationDialog
      open={confirmAbandon}
      title={m.settings_privacy_abandon_title()}
      description={
        state.receipt ? m.settings_privacy_abandon_receipt_text() : m.settings_privacy_abandon_unknown_text()
      }
      cancelLabel={m.settings_privacy_keep_tracking()}
      confirmLabel={m.settings_privacy_confirm_stop_tracking()}
      onCancel={() => setConfirmAbandon(false)}
      onConfirm={() => {
        editor.abandon();
        setConfirmAbandon(false);
      }}
    />
  ) : null;
  if (!isCurrent()) return null;
  if (state.readRefusal) {
    const retryRow = state.attempt !== null || state.intent !== undefined;
    return (
      <ListRow className="py-3">
        <ListRowControl className="min-w-0 max-w-full">
          <Alert variant="destructive" aria-live="polite">
            <AlertTitle>
              {state.attempt
                ? state.receipt
                  ? m.settings_privacy_readback_title()
                  : m.settings_privacy_uncertain_title()
                : m.settings_privacy_read_failed_title()}
            </AlertTitle>
            <AlertDescription className="space-y-3">
              <p>{failureText(state.failure ?? state.readRefusal)}</p>
              {state.attempt ? (
                <p>{state.receipt ? m.settings_privacy_readback_text() : m.settings_privacy_uncertain_text()}</p>
              ) : (
                <p>{m.settings_privacy_reload_after_refusal()}</p>
              )}
              {waiting ? <p role="status">{m.settings_privacy_row_retry_wait()}</p> : null}
              {busy ? <p role="status">{m.settings_privacy_reading()}</p> : null}
              {abandonAction}
              {discardAction}
              <Button
                className={preferenceActionClassName}
                type="button"
                variant="outline"
                disabled={!canRead || busy || readWaiting || !!pageState?.restarting}
                onClick={() => {
                  if (!pageState?.restarting) {
                    if (retryRow) void editor.reload();
                    else void pager?.restart();
                  }
                }}
              >
                {retryRow ? m.settings_privacy_reload_row() : m.settings_privacy_refresh_list()}
              </Button>
            </AlertDescription>
          </Alert>
        </ListRowControl>
        {abandonmentDialog}
      </ListRow>
    );
  }
  if (!current) return null;
  const options = [...new Set([...visibilityOptions(current), ...(desired !== current.visibility ? [desired] : [])])];
  const canChangeVisibility = current.revision !== null && current.allowedVisibilityActions.length > 0;
  const showChoice = canChangeVisibility || phase !== 'idle' || !!changesId;
  const href = `/${getLocale()}/collections/${encodeURIComponent(current.id)}`;
  const visibilityItems = options.map((value) => ({
    value,
    label:
      value === desired && value !== current.visibility && !current.allowedVisibilityActions.includes(value)
        ? m.settings_privacy_unsupported_choice({ visibility: label(value) })
        : label(value),
  }));
  return (
    <ListRow className="grid grid-cols-[minmax(0,1fr)_minmax(auto,42%)] items-center gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,12rem)]">
      <div className="min-w-0">
        <ListRowLink
          id={`${id}-title`}
          href={href}
          data-history-return-key={current.id}
          onClick={(event) => {
            if (owner?.subject && isCurrent()) navigation?.open(event, owner.subject);
          }}
        >
          {current.title}
        </ListRowLink>
        <span
          aria-hidden="true"
          className="font-medium text-primary underline decoration-current/40 underline-offset-4 wrap-anywhere group-hover:decoration-current"
        >
          {current.title}
        </span>
        <p
          id={`${id}-current`}
          className={
            !changesId && (phase === 'idle' || phase === 'saved') ? 'sr-only' : 'mt-1 text-sm font-medium wrap-anywhere'
          }
        >
          {m.settings_privacy_current({ visibility: label(current.visibility) })}
        </p>
        {changesId ? (
          <div id={changesId} role="status" aria-atomic="true" className="mt-1 space-y-1 text-sm wrap-anywhere">
            {state.attempt ? (
              <p>{m.rwcollectionprivacy_original({ visibility: label(state.attempt.visibility) })}</p>
            ) : null}
            {state.intent ? (
              <p className="font-medium">{m.rwcollectionprivacy_draft({ visibility: label(state.intent) })}</p>
            ) : null}
          </div>
        ) : null}
      </div>
      {!showChoice ? (
        <span
          className="inline-flex min-w-0 items-center gap-2 px-3 text-sm text-muted-foreground wrap-anywhere"
          aria-hidden="true"
        >
          {current.visibility === 'private' && <LockKeyholeIcon className="size-4 shrink-0" />}
          {label(current.visibility)}
        </span>
      ) : (
        <ListRowControl className="min-w-0 max-w-full">
          <Field className="min-w-0">
            <FieldLabel id={`${id}-label`} className="sr-only" htmlFor={id}>
              {m.settings_privacy_visibility_label()}
            </FieldLabel>
            <Select<string, false>
              items={visibilityItems}
              disabled={
                !isCurrent() ||
                pageState?.loading ||
                !mayWrite() ||
                !canSave ||
                !canChangeVisibility ||
                phase === 'abandoned' ||
                (waiting && (phase === 'idle' || phase === 'saved'))
              }
              value={desired}
              onValueChange={(next) => {
                if (pageState?.loading) return;
                const value = options.find((option) => option === next);
                if (value) editor.edit(value);
              }}
            >
              <SelectTrigger
                ref={visibilityTrigger}
                id={id}
                aria-labelledby={`${id}-label`}
                aria-describedby={rowDescription}
                className="max-w-full whitespace-normal w-full min-w-0 text-start data-[size=default]:h-auto"
              >
                <SelectValue className="min-w-0 wrap-anywhere" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false} className="w-72 max-w-[calc(100vw-2rem)]">
                <SelectGroup>
                  {visibilityItems.map(({ value, label }) => (
                    <SelectItem
                      key={value}
                      value={value}
                      aria-label={label}
                      aria-describedby={`${id}-audience-${value}`}
                      className="[&>span:first-child]:min-w-0 [&>span:first-child]:shrink"
                    >
                      <span className="grid min-w-0 gap-1 whitespace-normal wrap-anywhere">
                        {label}
                        <span id={`${id}-audience-${value}`} className="text-xs text-muted-foreground">
                          {explanation(value)}
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </Field>
        </ListRowControl>
      )}
      <ListRowControl className={phase === 'idle' && !busy && !waiting ? 'sr-only' : 'min-w-0 max-w-full col-span-2'}>
        <div aria-live="polite" aria-atomic="true" className="space-y-3">
          {busy ? (
            <p role="status" className="text-sm text-muted-foreground">
              {phase === 'saving' ? m.settings_saving() : m.settings_privacy_reading()}
            </p>
          ) : null}
          {waiting ? <p role="status">{m.settings_privacy_row_retry_wait()}</p> : null}
          {phase === 'draft' || (phase === 'review' && desired !== current.visibility) ? (
            <p className="text-sm wrap-anywhere">
              {explanation(desired)}{' '}
              {desired !== 'private' && current.kind === 'curated' ? m.collection_sharing_notes() : null}
            </p>
          ) : null}
          {phase === 'draft' ? (
            <div className="flex flex-wrap gap-2">
              <Button
                className={preferenceActionClassName}
                type="button"
                aria-describedby={rowDescription}
                disabled={
                  !canSave ||
                  !mayWrite() ||
                  busy ||
                  commandWaiting ||
                  !current.allowedVisibilityActions.includes(desired)
                }
                onClick={saveChoice}
              >
                {m.settings_privacy_save_choice()}
              </Button>
              {discardAction}
            </div>
          ) : null}
          {phase === 'saved' || (phase === 'review' && state.savedThenChanged) ? (
            <p role="status" className="text-sm text-muted-foreground">
              {state.savedThenChanged ? (
                m.rwcollectionprivacy_changed()
              ) : (
                <>
                  <span className="font-medium text-foreground">{m.settings_saved()}</span> ·{' '}
                  <span>{explanation(current.visibility)}</span>
                </>
              )}
            </p>
          ) : null}
          {phase === 'abandoned' ? (
            <p role="status" className="text-sm text-muted-foreground">
              {state.outcomeUnknown
                ? m.settings_privacy_abandoned_unknown_text()
                : m.settings_privacy_abandoned_receipt_text()}
            </p>
          ) : null}
          {['uncertain', 'readback', 'conflict', 'refused', 'review'].includes(phase) ? (
            <Alert variant={phase === 'uncertain' || phase === 'refused' ? 'destructive' : 'default'}>
              <AlertTitle>
                {phase === 'uncertain'
                  ? m.settings_privacy_uncertain_title()
                  : phase === 'readback'
                    ? m.settings_privacy_readback_title()
                    : phase === 'conflict'
                      ? m.settings_privacy_conflict_title()
                      : phase === 'review'
                        ? m.settings_privacy_review_title()
                        : m.settings_failed_title()}
              </AlertTitle>
              <AlertDescription className="space-y-3">
                <p>
                  {phase === 'uncertain'
                    ? m.settings_privacy_uncertain_text()
                    : phase === 'readback'
                      ? m.settings_privacy_readback_text()
                      : phase === 'conflict'
                        ? m.settings_privacy_conflict_text()
                        : phase === 'review'
                          ? m.settings_privacy_review_text()
                          : failureText(state.failure)}
                </p>
                {state.failure && phase !== 'refused' ? <p>{failureText(state.failure)}</p> : null}
                <div className="flex min-w-0 flex-wrap gap-2">
                  {phase === 'uncertain' ? (
                    <Button
                      className={preferenceActionClassName}
                      type="button"
                      variant="outline"
                      disabled={!mayWrite() || !canSave || !editor.hasCurrentUpdateAdvice() || busy || commandWaiting}
                      aria-describedby={rowDescription}
                      onClick={() => {
                        if (!pageState?.loading) void editor.retry();
                      }}
                    >
                      {m.settings_privacy_retry_original()}
                    </Button>
                  ) : null}
                  {phase === 'review' && desired !== current.visibility ? (
                    <Button
                      className={preferenceActionClassName}
                      type="button"
                      aria-describedby={rowDescription}
                      disabled={
                        !mayWrite() ||
                        !canSave ||
                        !current.allowedVisibilityActions.includes(desired) ||
                        busy ||
                        commandWaiting
                      }
                      onClick={saveChoice}
                    >
                      {m.settings_privacy_save_choice()}
                    </Button>
                  ) : null}
                  {discardAction}
                  {abandonAction}
                  {showReload ? (
                    <Button
                      className={preferenceActionClassName}
                      type="button"
                      variant="outline"
                      disabled={!canRead || busy || readWaiting}
                      onClick={() => {
                        if (!pageState?.loading) void editor.reload();
                      }}
                    >
                      {m.settings_privacy_reload_row()}
                    </Button>
                  ) : null}
                </div>
                {showReload && !state.receipt ? (
                  <p>
                    {state.attempt ? m.settings_privacy_reload_keeps_original() : m.settings_privacy_reload_discards()}
                  </p>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      </ListRowControl>
      {abandonmentDialog}
    </ListRow>
  );
}

/** Mounts afresh whenever the prepared account or operation admission changes. */
export function CollectionPrivacySection({ navigation }: { navigation?: CollectionNavigation | undefined }) {
  const admitted = useSettingsOperation('account.collections');
  const canSave = useSettingsOperation('collection.update');
  const { state, subject, csrfToken } = useSettingsSession();
  return admitted && state === 'signed-in' && subject ? (
    <CollectionPrivacyView key={JSON.stringify([subject, csrfToken])} showSaveHelp={canSave} navigation={navigation} />
  ) : null;
}

export function CollectionPrivacyView({
  read = nativePageRead,
  io,
  showSaveHelp = false,
  navigation,
}: {
  navigation?: CollectionNavigation | undefined;
  showSaveHelp?: boolean;
  read?: CollectionPrivacyPageRead;
  io?: CollectionPrivacyIO;
}) {
  const ambient = useSettingsAmbient();
  const owner = useSettingsSessionOwner(undefined, undefined, !!io || read !== nativePageRead);
  const isCurrent = useSettingsLiveness(owner?.readCurrent ?? (() => read !== nativePageRead));
  const [pager] = useState(
    () =>
      new CollectionPrivacyPager(
        (cursor) => (owner ? owner.guardRead(() => read(cursor)) : read(cursor)),
        ambient,
        isCurrent,
      ),
  );
  useSettingsDisposal(pager.dispose);
  const state = useSyncExternalStore(pager.subscribe, pager.snapshot, pager.snapshot);
  const retryWaiting = usePreferenceRetry(undefined, pager.retryDeadline());
  const restartWaiting = usePreferenceRetry(undefined, pager.restartDeadline());
  const waiting = retryWaiting || restartWaiting;
  const retryButton = useRef<HTMLButtonElement>(null);
  const refreshButton = useRef<HTMLButtonElement>(null);
  const section = useRef<HTMLElement>(null);
  const listBoundary = useRef<HTMLUListElement>(null);
  useLayoutEffect(() => {
    if (navigation && owner?.subject && isCurrent() && section.current && state.loaded && !state.loading)
      navigation.restore(section.current, owner.subject);
  }, [navigation, owner, isCurrent, state.loaded, state.loading]);
  const focusIntent = useRef<PagerFocusIntent | null>(null);
  const activatePager = (
    action: PagerAction,
    activation: PagerActivationKind,
    opener: HTMLButtonElement,
    request: () => Promise<void>,
  ) => {
    const wasLoading = pager.snapshot().loading;
    const intent = { action, activation, opener };
    focusIntent.current = intent;
    void request();
    if (wasLoading || !pager.snapshot().loading) {
      if (focusIntent.current === intent) focusIntent.current = null;
    }
  };
  useEffect(() => {
    const doc = section.current?.ownerDocument;
    if (!doc) return;
    const retireIntent = () => {
      focusIntent.current = null;
    };
    const onFocusIn = (event: FocusEvent) => {
      const intent = focusIntent.current;
      if (
        !intent ||
        event.target === intent.opener ||
        event.target === doc.body ||
        event.target === doc.documentElement
      )
        return;
      retireIntent();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Tab') retireIntent();
    };
    doc.addEventListener('focusin', onFocusIn, true);
    doc.addEventListener('keydown', onKeyDown, true);
    doc.addEventListener('pointerdown', retireIntent, true);
    doc.addEventListener('pointermove', retireIntent, true);
    return () => {
      focusIntent.current = null;
      doc.removeEventListener('focusin', onFocusIn, true);
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('pointerdown', retireIntent, true);
      doc.removeEventListener('pointermove', retireIntent, true);
    };
  }, []);
  useEffect(() => {
    void pager.load();
  }, [pager]);
  useEffect(() => {
    const intent = focusIntent.current;
    if (!intent || state.loading) return;
    focusIntent.current = null;
    if (intent.activation !== 'keyboard') return;

    const doc = intent.opener.ownerDocument;
    const active = doc.activeElement;
    if (active !== intent.opener && active !== doc.body && active !== doc.documentElement) return;
    if (canReceivePagerFocus(intent.opener)) {
      if (active !== intent.opener) intent.opener.focus();
      return;
    }

    const failed = state.failure !== null;
    const invalidCursor = state.nativeFailure?.code === 'invalid_cursor';
    const candidates = failed
      ? invalidCursor || intent.action === 'refresh'
        ? [refreshButton.current, retryButton.current, listBoundary.current]
        : [retryButton.current, refreshButton.current, listBoundary.current]
      : state.collections.length > 0
        ? [listBoundary.current, refreshButton.current]
        : [refreshButton.current, listBoundary.current];
    for (const target of candidates) {
      if (!canReceivePagerFocus(target)) continue;
      target.focus();
      break;
    }
  }, [state.collections.length, state.failure, state.loading, state.nativeFailure, state.next, state.window]);
  const failureTitle =
    state.loaded && pager.retryAdvances()
      ? m.settings_privacy_page_load_failed()
      : m.settings_privacy_list_load_failed();
  const failureAnnouncement = state.failure
    ? [
        failureTitle,
        state.failure === 'unavailable' && !state.loaded ? m.settings_privacy_list_retry() : failureText(state.failure),
        ...(state.nativeFailure?.code === 'invalid_cursor' ? [m.settings_privacy_list_restart()] : []),
      ].join(' ')
    : '';
  const resultAnnouncement =
    failureAnnouncement ||
    (state.loaded && !state.loading
      ? state.collections.length === 0 && state.next === null
        ? m.settings_privacy_empty()
        : `${m.library_collections_heading()}: ${state.collections.length}`
      : '');
  return (
    <section ref={section} id="privacy" aria-labelledby="settings-privacy-heading" className="scroll-mt-6">
      <ContentSection className="min-w-0 max-w-full">
        <ContentSectionHeader>
          <ContentSectionTitle>
            <h2 id="settings-privacy-heading" data-history-return-heading tabIndex={-1}>
              {m.library_collections_heading()}
            </h2>
          </ContentSectionTitle>
        </ContentSectionHeader>
        <ContentSectionBody className="min-w-0 space-y-4">
          {state.loading ? <p role="status">{m.settings_privacy_loading()}</p> : null}
          <p key={state.window} role="status" aria-live="polite" aria-atomic="true" className="sr-only">
            {resultAnnouncement}
          </p>
          {state.failure ? (
            <Alert variant="destructive">
              <AlertTitle>{failureTitle}</AlertTitle>
              <AlertDescription className="space-y-3">
                <p>
                  {state.failure === 'unavailable' && !state.loaded
                    ? m.settings_privacy_list_retry()
                    : failureText(state.failure)}
                </p>
                {state.nativeFailure?.code === 'invalid_cursor' ? <p>{m.settings_privacy_list_restart()}</p> : null}
                {waiting ? <p role="status">{m.settings_privacy_page_retry_wait()}</p> : null}
                <Button
                  ref={retryButton}
                  className={preferenceActionClassName}
                  type="button"
                  variant="outline"
                  disabled={state.loading || retryWaiting || (state.restartBlocked && pager.retryReplacesRows())}
                  onClick={(event) => {
                    activatePager('retry', event.detail === 0 ? 'keyboard' : 'pointer', event.currentTarget, () =>
                      pager.load(),
                    );
                  }}
                >
                  {m.settings_retry()}
                </Button>
              </AlertDescription>
            </Alert>
          ) : null}
          {state.loaded && !state.failure && state.collections.length === 0 && state.next === null ? (
            <p className="text-sm text-muted-foreground">{m.settings_privacy_empty()}</p>
          ) : null}
          {showSaveHelp &&
          owner?.isCurrent() &&
          state.collections.some((row) => row.allowedVisibilityActions.length > 0) ? (
            <p className="text-sm text-muted-foreground">{m.settings_collection_audience_help()}</p>
          ) : null}
          <ListRestartContext.Provider value={pager}>
            <ul
              ref={listBoundary}
              tabIndex={-1}
              className="min-h-1 space-y-3 px-1 focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
            >
              {state.collections.map((collection) => (
                <CollectionRow
                  key={`${state.window}:${collection.id}`}
                  collection={collection}
                  navigation={navigation}
                  {...(io ? { io } : {})}
                />
              ))}
            </ul>
          </ListRestartContext.Provider>
          {state.loaded ? (
            <div className="space-y-2">
              <Button
                ref={refreshButton}
                className={preferenceActionClassName}
                type="button"
                variant="outline"
                disabled={state.loading || restartWaiting || state.restartBlocked}
                aria-describedby={state.restartBlocked ? 'settings-privacy-refresh-blocked' : undefined}
                onClick={(event) => {
                  activatePager('refresh', event.detail === 0 ? 'keyboard' : 'pointer', event.currentTarget, () =>
                    pager.restart(),
                  );
                }}
              >
                {m.settings_privacy_refresh_list()}
              </Button>
              {state.restartBlocked ? (
                <p id="settings-privacy-refresh-blocked" role="status" className="text-sm text-muted-foreground">
                  {m.settings_privacy_refresh_blocked()}
                </p>
              ) : null}
            </div>
          ) : null}
          {state.loaded && !state.failure ? (
            <div role="group" aria-describedby={state.restartBlocked ? 'settings-privacy-refresh-blocked' : undefined}>
              <VisitedPageNavigation
                allowEmptyCursor
                current={state.cursor ?? undefined}
                trail={state.trail}
                offered={state.next}
                onSelect={(target, move, trigger, keyboard) =>
                  activatePager('page', keyboard ? 'keyboard' : 'pointer', trigger, () =>
                    pager.turn(state.window, target, move),
                  )
                }
                busy={!!(state.loading || waiting || state.restartBlocked)}
                section={m.library_collections_heading()}
              />
            </div>
          ) : null}
        </ContentSectionBody>
      </ContentSection>
    </section>
  );
}
