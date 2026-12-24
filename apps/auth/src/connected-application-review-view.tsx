import { ClientIdentifier, PermissionAccount, type PermissionActor } from './permission-identity';
import { useLayoutEffect, useRef, type Ref } from 'react';
import { LockKeyhole } from 'lucide-react';
import { isDeveloperClientId } from '@rezics/auth-contract';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { AuthButton as Button } from './button';
import { authFocusClass } from './auth-task-view';
import { sharingMessages } from './sharing-messages';
import { ErrorAlert } from './alert';
import { m } from './paraglide/messages.js';
import {
  useConnectedApplicationReview,
  type ConnectedApplicationReviewOptions,
  type ConnectedApplicationReviewViewProps,
} from './connected-application-review';
import { ConnectedPermissions } from './connected-permissions';
import { PermissionLimits } from './permission-view';
import { permissionDescription } from './permission-description';
import type { ConsentOperationBoundary, ConsentReviewHistory, GrantedConsent } from './security-inventory';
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
  return rows.some((other) => other !== row && other.display_name?.trim() === name)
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
  reviewing,
  row,
  showRestriction,
  showIdentifier,
}: {
  row: GrantedConsent;
  showRestriction: boolean;
  showIdentifier: boolean;
  reviewing: boolean;
}) {
  const name = row.display_name?.trim();
  const identifier = <ClientIdentifier id={row.client_id} />;
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="min-w-0 text-base font-semibold">{name ? <bdi>{name}</bdi> : identifier}</h3>
        <span className="text-muted-foreground">
          {row.pending_reduction
            ? m.auth_inventory_consent_pending()
            : row.status === 'unavailable'
              ? m.auth_inventory_consent_unavailable()
              : row.status === 'inactive'
                ? m.auth_inventory_consent_inactive()
                : permissionCount(row.granted.length)}
        </span>
      </div>
      {name && showIdentifier ? <p className="text-muted-foreground">{identifier}</p> : null}
      {row.status === 'current' && !reviewing && isDeveloperClientId(row.client_id) ? (
        <p>{sharingMessages().connection}</p>
      ) : null}
      {showRestriction && row.status === 'current' && !row.pending_reduction && !row.reducible ? (
        <ChangesUnavailable />
      ) : null}
    </div>
  );
}

