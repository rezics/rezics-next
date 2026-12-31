import type { NamedDevice } from '@rezics/auth-contract';
import { useLayoutEffect, useRef, useState } from 'react';
import { ErrorAlert } from './alert';
import { authPostBounded } from './api';
import { AuthButton as Button } from './button';
import { m } from './paraglide/messages.js';
import { permissionRemovalLabel } from './permission-description';
import { Permission } from './permission-view';
import { SecurityActionReview } from './security-target-review';

type Lease = { isCurrent(): boolean; finish(): void; signal: AbortSignal };
type Review = { lease: Lease; scope: string; sending: boolean };

export function SecurityDeviceGrant({
  sessionId,
  viewerId,
  device,
  subject,
  disabled,
  begin,
  reduced,
  signedOut,
}: {
  sessionId: string;
  viewerId: string;
  device: NamedDevice;
  subject: string;
  disabled: boolean;
  begin(): Lease | null;
  reduced(scopes: string[]): void;
  signedOut(): void;
}) {
  const [open, setOpen] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [result, setResult] = useState<'reduced' | 'unknown' | null>(null);
  const unknown = result === 'unknown';
  const active = useRef<Review | null>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  useLayoutEffect(
    () => () => {
      const current = active.current;
      active.current = null;
      current?.lease.finish();
    },
    [],
  );

  function select(scope: string) {
    if (disabled || active.current || unknown || device.scopes.length <= 1) return;
    const lease = begin();
    if (!lease) return;
    active.current = { lease, scope, sending: false };
    setReview(active.current);
  }

  function close(expected: Review) {
    if (active.current !== expected || !expected.lease.isCurrent()) return;
    active.current = null;
    setReview(null);
    expected.lease.finish();
    toggle.current?.focus();
  }

  async function confirm(expected: Review) {
    if (active.current !== expected || expected.sending || !expected.lease.isCurrent()) return;
    const submitted = { ...expected, sending: true };
    active.current = submitted;
    setReview(submitted);
    const scopes = device.scopes.filter((scope) => scope !== submitted.scope);
    const response = await authPostBounded(
      '/device/reduce',
      { reviewed_session_id: viewerId, session_id: sessionId, reviewed_scopes: device.scopes, scopes },
      256,
      submitted.lease.signal,
    );
    if (active.current !== submitted || !submitted.lease.isCurrent()) return;
    close(submitted);
    if (!response.ok && response.status === 401) return signedOut();
    if (
      response.ok &&
      response.body &&
      typeof response.body === 'object' &&
      Object.keys(response.body).length === 1 &&
      'status' in response.body &&
      response.body.status === 'reduced'
    ) {
      setOpen(false);
      setResult('reduced');
      reduced(scopes);
    } else {
      // A missing acknowledgement cannot distinguish a stale review from a lost reply.
      setResult('unknown');
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      <Button
        ref={toggle}
        type="button"
        variant="outline"
        className="justify-self-start"
        aria-expanded={open}
        aria-label={m.auth_inventory_review_named({ name: subject })}
        aria-disabled={Boolean(review)}
        onClick={() => {
          if (active.current) return;
          if (!unknown) setResult(null);
          setOpen(!open);
        }}
      >
        {device.scopes.length === 1
          ? m.auth_inventory_permission({ count: 1 })
          : m.auth_inventory_permissions({ count: device.scopes.length })}
      </Button>
      {result === 'reduced' ? (
        <p role="status" className="text-sm">
          {m.auth_device_reduced()}
        </p>
      ) : null}
      {unknown ? <ErrorAlert>{m.auth_device_reduction_unknown()}</ErrorAlert> : null}
      {review ? (
        review.sending ? (
          <p role="status">{m.auth_inventory_loading()}</p>
        ) : (
          <SecurityActionReview
            title={m.auth_inventory_review_named({ name: subject })}
            consequence={<p>{m.auth_device_reduction_hint()}</p>}
            confirmLabel={m.auth_inventory_reduce()}
            confirm={() => void confirm(review)}
            cancel={() => close(review)}
          >
            <div className="grid gap-1">
              <Permission scope={review.scope} />
            </div>
          </SecurityActionReview>
        )
      ) : open ? (
        <>
          <p className="text-sm text-muted-foreground">{m.auth_device_scope_limit()}</p>
          <ul className="grid min-w-0 gap-3">
            {device.scopes.map((scope) => (
              <li key={scope} className="grid min-w-0 gap-1">
                <Permission scope={scope} compact />
                {device.scopes.length > 1 ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-self-start text-start whitespace-normal"
                    aria-label={permissionRemovalLabel(scope)}
                    disabled={disabled || unknown}
                    onClick={() => select(scope)}
                  >
                    {m.auth_inventory_remove()}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}
