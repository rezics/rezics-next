import { appDecorator } from '../connected-applications/app-journey';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { OperatorTransferPage } from '../../../routes/operators.transfer';
import { AuthShell } from '../../../frame';
import { OPERATOR_MANAGEMENT_PROFILE, storeTransferAttempt, type TransferAttempt } from '../../../operator-transfer';
import { OPERATOR_TRANSFER_PAGE_PATH } from '../../../operator-transfer-page';
import { button, waitFor } from '../../support/auth-story';
import { m } from '../../../paraglide/messages.js';

export default {
  title: 'Account/Managed Accounts/Operator Transfer',
  id: 'pages-account-operator-transfer',
  parameters: {
    rezicsReview: {
      pageIdentity: '/operators/transfer',
      fixtureProvenance: 'Story-only fetch and sessionStorage fixture; no native authorization claim.',
      source: 'Current Storybook build of the worktree source.',
    },
  },
};
const session = {
  kind: 'ready' as const,
  accountId: 'story-human',
  clientId: OPERATOR_MANAGEMENT_PROFILE.client_id,
  scopes: [...OPERATOR_MANAGEMENT_PROFILE.scope],
};
const source: TransferAttempt = {
  accountId: session.accountId,
  side: 'source',
  phase: 'approve',
  request: {
    version: 1,
    previous: {
      operatorAccountId: '00000000-0000-7000-8000-000000000002',
      subjectAccountId: '00000000-0000-7000-8000-000000000001',
      reservationId: '00000000-0000-7000-8000-000000000003',
    },
    expectedVersion: '12',
    operatorAccountId: '00000000-0000-7000-8000-000000000004',
    sourceOperationKey: 'original-source-key',
  },
};
// Presentation fixtures only: no native/runtime acceptance claim.
function Fixture({
  children,
  attempt,
  mode = 'unavailable',
}: {
  children: ReactNode;
  attempt?: TransferAttempt;
  mode?: 'ready' | 'unavailable' | 'denied' | 'conflict' | 'uncertain' | 'refused' | 'proof' | 'signed-out';
}) {
  const [fixtureReady, setFixtureReady] = useState(false);
  useLayoutEffect(() => {
    const release = preparePrivateAuthStoryRequest('/operators/transfer');
    const saved = sessionStorage.getItem('rezics.operator-transfer.attempt');
    const original = globalThis.fetch;
    sessionStorage.removeItem('rezics.operator-transfer.attempt');
    if (attempt) storeTransferAttempt(structuredClone(attempt));
    let transferred: Pick<TransferAttempt['request'], 'previous' | 'operatorAccountId'> | undefined;
    globalThis.fetch = (async (input, init) => {
      const path = String(input);
      if (path === '/session' || path === window.location.origin + '/session')
        return Response.json({
          account_id: attempt?.accountId ?? session.accountId,
          client_id: session.clientId,
          scope: session.scopes,
        });
      if (path === OPERATOR_TRANSFER_PAGE_PATH) {
        const input = JSON.parse(String(init?.body));
        if (input.kind === 'readiness' && (mode === 'proof' || mode === 'signed-out'))
          return Response.json({
            viewer:
              mode === 'proof'
                ? { kind: 'authentication-required', continuation: 'operator-transfer' }
                : { kind: 'signed-out' },
            review: { kind: 'unavailable' },
          });
        if (input.kind === 'readiness')
          return Response.json({
            viewer: { kind: mode === 'refused' ? 'refused' : 'ready' },
            review: { kind: mode === 'refused' ? 'refused' : 'readiness' },
          });
        if (mode === 'unavailable') return new Response(null, { status: 503 });
        if (input.kind === 'source') {
          if (mode === 'denied') return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'refused' } });
          if (mode === 'conflict') return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'changed' } });
          const request = transferred ?? attempt?.request ?? source.request;
          const relation = transferred
            ? {
                previous: {
                  ...request.previous,
                  operatorAccountId: request.operatorAccountId,
                  reservationId: '00000000-0000-7000-8000-000000000005',
                },
                expectedVersion: '13',
              }
            : {
                previous: { ...request.previous, subjectAccountId: input.subjectAccountId },
                expectedVersion: attempt?.request.expectedVersion ?? source.request.expectedVersion,
              };
          return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'source', relation, action: 'allowed' } });
        }
        if (input.kind === 'destination') {
          if (mode === 'denied')
            return Response.json({
              viewer: { kind: 'ready' },
              review: { kind: 'destination', destinationAccountId: input.request.operatorAccountId, action: 'denied' },
            });
          if (mode === 'conflict') return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'changed' } });
          return Response.json({
            viewer: { kind: 'ready' },
            review: { kind: 'destination', destinationAccountId: input.request.operatorAccountId, action: 'allowed' },
          });
        }
      }
      if (path === '/account-operations/approve')
        return mode === 'uncertain' || mode === 'ready'
          ? Response.json({
              reference:
                JSON.parse(String(init?.body)).operation.kind === 'transfer-acceptance'
                  ? 'opaque-destination-acceptance'
                  : 'opaque-source-approval',
              expiresAt: '2030-01-01T00:00:00.000Z',
            })
          : Response.json(
              { error: 'account_operation_denied', effect_status: 'not_applied' },
              { status: mode === 'conflict' ? 409 : 403 },
            );
      if (path === '/account-operations/execute') {
        if (mode === 'uncertain') throw new TypeError('Story: response lost');
        if (mode === 'ready') {
          const { operation } = JSON.parse(String(init?.body));
          transferred = operation;
          return Response.json({ accountId: operation.previous.subjectAccountId });
        }
      }
      throw new Error('Unexpected transfer story request');
    }) as typeof fetch;
    setFixtureReady(true);
    return () => {
      release();
      globalThis.fetch = original;
      if (saved === null) sessionStorage.removeItem('rezics.operator-transfer.attempt');
      else sessionStorage.setItem('rezics.operator-transfer.attempt', saved);
    };
  }, [attempt, mode]);
  return fixtureReady ? <AuthShell>{children}</AuthShell> : null;
}
const page = (
  attempt?: TransferAttempt,
  mode?: 'ready' | 'unavailable' | 'denied' | 'conflict' | 'uncertain' | 'refused' | 'proof' | 'signed-out',
) => (
  <Fixture {...(attempt ? { attempt } : {})} {...(mode ? { mode } : {})}>
    <OperatorTransferPage initial={attempt ? { ...session, accountId: attempt.accountId } : session} />
  </Fixture>
);
async function submit(canvas: HTMLElement) {
  const confirmation = await waitFor(() => canvas.querySelector<HTMLInputElement>('#transfer-confirm'));
  confirmation.click();
  await waitFor(() => !button(canvas, m.auth_transfer_submit())?.disabled);
  button(canvas, m.auth_transfer_submit())!.click();
}
async function hierarchy(canvas: HTMLElement, selector: string) {
  const action = await waitFor(() => canvas.querySelector<HTMLElement>(selector));
  const summary = [...canvas.querySelectorAll('summary')].find(
    (entry) => entry.textContent === m.auth_transfer_guide_heading(),
  );
  const guide = summary?.parentElement as HTMLDetailsElement | undefined;
  if (!guide || guide.open || !(action.compareDocumentPosition(guide) & Node.DOCUMENT_POSITION_FOLLOWING))
    throw new Error('The participant entry must precede the closed handoff guide.');
  const priorFocus = document.activeElement;
  const controls = [...canvas.querySelectorAll('input, textarea, button, a, summary')];
  for (let repeat = 0; repeat < 3; repeat++) {
    summary!.focus();
    if (document.activeElement !== summary) throw new Error('The guide summary must accept keyboard focus.');
    summary!.click();
    if (!guide.open || guide.querySelectorAll('ol > li').length !== 4)
      throw new Error('The complete four-step handoff must remain reachable.');
    summary!.click();
    const currentControls = [...canvas.querySelectorAll('input, textarea, button, a, summary')];
    if (
      guide.open ||
      controls.length !== currentControls.length ||
      controls.some((control, index) => currentControls[index] !== control)
    )
      throw new Error('Opening the guide must preserve the participant controls.');
  }
  if (priorFocus instanceof HTMLElement && priorFocus !== document.body) priorFocus.focus();
  else summary!.blur();
  window.scrollTo(0, 0);
  for (const file of canvas.querySelectorAll('input[type="file"]')) {
    for (const id of file.getAttribute('aria-describedby')!.split(' ')) {
      const target = canvas.querySelectorAll(`[id="${id}"]`);
      if (target.length !== 1 || target[0]!.closest('details'))
        throw new Error('File guidance and feedback must resolve uniquely outside closed disclosures.');
    }
  }
}
export const IndependentForms = {
  decorators: [appDecorator('/operators/transfer', session.accountId)],
  render: () => page(undefined, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await hierarchy(canvasElement, '#transfer-subject');
    await hierarchy(canvasElement, '#transfer-request-file');
  },
};
export const SourceRequest = {
  render: () => page(source, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => hierarchy(canvasElement, '#transfer-confirm'),
};
export const DestinationReview = {
  render: () => page({ ...source, side: 'destination' }, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => hierarchy(canvasElement, '#transfer-confirm'),
};
async function reviewSaved(canvas: HTMLElement) {
  const review = await waitFor(() => button(canvas, m.auth_transfer_recovery_review()));
  await waitFor(() => !review.disabled);
  review.click();
}
export const UncertainRestore = {
  render: () =>
    page({ ...source, phase: 'execute', acceptance: 'opaque-acceptance', reference: 'original-approval' }, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_source_unknown()));
    if (canvasElement.textContent?.includes(source.request.previous.subjectAccountId))
      throw new Error('A restored operation must stay private until current advice is reviewed.');
    await reviewSaved(canvasElement);
    await hierarchy(canvasElement, '#transfer-confirm');
    if (!canvasElement.textContent?.includes(m.auth_transfer_recovery_source_unknown()))
      throw new Error('Reviewing current state must keep the unknown source outcome visible.');
  },
};
export const AcknowledgedReadbackRecovery = {
  render: () =>
    page(
      { ...source, phase: 'readback', acceptance: 'opaque-acceptance', reference: 'opaque-approval' },
      'unavailable',
    ),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_acknowledged()));
    await reviewSaved(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_unavailable()));
  },
};
export const DestinationAcceptanceRecovery = {
  render: () =>
    page({ ...source, side: 'destination', phase: 'accepted', reference: 'opaque-destination-acceptance' }, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_destination()));
  },
};
export const RetiredAuthority = {
  render: () =>
    page({ ...source, phase: 'execute', acceptance: 'opaque-acceptance', reference: 'opaque-approval' }, 'refused'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_authority()));
    if (canvasElement.textContent?.includes(source.request.previous.subjectAccountId))
      throw new Error('A refused viewer must see no private transfer identity.');
  },
};
export const LongIdentifiers = {
  // Native relation IDs are UUIDs. Only the saved actor can span 128 characters.
  render: () => page({ ...source, accountId: 'actor-' + 'a'.repeat(122) }, 'ready'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => hierarchy(canvasElement, '#transfer-confirm'),
};
export const DestinationAccepted = {
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await reviewSaved(canvasElement);
    await waitFor(() => button(canvasElement, m.auth_transfer_handoff_download_acceptance()));
  },
  render: () =>
    page({ ...source, side: 'destination', phase: 'accepted', reference: 'opaque-destination-acceptance' }, 'ready'),
};
export const SameAccountReconfirmation = {
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => hierarchy(canvasElement, '#transfer-email'),
  render: () => (
    <Fixture attempt={source} mode="proof">
      <OperatorTransferPage initial={{ kind: 'ready', accountId: session.accountId, clientId: 'login', scopes: [] }} />
    </Fixture>
  ),
};
export const DependencyUnavailable = {
  render: () => page({ ...source, acceptance: 'opaque-acceptance' }),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_unavailable()));
  },
};
export const Refused = {
  render: () => page({ ...source, acceptance: 'opaque-acceptance' }, 'denied'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_denied()));
  },
};
export const NativeConflict = {
  render: () => page({ ...source, acceptance: 'opaque-acceptance' }, 'conflict'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_conflict()));
  },
};
export const LostResponse = {
  render: () => page({ ...source, acceptance: 'opaque-acceptance' }, 'uncertain'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_transfer_recovery_source_unknown()));
  },
};
export const SignedOut = {
  render: () => (
    <Fixture mode="signed-out">
      <OperatorTransferPage initial={{ kind: 'signed-out' }} />
    </Fixture>
  ),
};
