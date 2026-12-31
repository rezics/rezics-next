import { useLayoutEffect, type ReactNode } from 'react';
import { AUTH_PAGE_OPERATION_CLIENT_ID, AUTH_PAGE_OPERATION_SCOPES } from '@rezics/auth-contract';
import type { SharingTransport } from '../../sharing-request';
import { AuthShell } from '../../frame';
import { operationKeyFor, storePendingOrganizationHandle, type AccountSessionResult } from '../../account-operations';
import { storePendingAccountOperationStepUp } from '../../account-operation-step-up';
import type { GrantedConsent, InventoryPage, InventoryView } from '../../security-inventory';
import type { InventorySource } from '../../security-inventory-view';

export const readerAccount = { account_id: 'story-a', email: 'reader@example.test' };
export const storyAccount = 'story-account';
const organizationHuman = '10000000-0000-7000-8000-000000000001';
export function session(kind: 'organization' | 'delete'): AccountSessionResult {
  return {
    kind: 'ready',
    accountId: kind === 'organization' ? organizationHuman : storyAccount,
    clientId: AUTH_PAGE_OPERATION_CLIENT_ID,
    scopes: [...AUTH_PAGE_OPERATION_SCOPES[kind]],
  };
}

export const populatedInventory: InventorySource = async <V extends InventoryView>(
  view: V,
  cursor?: string,
): Promise<InventoryPage<V>> => {
  const page =
    view === 'clients'
      ? {
          kind: 'ready',
          rows: [
            {
              client_id: 'owned-app',
              display_name: cursor
                ? 'Reading companion'
                : 'A reading application with a long name for shared ownership responsibilities',
              disabled: false,
              scopes: ['subject:read'],
            },
          ],
          next: cursor ? null : 'signed-story-next',
        }
      : {
          kind: 'ready',
          rows: [
            {
              client_id: 'third-party',
              display_name: 'Reading companion',
              granted: ['openid', 'offline_access', 'subject:read'],
              status: 'current',
              reducible: true,
              pending_reduction: false,
            },
            {
              client_id: 'first-party',
              display_name: 'REZICS',
              granted: ['openid'],
              status: 'current',
              reducible: false,
              pending_reduction: false,
            },
            {
              client_id: 'reducing',
              display_name: 'Reading archive',
              granted: [],
              status: 'unavailable',
              reducible: false,
              pending_reduction: true,
            },
          ],
          next: null,
        };
  return page as InventoryPage<V>;
};
export const emptyInventory: InventorySource = async () => ({ kind: 'ready', rows: [], next: null });
export const unavailableInventory: InventorySource = async () => ({ kind: 'unavailable' });
export const deniedInventory: InventorySource = async () => ({ kind: 'denied' });
export const preparingInventory: InventorySource = () => new Promise(() => {});

type Mode =
  | 'success'
  | 'refused'
  | 'closed'
  | 'unavailable'
  | 'unknown'
  | 'unknown-then-refused'
  | 'approval-pending'
  | 'execution-pending'
  | 'last-credential';
const defaultGrants = [
  {
    client_id: 'third-party',
    display_name: 'Reading companion',
    granted: ['openid', 'offline_access', 'subject:read'],
  },
];

