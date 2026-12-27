import { useLayoutEffect, useState } from 'react';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { ConnectedApplicationReview } from '../../../connected-application-review-view';
import { AuthPage, AuthShell } from '../../../frame';
import { Route } from '../../../routes/consent';
import { m } from '../../../paraglide/messages.js';
import { button, populatedInventory, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Connected Applications/Consent Outcome History',
  id: 'pages-account-consent-outcome-history',
};
type Mode =
  | 'signed-out'
  | 'initial-not-found'
  | 'not-found'
  | 'failed'
  | 'loading'
  | 'replacement'
  | 'replacement-approved'
  | 'acknowledged'
  | 'approved'
  | 'declined'
  | 'pending'
  | 'mixed'
  | 'long-copy'
  | 'recovered';
const replacement = { account_id: 'replacement-viewer', email: 'samira@international-library.example.test' };
const replacementApp = 'Internationales Archiv für gemeinsame Sammlungen und Veröffentlichungen';

// Presentation responses only; the stories make no native execution claim.
function Visit({ mode }: { mode: Mode }) {
  const mixed = mode === 'mixed';
  const scope = mixed
    ? 'openid offline_access archive:write archive:read'
    : mode === 'long-copy'
      ? 'openid organization:membership access:grant gate:any gate:vault account:read'
      : 'openid';
  const [ready, setReady] = useState(false);
  const [router] = useState(() => {
    const parent = createRootRoute();
    const consent = createRoute({
      getParentRoute: () => parent,
      path: '/consent',
      component: Route.options.component!,
    });
    // The same app name appears under a different client and account in this independent inventory.
    const security = createRoute({
      getParentRoute: () => parent,
      path: '/security',
      component: () => (
        <AuthPage heading={m.auth_security_heading()}>
          <ConnectedApplicationReview
            account={{ accountId: replacement.account_id, email: replacement.email }}
            source={populatedInventory}
            operation={{ blocked: true, begin: () => null }}
          />
        </AuthPage>
      ),
    });
    return createRouter({
      routeTree: parent.addChildren([consent, security]),
      history: createMemoryHistory({
        initialEntries: [`/consent?client_id=story-consent&scope=${encodeURIComponent(scope)}`],
      }),
    });
  });
  useLayoutEffect(() => {
    const original = globalThis.fetch;
    const accounts = mode === 'replacement-approved' ? ['story-viewer', replacement.account_id] : ['story-viewer'];
    const markers = accounts.map((account) => {
      const key = `auth.consent.pending:${JSON.stringify([account, 'story-consent', scope])}`;
      const retained = window.sessionStorage.getItem(key);
      window.sessionStorage.removeItem(key);
      return { key, retained };
    });
    let reads = 0;
    let posts = 0;
    let release: ((response: Response) => void) | undefined;
    const review = {
      client_id: 'story-consent',
      display_name: mixed
        ? null
        : mode === 'long-copy'
          ? 'Internationale Lesegemeinschaft für gemeinsame Sammlungen, Leselisten und Veröffentlichungen'
          : 'Reading companion',
      scopes: mixed ? ['openid', 'offline_access', 'subject:read'] : scope.split(' '),
      requested: scope.split(' '),
      granted: mixed ? ['openid', 'subject:read'] : [],
      pending_reduction: false,
      acting_account: { account_id: 'story-viewer', email: 'reader@example.test' },
      decisions: { allow: true, decline: true, switch_account: true },
    };
    globalThis.fetch = (async (_input, init) => {
      if (init?.method === 'POST') {
        posts++;
        if (mode === 'pending')
          return new Promise<Response>((resolve) => {
            release = resolve;
          });
        return mixed ||
          mode === 'long-copy' ||
          mode === 'acknowledged' ||
          ((mode === 'approved' || mode === 'replacement-approved') && posts > 1)
          ? Response.json({
              client_id: review.client_id,
              account_id: mode === 'replacement-approved' ? replacement.account_id : review.acting_account.account_id,
              requested: review.requested,
              scope: mixed ? ['openid', 'subject:read', 'offline_access'] : review.requested,
            })
          : Response.json({ code: 'unavailable' }, { status: 503 });
      }
      if (mode === 'initial-not-found') return Response.json({}, { status: 404 });
      if (++reads === 1 || (mode === 'recovered' && reads > 2)) return Response.json(review);
      if (mode === 'loading')
        return new Promise<Response>((resolve) => {
          release = resolve;
        });
      if (mode === 'approved' || mode === 'declined') return Response.json(review);
      if (mode === 'replacement-approved')
        return Response.json({
          ...review,
          display_name: replacementApp,
          acting_account: replacement,
          scopes: ['openid', 'archive:read'],
          // The later read reports a permission absent from the acknowledgement.
          granted: reads > 2 ? ['openid', 'archive:read'] : [],
        });
      if (mode === 'replacement')
        return Response.json({
          ...review,
          display_name: 'Current application',
          acting_account: { account_id: 'replacement-viewer', email: null },
          pending_reduction: true,
          decisions: { ...review.decisions, allow: false },
        });
      return Response.json(
        { code: 'unavailable' },
        { status: mode === 'signed-out' ? 401 : mode === 'not-found' ? 404 : 503 },
      );
    }) as typeof fetch;
    setReady(true);
    return () => {
      release?.(Response.json({ code: 'unavailable' }, { status: 503 }));
      globalThis.fetch = original;
      for (const { key, retained } of markers) {
        if (retained === null) window.sessionStorage.removeItem(key);
        else window.sessionStorage.setItem(key, retained);
      }
    };
  }, [mode, mixed, scope]);
  return (
    <div className="bg-background text-foreground">
      <AuthShell>{ready ? <RouterProvider router={router} /> : null}</AuthShell>
    </div>
  );
}
async function reachHistory(canvas: HTMLElement, pending = false, loading = false) {
  (await waitFor(() => button(canvas, m.auth_consent_approve()))).click();
  if (pending) {
    await waitFor(() => canvas.textContent?.includes(m.auth_consent_sending()));
    canvas.querySelector<HTMLAnchorElement>('a[href^="/login?"]')!.click();
    await waitFor(() => document.querySelector('[role="alertdialog"]'));
    return;
  }
  (await waitFor(() => button(canvas, m.auth_consent_review_current()))).click();
  if (!loading) await waitFor(() => !canvas.textContent?.includes(m.auth_consent_loading()));
}
export const SignedOutUnknown = {
  render: () => <Visit mode="signed-out" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement),
};
export const ApplicationNotFound = {
  render: () => <Visit mode="initial-not-found" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => button(canvasElement, m.auth_consent_check_request()));
    if (canvasElement.textContent?.includes(m.auth_consent_history_unknown()))
      throw new Error('A failed lookup alone cannot establish an earlier submission.');
  },
};
export const NotFoundUnknown = {
  render: () => <Visit mode="not-found" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await reachHistory(canvasElement);
    await waitFor(() => button(canvasElement, m.auth_consent_check_request()));
    if (
      !canvasElement.textContent?.includes(m.auth_consent_history_unknown()) ||
      !canvasElement.querySelector('a[href="/security#connections"]') ||
      button(canvasElement, m.auth_consent_approve()) ||
      ['reader@example.test', 'Reading companion', 'story-consent'].some((value) =>
        canvasElement.textContent?.includes(value),
      )
    )
      throw new Error('Keep the notice and Connected apps link without exposing the former review.');
  },
};
export const ReadFailedUnknown = {
  render: () => <Visit mode="failed" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement),
};
export const LoadingUnknown = {
  render: () => <Visit mode="loading" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement, false, true),
};
export const ReplacementWithReductionPending = {
  render: () => <Visit mode="replacement" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement),
};
export const AcknowledgedThenUnavailable = {
  render: () => <Visit mode="acknowledged" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement),
};
export const LeavingPendingDecision = {
  render: () => <Visit mode="pending" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => reachHistory(canvasElement, true),
};

