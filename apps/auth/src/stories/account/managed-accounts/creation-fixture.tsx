import { operatorCreationFragment } from '@rezics/auth-contract';
import { openingIdentity } from './opening-fixture';
import { preparePrivateAuthStoryRequest } from '../../support/private-auth-request';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { AutomatedAccountCreatePage } from '../../../routes/automated.new';
import { AuthShell } from '../../../frame';
import { AUTOMATED_PROFILE, createAutomatedAttempt, saveAutomatedAttempt } from '../../../automated-account-create';
import { button, waitFor } from '../../support/auth-story';
import { m } from '../../../paraglide/messages.js';

const human = openingIdentity.human;
export const operator = {
  id: openingIdentity.operator,
  kind: 'organization' as const,
  handle: null,
  displayName: 'North Atlantic Community Archive and Open Collections Working Group',
};
export const atlas = {
  id: '01a1a000-0000-7000-8000-000000000102',
  kind: 'organization' as const,
  displayName: 'Atlas Editors',
  handle: 'atlas-editors',
};
export const operatorLink = '/automated/new' + operatorCreationFragment(atlas.id);
const profile = {
  account_id: human,
  client_id: AUTOMATED_PROFILE.client_id,
  scope: AUTOMATED_PROFILE.scope,
  authn_epoch: 1,
  amr: ['pwd'],
};
type Mode =
  | 'review'
  | 'authentication-needed'
  | 'refused'
  | 'result'
  | 'lost'
  | 'offline'
  | 'entry'
  | 'interrupted'
  | 'unknown'
  | 'acknowledged'
  | 'unknown-acknowledged'
  | 'unavailable';

export function CreationFixture({ mode, children }: { mode: Mode; children?: ReactNode }) {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const key = 'rezics.automated-create.attempt';
    const previous = window.sessionStorage.getItem(key);
    const original = globalThis.fetch;
    const release = preparePrivateAuthStoryRequest('/automated/new');
    let pageReads = 0;
    window.sessionStorage.removeItem(key);
    if (mode === 'unknown' || mode === 'unknown-acknowledged' || mode === 'unavailable') {
      const attempt = createAutomatedAttempt(human, operator, 'story-handle')!;
      saveAutomatedAttempt({ ...attempt, reference: 'story-reference', submitted: true });
    }
    const unnamed = ['review', 'refused', 'result', 'lost', 'offline'].includes(mode);
    if (unnamed)
      saveAutomatedAttempt(createAutomatedAttempt(human, { ...operator, displayName: null }, 'operated_actor')!);
    const session = {
      ...profile,
      auth_time: Math.floor(Date.now() / 1000),
      ...(mode === 'authentication-needed' ? { client_id: 'login', scope: [] } : {}),
    };
    globalThis.fetch = (async (input, init) => {
      const path = new URL(input instanceof Request ? input.url : String(input), location.href).pathname;
      if (path === '/session') return Response.json(session);
      if (path === '/account-management/automated/operator') {
        pageReads++;
        if (mode === 'offline' || (mode === 'unavailable' && pageReads > 1)) return new Response(null, { status: 503 });
        const body = JSON.parse(String(init?.body));
        const selected = body.operatorAccountId !== null;
        const identity =
          body.operatorAccountId === human
            ? { id: human, kind: 'actor', displayName: 'Avery Reader', handle: 'avery' }
            : body.operatorAccountId === atlas.id
              ? atlas
              : operator;
        const page = {
          viewer: { accountId: human },
          operator: null,
          handleRules: {
            minLength: 3,
            maxLength: 64,
            normalization: 'lowercase',
            pattern: '[a-z0-9][a-z0-9_-]{1,62}[a-z0-9]',
          },
        };
        if (mode === 'refused' || (selected && body.operatorAccountId !== identity.id))
          return Response.json({ ...page, readiness: 'refused', action: 'none' });
        if (mode === 'authentication-needed')
          return Response.json({ ...page, readiness: mode, action: 'authenticate' });
        if (!selected) return Response.json({ ...page, readiness: 'select-operator', action: 'select-operator' });
        return Response.json({
          ...page,
          readiness: 'review',
          action: 'confirm',
          operator: { ...identity, displayName: unnamed ? null : identity.displayName },
        });
      }
      if (path === '/account-management/operators/opening-page')
        return Response.json({
          stage: 'current',
          viewer: { accountId: human },
          subject: { id: openingIdentity.subject, kind: 'actor' },
          operator: { id: operator.id, kind: 'organization' },
          relation: { reservationId: openingIdentity.reservation, version: '7' },
          disclosure: 'unavailable',
          allowedActions: ['opening'],
        });
      if (path === '/credential-effects/stage') {
        const { key, subjectId, credential } = JSON.parse(String(init?.body));
        if (subjectId !== openingIdentity.subject || credential.kind !== 'key' || credential.publicJwk?.d)
          return new Response(null, { status: 403 });
        return Response.json({
          effectRef: crypto.randomUUID(),
          key,
          subjectId,
          purpose: credential.remove ? 'remove-key' : 'add-key',
          digest: 'a'.repeat(64),
        });
      }
      if (path === '/credential-effects/approve')
        return Response.json({
          reference: 'AAAA.' + 'A'.repeat(43),
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
        });
      if (path === '/credential-effects/apply')
        return Response.json({ receiptId: crypto.randomUUID(), replayed: false });
      if (path === '/account-operations/approve')
        return Response.json({ reference: 'story-reference', expiresAt: new Date(Date.now() + 60_000).toISOString() });
      if (path === '/account-operations/execute' && mode === 'lost') throw new TypeError('Lost creation response');
      if (path === '/account-operations/execute') return Response.json({ accountId: openingIdentity.subject });
      throw new Error(`Unexpected story request: ${path}`);
    }) as typeof fetch;
    setReady(true);
    return () => {
      globalThis.fetch = original;
      release();
      if (previous === null) window.sessionStorage.removeItem(key);
      else window.sessionStorage.setItem(key, previous);
    };
  }, [mode]);
  return (
    <div className={'min-h-screen bg-background text-foreground'}>
      <AuthShell>{ready ? (children ?? <AutomatedAccountCreatePage />) : null}</AuthShell>
    </div>
  );
}

export async function confirm(canvas: HTMLElement) {
  const checkbox = await waitFor(() => canvas.querySelector<HTMLInputElement>('#automated-confirm'));
  checkbox.click();
  await waitFor(() => !button(canvas, m.auth_automated_submit())?.disabled);
  button(canvas, m.auth_automated_submit())!.click();
}