/** Story-only HTTP responses. These are presentation fixtures, not native outcome evidence. */
export function AuthStory({
  children,
  mode = 'success',
  grants = defaultGrants,
  onConsent,
  onRenamePasskey,
  onReduceDevice,
  sharing,
  returning,
  returningSubmitted,
}: {
  children: ReactNode;
  mode?: Mode;
  sharing?: SharingTransport;
  onConsent?: (client: string, retained: string[]) => void;
  onRenamePasskey?: (id: string, name: string) => boolean;
  onReduceDevice?: (id: string, scopes: string[]) => boolean;
  grants?: Pick<GrantedConsent, 'client_id' | 'display_name' | 'granted'>[];
  returning?: 'delete' | 'organization';
  returningSubmitted?: boolean;
}) {
  useLayoutEffect(() => {
    const originalFetch = globalThis.fetch;
    for (const key of [
      'rezics.account-operation.pending',
      'rezics.account-operation.step-up',
      'rezics.organization.pending-handle',
    ])
      window.sessionStorage.removeItem(key);
    if (returning) {
      const operation =
        returning === 'delete'
          ? { kind: 'delete' as const, accountId: storyAccount }
          : { kind: 'organization' as const, handle: 'reading-group' };
      const accountId = returning === 'organization' ? organizationHuman : storyAccount;
      const keyResult = operationKeyFor(operation, accountId);
      if (keyResult.kind === 'refused') throw new Error('Story operation-key storage is unavailable.');
      const operationKey = keyResult.key;
      storePendingAccountOperationStepUp({
        kind: returning,
        accountId,
        operationKey,
        operation,
        submitted: returningSubmitted ?? false,
      });
      if (returning === 'organization') storePendingOrganizationHandle('reading-group');
    }
    let approvals = 0;
    let executions = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
      const path = url.pathname;
      if (path === '/device/reduce' && onReduceDevice) {
        const { session_id, scopes } = JSON.parse(String(init?.body));
        return onReduceDevice(session_id, scopes)
          ? Response.json({ status: 'reduced' })
          : Response.json({ error: 'stale_review' }, { status: 409 });
      }
      if (path === '/passkeys/rename' && onRenamePasskey) {
        const { id, name, reviewed_account_id } = JSON.parse(String(init?.body));
        return reviewed_account_id === storyAccount && onRenamePasskey(id, name)
          ? Response.json({ id, name })
          : Response.json({ error: 'credential_effect_denied', effect_status: 'not_applied' }, { status: 409 });
      }
      if (path === '/connect/sharing') {
        const request = JSON.parse(String(init?.body));
        if (!sharing) return Response.json(null, { status: 503 });
        const result = await sharing(request, init?.signal ?? new AbortController().signal);
        return Response.json(result.body, { status: result.ok ? 200 : result.status });
      }
      const grant = grants.find((candidate) => path === '/consent/' + encodeURIComponent(candidate.client_id));
      if (grant)
        return Response.json({
          client_id: grant.client_id,
          display_name: grant.display_name,
          scopes: grant.granted,
          requested: url.searchParams.get('scope')?.split(' ').filter(Boolean) ?? [],
          granted: grant.granted,
          pending_reduction: false,
          acting_account: { account_id: storyAccount, email: 'reader@example.test' },
          decisions: { allow: true, decline: true, switch_account: true },
        });
      if (
        !['/account-operations/approve', '/account-operations/execute', '/consent', '/passkeys/remove'].includes(path)
      )
        return originalFetch(input, init);
      if (path === '/account-operations/approve') {
        approvals++;
        if (mode === 'approval-pending') return new Promise<Response>(() => {});
        if (mode === 'unknown-then-refused' && approvals > 1)
          return Response.json({ error: 'account_operation_denied', effect_status: 'not_applied' }, { status: 403 });
      }
      if (path === '/account-operations/execute') {
        executions++;
        if (mode === 'execution-pending') return new Promise<Response>(() => {});
        if (mode === 'unknown-then-refused' && executions <= 2) throw new TypeError('Story: lost response');
      }
      if (mode === 'unknown' && ['/account-operations/execute', '/consent'].includes(path))
        throw new TypeError('Story: lost response');
      if (mode === 'refused' && path === '/consent')
        return Response.json({ error: 'authentication_denied', code: 'stale_review' }, { status: 409 });
      const failure =
        mode === 'unavailable'
          ? 503
          : mode === 'closed'
            ? 403
            : mode === 'refused' || mode === 'last-credential'
              ? 409
              : 0;
      if (failure)
        return Response.json(
          { error: mode === 'closed' ? 'platform_closed' : 'account_operation_denied', effect_status: 'not_applied' },
          { status: failure },
        );
      if (path === '/account-operations/approve')
        return Response.json({
          reference: 'story.' + 'a'.repeat(43),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        });
      if (path === '/consent') {
        const body = JSON.parse(String(init?.body));
        onConsent?.(body.client_id, body.scope);
        return Response.json({ client_id: body.client_id, scope: body.scope });
      }
      if (path === '/passkeys/remove') return Response.json({});
      const body = JSON.parse(String(init?.body)) as { operation: { kind: string; accountId?: string } };
      return Response.json({ accountId: body.operation.accountId ?? '20000000-0000-7000-8000-000000000002' });
    }) as typeof fetch;
    return () => {
      globalThis.fetch = originalFetch;
    };
  }, [mode, returning, grants, onConsent, onRenamePasskey, onReduceDevice, sharing]);
  return <AuthShell>{children}</AuthShell>;
}

export async function waitFor<T>(read: () => T | null | undefined | false): Promise<T> {
  const end = Date.now() + 10_000;
  for (;;) {
    const result = read();
    if (result) return result;
    if (Date.now() > end) throw new Error('Expected page state did not appear');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }
}
export function fill(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
export function accountChoice(canvas: HTMLElement, email: string) {
  return [...canvas.querySelectorAll('button bdi')].find((line) => line.textContent === email)?.closest('button');
}

export function button(canvas: HTMLElement, label: string): HTMLButtonElement | undefined {
  const controls = [...canvas.querySelectorAll('button')];
  return (
    controls.find((entry) => entry.textContent?.trim() === label) ??
    controls.find((entry) => entry.getAttribute('aria-label') === label)
  );
}
