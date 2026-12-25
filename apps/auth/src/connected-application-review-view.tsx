import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ClientIdentifier, PermissionAccount, type PermissionActor } from './permission-identity';
import { useLayoutEffect, useRef, type Ref } from 'react';
import { ShortIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, LockKeyhole, TriangleAlert } from 'lucide-react';
import { isDeveloperClientId } from '@rezics/auth-contract';
import { Skeleton } from '@rezics/ui/shadcn/skeleton';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { AuthButton as Button } from './button';
import { authFocusClass } from './auth-task-view';
import { SelectedAppSharing } from './sharing-view';
import { sharingMessages } from './sharing-messages';
import { ErrorAlert } from './alert';
import { m } from './paraglide/messages.js';
import {
  useConnectedApplicationReview,
  type ConnectedApplicationReviewOptions,
  type ConnectedApplicationReviewViewProps,
} from './connected-application-review';
import { AppMark, ConnectedAppRow } from './connected-app-row';
import { ConnectedPermissions } from './connected-permissions';
import { PermissionLimits } from './permission-view';
import { permissionDescription } from './permission-description';
import type { ConsentReviewHistory, GrantedConsent } from './security-inventory';
import type { InventoryPage } from './security-inventory';

export function ConnectedApplicationHistory({
  history,
  reference,
  priorUnknown = false,
}: {
  history: ConsentReviewHistory;
  priorUnknown?: boolean;
  reference?: Ref<HTMLDivElement>;
}) {
  if (history === 'none') return null;
  const message =
    history === 'unsent'
      ? m.auth_connected_operation_unsent()
      : history === 'dispatched'
        ? m.auth_connected_operation_dispatched()
        : history === 'acknowledged'
          ? m.auth_connected_operation_acknowledged()
          : history === 'refused'
            ? m.auth_connected_operation_refused()
            : m.auth_connected_operation_unknown();
  return (
    <div
      ref={reference}
      tabIndex={-1}
      role="status"
      aria-labelledby="connected-operation-history-heading"
      className="flex min-w-0 flex-col gap-2 text-start"
    >
      <h2 id="connected-operation-history-heading" className="font-semibold">
        {m.auth_connected_operation_heading()}
      </h2>
      {priorUnknown && history !== 'unknown' ? <p>{m.auth_connected_operation_unknown()}</p> : null}
      <p>{message}</p>
    </div>
  );
}

function inventoryMessage(kind: Exclude<InventoryPage<'consents'>['kind'], 'ready'>): string {
  if (kind === 'signed-out') return m.auth_account_operation_sign_in_required();
  if (kind === 'denied') return m.auth_inventory_denied();
  if (kind === 'expired') return m.auth_inventory_expired();
  return m.auth_inventory_unavailable();
}

function permissionCount(count: number) {
  return count === 1 ? m.auth_inventory_permission({ count }) : m.auth_inventory_permissions({ count });
}

function applicationName(row: GrantedConsent, rows: GrantedConsent[]) {
  const name = row.display_name?.trim();
  const identifier = m.auth_owned_identifier() + ' \u2066' + row.client_id + '\u2069';
  if (!name) return identifier;
  return rows.some((other) => other.client_id !== row.client_id && other.display_name?.trim() === name)
    ? name + ' (' + identifier + ')'
    : name;
}

function ChangesUnavailable({ unknown = false }: { unknown?: boolean }) {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground">
      <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      {unknown ? m.auth_inventory_unknown() : m.auth_connected_cannot_change()}
    </p>
  );
}