async function latest(canvas: HTMLElement, decision: 'approve' | 'decline') {
  await reachHistory(canvas);
  (
    await waitFor(() => button(canvas, decision === 'approve' ? m.auth_consent_approve() : m.auth_consent_decline()))
  ).click();
  await waitFor(() =>
    canvas.textContent?.includes(
      decision === 'approve' ? m.auth_consent_approved() : m.auth_consent_declined_after_submission(),
    ),
  );
}
export const UnknownThenApproved = {
  render: () => <Visit mode="approved" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => latest(canvasElement, 'approve'),
};

export const ApprovalAfterAccountChange = {
  render: () => <Visit mode="replacement-approved" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await latest(canvasElement, 'approve');
    const check = button(canvasElement, m.auth_consent_review_current())!;
    const earlier = button(canvasElement, m.auth_consent_history_dismiss_first())!.closest('section')!;
    const summary = check.closest('[tabindex="-1"]')!;
    if (
      document.activeElement !== summary ||
      !summary.textContent?.includes(replacement.email) ||
      !summary.textContent.includes(replacementApp) ||
      !summary.textContent.includes(m.auth_consent_approved_permissions()) ||
      !(summary.compareDocumentPosition(earlier) & Node.DOCUMENT_POSITION_FOLLOWING)
    )
      throw new Error('Focus the approved app and acting account with the current permissions check before history.');
    if (
      !earlier.textContent?.includes(m.auth_consent_history_unknown()) ||
      [replacement.email, replacementApp, 'story-consent', 'openid'].some((text) =>
        earlier.textContent?.includes(text),
      ) ||
      canvasElement.textContent?.includes('reader@example.test') ||
      canvasElement.textContent?.includes('archive:read')
    )
      throw new Error(
        'Historical uncertainty must stay generic and the approval must show only the acknowledged permissions.',
      );
  },
};

export const UnknownThenDeclined = {
  render: () => <Visit mode="declined" />,
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => latest(canvasElement, 'decline'),
};

export const MixedAccess = {
  name: 'New and existing access for an unnamed app',
  render: () => <Visit mode="mixed" />,
};

export const LongLocaleConsentReview = {
  name: 'Review six new permissions',
  render: () => <Visit mode="long-copy" />,
};
export const IndependentReadRecovery = {
  render: () => <Visit mode="recovered" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await reachHistory(canvasElement);
    (await waitFor(() => button(canvasElement, m.auth_consent_check_request()))).click();
    await waitFor(() => button(canvasElement, m.auth_consent_approve()));
    if (!canvasElement.textContent?.includes(m.auth_consent_history_unknown()))
      throw new Error('A recovered current review must retain earlier uncertainty');
  },
};
