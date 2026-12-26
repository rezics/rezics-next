import { appDecorator } from '../connected-applications/app-journey';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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
const observation = new WeakMap<Element, { checks: string[]; writes: number }>();
const attemptKey = 'rezics.operator-transfer.attempt';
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
  const frame = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const calls = { checks: [] as string[], writes: 0 };
    observation.set(frame.current!, calls);
    const release = preparePrivateAuthStoryRequest('/operators/transfer');
    const saved = sessionStorage.getItem(attemptKey);
    const original = globalThis.fetch;
    sessionStorage.removeItem(attemptKey);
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
        calls.checks.push(input.kind);
        if (mode === 'conflict' && calls.checks.length === 1)
          return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'changed' } });
        if (input.kind === 'source') {
          if (mode === 'denied') return Response.json({ viewer: { kind: 'ready' }, review: { kind: 'refused' } });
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
          return Response.json({
            viewer: { kind: 'ready' },
            review: { kind: 'destination', destinationAccountId: input.request.operatorAccountId, action: 'allowed' },
          });
        }
      }
      if (path.startsWith('/account-operations/')) calls.writes++;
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
      if (saved === null) sessionStorage.removeItem(attemptKey);
      else sessionStorage.setItem(attemptKey, saved);
    };
  }, [attempt, mode]);
  return (
    <div ref={frame} data-transfer-fixture>
      {fixtureReady ? <AuthShell>{children}</AuthShell> : null}
    </div>
  );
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
const savedSource = { ...source, acceptance: 'opaque-acceptance' };
const savedDestination: TransferAttempt = { ...source, side: 'destination' };
export const NativeConflict = { render: () => page(savedSource, 'conflict') };
export const DestinationConflict = { render: () => page(savedDestination, 'conflict') };

async function checkConflict(canvas: HTMLElement, saved: TransferAttempt) {
  const fromSource = saved.side === 'source';
  const message = fromSource
    ? m.auth_transfer_recovery_source_conflict()
    : m.auth_transfer_recovery_destination_conflict();
  const status = await waitFor(() =>
    canvas.querySelector<HTMLElement>('section[aria-labelledby="transfer-recovery-heading"]'),
  );
  await waitFor(() => status.textContent?.includes(message));
  const calls = observation.get(canvas.querySelector('[data-transfer-fixture]')!);
  const original = JSON.stringify(saved);
  if (
    !calls ||
    calls.checks.length !== 1 ||
    calls.writes ||
    sessionStorage.getItem(attemptKey) !== original ||
    canvas.textContent?.includes(saved.request.previous.subjectAccountId) ||
    canvas.textContent?.includes(m.auth_transfer_conflict_import()) ||
    canvas.querySelector(
      '#transfer-request, #transfer-acceptance, #transfer-confirm, #transfer-request-file, #transfer-subject',
    )
  )
    throw new Error('A conflict must preserve the private request and offer only a current review or return.');
  await reviewSaved(status);
  const confirm = await waitFor(() => canvas.querySelector<HTMLInputElement>('#transfer-confirm'));
  const submit = button(canvas, fromSource ? m.auth_transfer_submit() : m.auth_transfer_accept());
  if (
    canvas.textContent?.includes(message) ||
    canvas.textContent?.includes(m.auth_transfer_conflict()) ||
    confirm.checked ||
    confirm.disabled ||
    !submit?.disabled ||
    canvas.querySelector<HTMLTextAreaElement>('#transfer-request')?.value !== JSON.stringify(saved.request) ||
    (fromSource &&
      (canvas.querySelector<HTMLTextAreaElement>('#transfer-acceptance')?.value !== saved.acceptance ||
        canvas.textContent?.includes(m.auth_transfer_handoff_send_request()))) ||
    sessionStorage.getItem(attemptKey) !== original ||
    calls.checks.join(',') !== [saved.side, saved.side].join(',') ||
    calls.writes
  )
    throw new Error('Matching advice must replace the conflict and require fresh confirmation of the same request.');
}
export const SourceConflictRecovery = {
  ...NativeConflict,
  tags: ['!dev'],
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => checkConflict(canvasElement, savedSource),
};
export const DestinationConflictRecovery = {
  ...DestinationConflict,
  tags: ['!dev'],
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => checkConflict(canvasElement, savedDestination),
};
export const LostResponse = {
  render: () => page(savedSource, 'uncertain'),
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