function ApplicationIdentity({
  row,
  peers,
  sharing = false,
}: {
  row: GrantedConsent;
  peers?: string[];
  sharing?: boolean;
}) {
  const name = row.display_name?.trim();
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="min-w-0 text-lg font-semibold tracking-tight">
          {name ? <bdi>{name}</bdi> : <ClientIdentifier id={row.client_id} />}
        </h3>
        <span className="text-sm text-muted-foreground">
          {sharing
            ? m.auth_connected_sign_in()
            : row.pending_reduction
              ? m.auth_inventory_consent_pending()
              : row.status === 'unavailable'
                ? m.auth_inventory_consent_unavailable()
                : row.status === 'inactive'
                  ? m.auth_inventory_consent_inactive()
                  : permissionCount(row.granted.length)}
        </span>
      </div>
      {name ? (
        <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          {peers ? (
            <>
              <span>{m.auth_owned_identifier()}</span>
              <ShortIdentifier
                value={row.client_id}
                peers={peers}
                labels={{
                  copy: m.auth_owned_copy(),
                  copied: m.auth_owned_copied(),
                  failed: m.auth_owned_copy_failed(),
                  inspect: m.auth_connected_inspect_id(),
                  collapse: m.auth_connected_hide_id(),
                }}
              />
            </>
          ) : (
            <span>
              <ClientIdentifier id={row.client_id} />
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function ConnectedApplicationReviewView({
  account,
  onSessionEnded,
  page,
  pending,
  reducing,
  error,
  selection,
  preflight,
  operation,
  reviewElement,
  currentReview,
  focusAcceptedPage,
  focusFailedPage,
  onReviewCurrent,
  onNavigate,
  onReloadCurrent,
  onRetryPage,
  onFirstPage,
  onCheckSharing,
  onSelect,
  onRemovePermission,
  onRestorePermission,
  onConfirmReview,
  onEditSelection,
  onReduce,
  onCancel,
  canNavigatePrevious,
  previousCursor,
  canReloadCurrent,
  canNavigateFirstPage,
  canRetryPage,
  disconnectedClientId,
  focusReturnClientId,
  onFocusReturned,
}: ConnectedApplicationReviewViewProps & {
  account?: PermissionActor | undefined;
  onSessionEnded?: (() => void) | undefined;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusReturned = useRef(onFocusReturned);
  focusReturned.current = onFocusReturned;

  const focusedPage = useRef(0);
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (!focusAcceptedPage) focusedPage.current = 0;
    if (pending) return;
    if (page?.kind !== 'ready') {
      if (!focusFailedPage && !currentReview) return;
      const recover = section.querySelector<HTMLButtonElement>('[data-connected-retry], [data-recover]');
      if (recover) {
        section.scrollIntoView?.({ block: 'start' });
        recover.focus();
      }
      return;
    }
    if (!focusReturnClientId && focusedPage.current === focusAcceptedPage) return;
    focusedPage.current = focusAcceptedPage;
    const row = focusReturnClientId
      ? [...section.querySelectorAll<HTMLElement>('[data-review-client], [data-read-client]')].find(
          (candidate) => (candidate.dataset.reviewClient ?? candidate.dataset.readClient) === focusReturnClientId,
        )
      : undefined;
    section.scrollIntoView?.({ block: 'start' });
    (row ?? headingRef.current)?.focus({ preventScroll: true });
    row?.scrollIntoView?.({ block: 'nearest' });
    if (focusReturnClientId) focusReturned.current();
  }, [focusReturnClientId, focusAcceptedPage, focusFailedPage, pending, page, currentReview]);

  const activeRows =
    page?.kind === 'ready' ? page.rows.filter((row) => row.status === 'current' && !row.pending_reduction) : [];
  const pageRestricted =
    activeRows.length > 0 &&
    (preflight || (!selection && (currentReview || operation?.blocked)) || activeRows.every((row) => !row.reducible));
  const peers = page?.kind === 'ready' ? page.rows.map((row) => row.client_id) : [];
  const sharing = (
    <a
      href="/sharing"
      className={
        authFocusClass + ' inline-flex min-h-11 w-fit items-center text-sm font-medium underline underline-offset-4'
      }
    >
      {sharingMessages().heading}
    </a>
  );

  function review(row: GrantedConsent, target: string) {
    if (!selection || selection.consent.client_id !== row.client_id || preflight) return null;
    const single = row.granted.length === 1;
    const disconnect = isDeveloperClientId(row.client_id);
    if (selection.sharing && account && disconnect) {
      return (
        <SelectedAppSharing
          key={JSON.stringify([account.accountId, row.client_id])}
          account={account}
          clientId={row.client_id}
          operation={selection.sharing.operation}
          onSessionEnded={onSessionEnded}
          identity={
            <div className="flex gap-3">
              <AppMark id={row.client_id} />
              <ApplicationIdentity row={row} sharing />
            </div>
          }
          onBack={onCancel}
        />
      );
    }
    const removed = row.granted.filter((scope) => !selection.retained.includes(scope));
    return (
      <fieldset
        ref={reviewElement}
        tabIndex={-1}
        disabled={reducing || pending}
        className="flex min-w-0 flex-col gap-4 wrap-anywhere outline-none focus-visible:[&_h3]:border-s-2 focus-visible:[&_h3]:ps-2"
        aria-busy={reducing}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !reducing && !pending) {
            event.preventDefault();
            onCancel();
          }
        }}
      >
        <legend className="sr-only">{m.auth_inventory_review_named({ name: target })}</legend>
        <button
          type="button"
          className={
            authFocusClass +
            ' -my-2 flex min-h-11 w-fit cursor-pointer items-center gap-2 text-sm font-medium hover:underline'
          }
          onClick={onCancel}
        >
          <ArrowLeft aria-hidden="true" size={16} />
          {m.auth_security_connections()}
        </button>
        <div className="flex items-start gap-3">
          <AppMark id={row.client_id} />
          <ApplicationIdentity row={row} sharing={disconnect} {...(!selection.confirming ? { peers } : {})} />
        </div>
        {!selection.confirming && account ? <PermissionAccount account={account} /> : null}
        {disconnect && !selection.confirming ? (
          <div className="text-sm">
            <p>{sharingMessages().connection}</p>
            {account ? (
              <Button variant="outline" className="mt-3" onClick={onCheckSharing}>
                {m.auth_connected_check_sharing()}
              </Button>
            ) : (
              sharing
            )}
          </div>
        ) : null}
        {selection.confirming ? (
          <div className="grid gap-2 border-t pt-3">
            <h4 className="font-semibold text-red-800 dark:text-red-300">
              {m.auth_inventory_removed()} ({removed.length})
            </h4>
            <ConnectedPermissions scopes={removed} label={m.auth_inventory_removed()} />
            {selection.retained.length ? (
              <details className="border-t">
                <NativeDisclosureSummary className="auth-disclosure font-medium">
                  {m.auth_inventory_retained()} ({selection.retained.length})
                </NativeDisclosureSummary>
                <ConnectedPermissions
                  scopes={selection.retained}
                  label={m.auth_inventory_retained()}
                  showExplanation={!removed.some((scope) => permissionDescription(scope).unknown)}
                />
              </details>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-1 border-t pt-2">
            <h4 className="text-sm text-muted-foreground">{m.auth_inventory_consents_heading()}</h4>
            <ConnectedPermissions
              scopes={row.granted}
              label={m.auth_inventory_consents_heading()}
              action={single ? undefined : { removed, remove: onRemovePermission, restore: onRestorePermission }}
            />
          </div>
        )}
        {selection.confirming ? (
          <div className="flex items-start gap-2 rounded-xl bg-muted/60 p-3 text-foreground">
            <TriangleAlert aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
            <div className="grid min-w-0 gap-1 text-sm">
              {!single ? (
                <p>
                  <bdi dir="ltr" className="font-mono select-text">
                    {row.client_id}
                  </bdi>
                </p>
              ) : null}
              {account ? <PermissionAccount account={account} /> : null}
              <p className="font-semibold">
                {selection.retained.length > 0
                  ? m.auth_inventory_reduce_confirm()
                  : disconnect
                    ? m.auth_inventory_remove_signin_confirm()
                    : m.auth_inventory_remove_confirm()}
              </p>
            </div>
          </div>
        ) : disconnect ? null : (
          <PermissionLimits />
        )}
        <div
          className={
            'grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap ' +
            (removed.length && !selection.confirming ? 'sticky bottom-0 z-10 border-t bg-background py-2' : '')
          }
        >
          {removed.length && !selection.confirming ? (
            <p role="status" className="col-span-2 self-center text-sm font-medium">
              {m.auth_inventory_removed()} ({removed.length})
            </p>
          ) : null}
          {selection.confirming ? (
            <>
              <Button
                type="button"
                className="col-span-2 h-auto bg-red-700 py-2 text-white hover:bg-red-800"
                disabled={reducing || pending}
                aria-busy={reducing}
                onClick={onReduce}
              >
                {disconnect
                  ? m.auth_connected_disconnect()
                  : selection.retained.length === 0
                    ? m.auth_inventory_remove()
                    : m.auth_inventory_reduce()}
              </Button>
              {row.granted.length > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto py-2"
                  disabled={reducing || pending}
                  onClick={onEditSelection}
                >
                  {m.auth_inventory_edit_selection()}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {removed.length ? (
                <Button disabled={reducing || pending} onClick={() => onConfirmReview(false)}>
                  {m.auth_inventory_review_removal()}
                </Button>
              ) : null}
              {removed.length === 0 ? (
                <Button
                  variant={single ? 'outline' : 'ghost'}
                  className="text-red-800 dark:text-red-300"
                  aria-label={
                    disconnect
                      ? m.auth_connected_disconnect_named({ name: target })
                      : m.auth_inventory_remove_named({ name: target })
                  }
                  onClick={() => onConfirmReview(true)}
                >
                  {disconnect ? m.auth_connected_disconnect() : m.auth_connected_remove_all()}
                </Button>
              ) : null}
            </>
          )}
          <Button
            type="button"
            variant="outline"
            className={selection.confirming && single ? 'col-span-2' : undefined}
            disabled={reducing || pending}
            onClick={onCancel}
          >
            {m.auth_inventory_cancel()}
          </Button>
        </div>
      </fieldset>
    );
  }

  return (
    <section
      ref={sectionRef}
      id={preflight ? undefined : 'connections'}
      tabIndex={preflight ? undefined : -1}
      aria-labelledby="inventory-consents-heading"
      className="flex min-w-0 flex-col gap-4 text-start"
    >
      <h2
        id="inventory-consents-heading"
        ref={headingRef}
        tabIndex={-1}
        className={selection ? 'sr-only' : 'w-fit font-semibold'}
      >
        {preflight ? m.auth_inventory_consents_heading() : m.auth_security_connections()}
      </h2>
      {!selection && !preflight ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
          {account && page?.kind === 'ready' && page.rows.length ? <PermissionAccount account={account} /> : null}
          {sharing}
        </div>
      ) : null}
      {preflight && page?.kind === 'ready' && page.rows.length ? <PermissionLimits /> : null}
      {pageRestricted ? <ChangesUnavailable unknown={currentReview} /> : null}
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      {pending ? (
        <div role="status" className="grid gap-4 text-sm text-muted-foreground">
          {m.auth_inventory_loading()}
          {!preflight && !page
            ? [0, 1].map((index) => (
                <div key={index} className="flex items-center gap-3" aria-hidden="true">
                  <Skeleton className="size-11 rounded-xl" />
                  <div className="grid flex-1 gap-2">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-3 w-2/3" />
                  </div>
                </div>
              ))
            : null}
        </div>
      ) : null}
      {page && page.kind !== 'ready' ? (
        <>
          <ErrorAlert>{inventoryMessage(page.kind)}</ErrorAlert>
          {page.kind === 'signed-out' ? <a href="/login">{m.auth_security_sign_in()}</a> : null}
          <div className="flex flex-wrap items-center gap-2">
            {canRetryPage ? (
              <Button
                type="button"
                variant="outline"
                data-connected-retry
                disabled={pending || reducing || !!selection}
                onClick={onRetryPage}
              >
                {m.auth_connected_retry_page()}
              </Button>
            ) : null}
            {canReloadCurrent ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || reducing || !!selection}
                data-recover
                onClick={onReloadCurrent}
              >
                {m.auth_connected_reload_current()}
              </Button>
            ) : null}
            {canNavigateFirstPage ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || reducing || !!selection}
                onClick={onFirstPage}
              >
                {m.auth_connected_first_page()}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      {!page && !pending && currentReview ? (
        <Button type="button" data-recover variant="outline" disabled={pending} onClick={onReviewCurrent}>
          {m.auth_connected_review_current()}
        </Button>
      ) : null}
      {page?.kind === 'ready' ? (
        <>
          <p role="status" className="sr-only">
            {m.auth_connected_page_count({ count: page.rows.length })}
          </p>
          {selection ? (
            review(selection.consent, applicationName(selection.consent, page.rows))
          ) : !page.rows.length ? (
            <p>{m.auth_inventory_consents_empty()}</p>
          ) : (
            <ItemGroup className="auth-inventory-rows" aria-label={m.auth_inventory_consents_heading()}>
              {page.rows.map((row) => {
                const current = row.status === 'current' && !row.pending_reduction;
                const editable =
                  current && row.reducible && row.granted.length > 0 && !pageRestricted && !pending && !reducing;
                return preflight ? (
                  <Item key={row.client_id} render={<li />} className="py-5">
                    <ItemContent className="min-w-0 gap-3 wrap-anywhere">
                      <ApplicationIdentity row={row} />
                      {current && isDeveloperClientId(row.client_id) ? <p>{sharingMessages().connection}</p> : null}
                      {row.granted.length ? (
                        <ConnectedPermissions
                          overview
                          scopes={row.granted}
                          label={permissionCount(row.granted.length)}
                        />
                      ) : null}
                    </ItemContent>
                  </Item>
                ) : (
                  <ConnectedAppRow
                    disconnected={
                      disconnectedClientId === row.client_id && row.status === 'inactive' && !row.pending_reduction
                    }
                    key={row.client_id}
                    row={row}
                    peers={peers}
                    name={applicationName(row, page.rows)}
                    restricted={current && !pageRestricted && !row.reducible}
                    {...(editable ? { onSelect } : {})}
                  />
                );
              })}
            </ItemGroup>
          )}
          {!selection ? (
            <nav aria-label={m.auth_inventory_consents_heading()} className="flex flex-wrap items-center gap-2">
              {canNavigatePrevious ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || reducing}
                  onClick={() => onNavigate(previousCursor, 'previous')}
                >
                  {m.auth_inventory_previous()}
                </Button>
              ) : null}
              {page.next ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || reducing}
                  onClick={() => onNavigate(page.next!, 'next')}
                >
                  {m.auth_inventory_next()}
                </Button>
              ) : null}
              {canNavigateFirstPage ? (
                <Button type="button" variant="outline" disabled={pending || reducing} onClick={onFirstPage}>
                  {m.auth_connected_first_page()}
                </Button>
              ) : null}
              {canReloadCurrent ? (
                <Button type="button" variant="outline" disabled={pending || reducing} onClick={onReloadCurrent}>
                  {m.auth_connected_reload_current()}
                </Button>
              ) : null}
            </nav>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

export function ConnectedApplicationReview({
  account,
  ...options
}: ConnectedApplicationReviewOptions & { account?: PermissionActor | undefined }) {
  return (
    <ConnectedApplicationReviewView
      account={account}
      onSessionEnded={options.onSessionEnded}
      {...useConnectedApplicationReview(options)}
    />
  );
}
