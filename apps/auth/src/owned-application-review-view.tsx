import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ChevronRight } from 'lucide-react';
import { useId, useRef } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Item, ItemContent, ItemGroup } from '@rezics/ui/shadcn/item';
import { AuthButton as Button, authLinkClass } from './button';
import { authFocusClass } from './auth-task-view';
import { m } from './paraglide/messages.js';
import { Permission } from './permission-view';
import { useOwnedApplicationReview, type OwnedApplicationReviewOptions } from './owned-application-review';

function focusDetails(heading: HTMLHeadingElement | null) {
  heading?.focus();
}

export function OwnedApplicationReview(options: OwnedApplicationReviewOptions) {
  const review = useOwnedApplicationReview(options);
  const id = useId();
  const section = useRef<HTMLElement>(null);
  const { observation } = review;
  const pending = observation.kind === 'loading';
  const page = observation.kind === 'ready' ? observation.page : null;
  const failure = observation.kind === 'failed' ? observation.failure : null;
  const retired = observation.kind === 'retired';

  function close(clientId: string, index: number) {
    review.toggle(clientId);
    section.current?.querySelector<HTMLButtonElement>(`[data-owned-control="${index}"]`)?.focus();
  }

  const failureText =
    failure === 'signed-out'
      ? m.auth_account_operation_sign_in_required()
      : failure === 'denied'
        ? m.auth_inventory_denied()
        : failure === 'expired'
          ? m.auth_owned_expired()
          : m.auth_inventory_unavailable();
  const copyText =
    review.copy?.status === 'pending'
      ? m.auth_owned_copy_pending()
      : review.copy?.status === 'copied'
        ? m.auth_owned_copied()
        : review.copy?.status === 'failed'
          ? m.auth_owned_copy_failed()
          : '';

  return (
    <section
      ref={section}
      id={options.preflight ? undefined : 'applications'}
      tabIndex={options.preflight ? undefined : -1}
      aria-labelledby={`${id}-heading`}
      className="flex min-w-0 flex-col gap-4 text-start wrap-anywhere"
    >
      <h2
        ref={review.heading}
        id={`${id}-heading`}
        tabIndex={-1}
        className="font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
      >
        {m.auth_inventory_clients_heading()}
      </h2>
      {options.preflight ? (
        <div className="grid gap-1">
          <p>{m.auth_inventory_preflight()}</p>
          <a
            href="/security#applications"
            className={authFocusClass + ' inline-flex min-h-11 w-fit items-center underline underline-offset-4'}
          >
            {m.auth_account_delete_applications()}
          </a>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex-1 basis-80 text-muted-foreground">{m.auth_owned_description()}</p>
          <a className={authLinkClass()} href="/developers">
            {m.auth_home_developers()}
          </a>
        </div>
      )}
      <div role="status" aria-live="polite" aria-atomic="true" className="text-sm">
        {pending ? <p>{m.auth_inventory_loading()}</p> : null}
        {failure ? <p>{failureText}</p> : null}
        {page ? (
          <p className={!page.rows.length && !page.next ? 'sr-only' : undefined}>
            {m.auth_owned_page_count({ count: page.rows.length })}{' '}
            {page.next ? m.auth_owned_next_available() : m.auth_owned_no_next()}
          </p>
        ) : null}
      </div>
      {page ? (
        page.rows.length ? (
          <ItemGroup className="auth-inventory-rows" aria-label={m.auth_inventory_clients_heading()}>
            {page.rows.map((row, index) => {
              const name = row.display_name?.trim() ? row.display_name : m.auth_inventory_unnamed();
              const peers = page.rows.map((other) => other.client_id);
              const ambiguous =
                !row.display_name?.trim() ||
                page.rows.some((other) => other !== row && other.display_name?.trim() === row.display_name?.trim());
              const expanded = review.expanded.has(row.client_id);
              const identifier = ambiguous ? shortenIdentifier(row.client_id, peers) : undefined;
              const detailsId = `${id}-details-${index}`;
              return (
                <Item key={row.client_id} render={<li />} size="sm">
                  <ItemContent className="min-w-0 gap-3">
                    <button
                      type="button"
                      className="flex min-h-11 w-full items-center gap-3 rounded-lg text-start hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
                      data-owned-control={index}
                      aria-expanded={expanded}
                      aria-controls={expanded ? detailsId : undefined}
                      aria-describedby={detailsId + '-state'}
                      aria-label={
                        identifier
                          ? m.auth_owned_details_for({ name, identifier })
                          : m.auth_owned_details() + ' · ' + name
                      }
                      onClick={() => (expanded ? close(row.client_id, index) : review.toggle(row.client_id))}
                    >
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <bdi className="text-base font-semibold wrap-anywhere">{name}</bdi>
                          <Badge
                            id={detailsId + '-state'}
                            variant="secondary"
                            className="max-w-full whitespace-normal wrap-anywhere"
                          >
                            {row.disabled ? m.auth_owned_disabled() : m.auth_owned_enabled()}
                          </Badge>
                        </span>
                        {identifier && (
                          <code dir="ltr" className="text-xs text-muted-foreground wrap-anywhere">
                            {identifier}
                          </code>
                        )}
                      </span>
                      <span className="text-sm font-medium">{m.auth_owned_details()}</span>
                      <ChevronRight
                        aria-hidden="true"
                        className={expanded ? 'size-4 shrink-0 rotate-90' : 'size-4 shrink-0'}
                      />
                    </button>
                    {expanded ? (
                      <div
                        id={detailsId}
                        role="region"
                        aria-labelledby={`${detailsId}-heading`}
                        className="grid min-w-0 gap-3 border-t border-border pt-3"
                      >
                        <h3
                          ref={focusDetails}
                          id={`${detailsId}-heading`}
                          tabIndex={-1}
                          className="grid min-w-0 gap-1 font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                        >
                          <span>{name}</span>
                          <code className="select-text font-mono text-sm wrap-anywhere">{row.client_id}</code>
                        </h3>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="justify-self-start"
                          disabled={review.copy?.status === 'pending'}
                          aria-describedby={detailsId + '-copy'}
                          onClick={() => void review.copyNow(row.client_id)}
                        >
                          {m.auth_owned_copy()}
                        </Button>
                        <p id={detailsId + '-copy'} role="status" className="text-sm empty:sr-only">
                          {review.copy?.clientId === row.client_id ? copyText : ''}
                        </p>
                        <h4 className="font-medium">{m.auth_owned_scopes()}</h4>
                        <p className="text-sm text-muted-foreground">{m.auth_owned_capabilities()}</p>
                        {row.scopes.length ? (
                          <ul aria-label={m.auth_owned_scopes()} className="grid min-w-0 gap-3">
                            {row.scopes.map((scope) => (
                              <li key={scope} className="grid min-w-0 gap-1 select-text">
                                <Permission scope={scope} />
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>{m.auth_owned_scopes_empty()}</p>
                        )}
                        {row.disabled ? (
                          <p className="text-sm text-muted-foreground">{m.auth_owned_disabled_note()}</p>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="justify-self-start"
                          onClick={() => close(row.client_id, index)}
                        >
                          {m.auth_owned_close()}
                        </Button>
                      </div>
                    ) : null}
                  </ItemContent>
                </Item>
              );
            })}
          </ItemGroup>
        ) : (
          <p>{m.auth_owned_empty()}</p>
        )
      ) : null}
      {!retired ? (
        <nav
          aria-label={m.auth_inventory_clients_heading()}
          className="flex min-w-0 flex-wrap items-center gap-2"
          aria-busy={pending}
        >
          {failure ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={review.retry}>
              {m.auth_owned_retry()}
            </Button>
          ) : null}
          {review.previous ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={review.previousPage}>
              {m.auth_inventory_previous()}
            </Button>
          ) : null}
          {page?.next ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={review.next}>
              {m.auth_inventory_next()}
            </Button>
          ) : null}
          {review.accepted ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={review.reload}>
              {m.auth_owned_reload()}
            </Button>
          ) : null}
          {review.canRestart ? (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={review.restart}>
              {m.auth_owned_restart()}
            </Button>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