export function ConnectedApplicationReviewView({
  account,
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
  focusReturnClientId,
  onFocusReturned,
}: ConnectedApplicationReviewViewProps & { account?: PermissionActor | undefined }) {
  const sectionRef = useRef<HTMLElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusReturned = useRef(onFocusReturned);
  focusReturned.current = onFocusReturned;

  useLayoutEffect(() => {
    if (!focusAcceptedPage || pending || page?.kind !== 'ready') return;
    headingRef.current?.focus();
  }, [focusAcceptedPage, pending, page]);

  useLayoutEffect(() => {
    if (!focusFailedPage || pending || !canRetryPage || page?.kind === 'ready') return;
    sectionRef.current?.querySelector<HTMLButtonElement>('[data-connected-retry]')?.focus();
  }, [focusFailedPage, pending, canRetryPage, page]);

  useLayoutEffect(() => {
    if (!focusReturnClientId || pending || page?.kind !== 'ready') return;
    const button = [...(sectionRef.current?.querySelectorAll<HTMLButtonElement>('[data-review-client]') ?? [])].find(
      (candidate) => candidate.getAttribute('data-review-client') === focusReturnClientId,
    );
    (button ?? headingRef.current)?.focus();
    focusReturned.current();
  }, [focusReturnClientId, pending, page]);

  const current =
    page?.kind === 'ready' ? page.rows.filter((row) => row.status === 'current' && !row.pending_reduction) : [];
  const pageRestricted =
    current.length > 0 &&
    (preflight || (!selection && (currentReview || operation?.blocked)) || current.every((row) => !row.reducible));
  const reviewDisabled = pending || reducing || !!selection || currentReview || operation?.blocked;

  function review(row: GrantedConsent, target: string) {
    if (!selection || selection.consent.client_id !== row.client_id || preflight) return null;
    const name = row.display_name?.trim();
    const disconnect = isDeveloperClientId(row.client_id);
    const removed = selection.consent.granted.filter((scope) => !selection.retained.includes(scope));
    return (
      <fieldset
        ref={reviewElement}
        tabIndex={-1}
        disabled={reducing || pending}
        className={
          authFocusClass + ' flex min-w-0 flex-col gap-5 rounded-sm wrap-anywhere ring-offset-4 ring-offset-background'
        }
        aria-busy={reducing}
      >
        <legend className="sr-only">{m.auth_inventory_review_named({ name: target })}</legend>
        {!selection.confirming ? <p>{m.auth_inventory_choose_removals()}</p> : null}
        {selection.retained.length ? (
          <div className="grid min-w-0 gap-3">
            <h4 className="font-semibold">{m.auth_inventory_retained()}</h4>
            <ConnectedPermissions
              scopes={selection.retained}
              label={m.auth_inventory_retained()}
              action={selection.confirming ? undefined : { kind: 'remove', select: onRemovePermission }}
            />
          </div>
        ) : null}
        {removed.length > 0 ? (
          <div className="grid min-w-0 gap-3 border-t pt-3">
            <h4 className="font-semibold">{m.auth_inventory_removed()}</h4>
            <ConnectedPermissions
              scopes={removed}
              label={m.auth_inventory_removed()}
              showExplanation={!selection.retained.some((scope) => permissionDescription(scope).unknown)}
              action={selection.confirming ? undefined : { kind: 'restore', select: onRestorePermission }}
            />
          </div>
        ) : null}
        {selection.confirming ? (
          <div className="grid gap-1 border-t pt-3 text-sm">
            {account ? <PermissionAccount account={account} /> : null}
            {name ? (
              <p className="font-semibold">
                <bdi>{name}</bdi>
              </p>
            ) : null}
            <p>
              <ClientIdentifier id={row.client_id} />
            </p>
            <p>
              {m.auth_inventory_removed()} ({removed.length})
            </p>
            <p className="text-base font-medium">
              {selection.retained.length > 0
                ? m.auth_inventory_reduce_confirm()
                : disconnect
                  ? m.auth_inventory_remove_signin_confirm()
                  : m.auth_inventory_remove_confirm()}
            </p>
          </div>
        ) : null}
        <div className="grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap">
          {selection.confirming ? (
            <>
              <Button
                type="button"
                className="col-span-2 h-auto py-2"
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
            <Button type="button" disabled={removed.length === 0 || reducing || pending} onClick={onConfirmReview}>
              {m.auth_inventory_review_removal()}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className={row.granted.length === 1 ? 'col-span-2' : undefined}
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
      {!preflight ? (
        <p className="-mb-3 text-sm font-medium text-muted-foreground">{m.auth_security_connections()}</p>
      ) : null}
      <h2 id="inventory-consents-heading" ref={headingRef} tabIndex={-1} className="font-semibold">
        {m.auth_inventory_consents_heading()}
      </h2>
      {(page?.kind === 'ready' && page.rows.length > 0) || (!preflight && !selection) ? (
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2">
          {page?.kind === 'ready' && page.rows.length > 0 ? (
            <div className="grid min-w-0 flex-1 basis-80 gap-3">
              {account && !preflight ? <PermissionAccount account={account} /> : null}
              <PermissionLimits />
              {pageRestricted ? <ChangesUnavailable unknown={currentReview} /> : null}
            </div>
          ) : null}
          {!preflight && !selection ? (
            <a
              href="/sharing"
              className={
                authFocusClass + ' inline-flex min-h-11 w-fit items-center text-sm underline underline-offset-4'
              }
            >
              {sharingMessages().heading}
            </a>
          ) : null}
        </div>
      ) : null}
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}
      {pending ? <p role="status">{m.auth_inventory_loading()}</p> : null}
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
        <Button type="button" variant="outline" disabled={pending} onClick={onReviewCurrent}>
          {m.auth_connected_review_current()}
        </Button>
      ) : null}
      {page?.kind === 'ready' ? (
        <>
          <p role="status" className="sr-only">
            {m.auth_connected_page_count({ count: page.rows.length })}
          </p>
          {!page.rows.length ? (
            <p>{m.auth_inventory_consents_empty()}</p>
          ) : (
            <ItemGroup className="auth-inventory-rows" aria-label={m.auth_inventory_consents_heading()}>
              {page.rows.map((row) => {
                const disconnect = isDeveloperClientId(row.client_id);
                const selected = selection?.consent.client_id === row.client_id;
                const name = applicationName(row, page.rows);
                return (
                  <Item key={row.client_id} render={<li />} className="py-5">
                    <ItemContent className="min-w-0 gap-3 wrap-anywhere">
                      <ApplicationIdentity
                        reviewing={selected}
                        row={row}
                        showRestriction={!pageRestricted}
                        showIdentifier={preflight || selected || name !== row.display_name?.trim()}
                      />
                      {selected ? (
                        review(row, name)
                      ) : row.granted.length ? (
                        <>
                          <ConnectedPermissions
                            overview
                            scopes={row.granted}
                            label={permissionCount(row.granted.length)}
                          />
                          {row.reducible && row.status === 'current' && !row.pending_reduction && !preflight ? (
                            <div className="grid grid-cols-2 items-stretch gap-2 sm:flex sm:flex-wrap">
                              {row.granted.length > 1 ? (
                                <Button
                                  variant="outline"
                                  data-review-client={row.client_id}
                                  aria-label={m.auth_inventory_review_named({ name })}
                                  disabled={reviewDisabled}
                                  onClick={() => onSelect(row, false)}
                                >
                                  {m.auth_consent_heading()}
                                </Button>
                              ) : null}
                              <Button
                                variant={row.granted.length > 1 ? 'ghost' : 'outline'}
                                className={row.granted.length === 1 ? 'col-span-2' : undefined}
                                data-review-client={row.client_id}
                                aria-label={
                                  disconnect
                                    ? m.auth_connected_disconnect_named({ name })
                                    : m.auth_inventory_remove_named({ name })
                                }
                                disabled={reviewDisabled}
                                onClick={() => onSelect(row, true)}
                              >
                                {disconnect ? m.auth_connected_disconnect() : m.auth_connected_remove_all()}
                              </Button>
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </ItemContent>
                  </Item>
                );
              })}
            </ItemGroup>
          )}
          <nav aria-label={m.auth_inventory_consents_heading()} className="flex flex-wrap items-center gap-2">
            {canNavigatePrevious ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || reducing || !!selection}
                onClick={() => onNavigate(previousCursor, 'previous')}
              >
                {m.auth_inventory_previous()}
              </Button>
            ) : null}
            {page.next ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || reducing || !!selection}
                onClick={() => onNavigate(page.next!, 'next')}
              >
                {m.auth_inventory_next()}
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
            {canReloadCurrent ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending || reducing || !!selection}
                onClick={onReloadCurrent}
              >
                {m.auth_connected_reload_current()}
              </Button>
            ) : null}
          </nav>
        </>
      ) : null}
    </section>
  );
}

export function ConnectedApplicationReview({
  account,
  ...options
}: ConnectedApplicationReviewOptions & { account?: PermissionActor | undefined }) {
  return <ConnectedApplicationReviewView account={account} {...useConnectedApplicationReview(options)} />;
}
