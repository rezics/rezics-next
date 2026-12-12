import { expect } from 'bun:test';
import {
  removed,
  retained,
  type ConsentIssuanceDriver,
  type Evidence,
  type PendingAttempt,
} from './consent-issuance-outcomes-driver.ts';

type Scenario = {
  name: string;
  connections?: number;
  fault: 'stale' | 'deny-all' | 'bad-order';
  reason: string;
  run(driver: ConsentIssuanceDriver): Promise<void>;
};

const scopeError = 'removed scope remained usable after completed consent reduction';
const progressError = 'unaffected sign-in did not progress';
const orderError = 'the committed Auth proof must come first';
const poolError = 'retained scope sign-in failed after the barrier';

function gapEvidence(gap: Evidence) {
  expect(gap.proof.reference).toMatch(/^[a-f0-9]{64}$/);
  expect(gap.proof.operationKey).toMatch(/^[a-f0-9]{64}$/);
  expect(gap.proof.digest).toMatch(/^[a-f0-9]{64}$/);
  expect(gap.proof.applied).toBe(false);
  expect(gap.receipt.receiptId.length).toBeGreaterThan(0);
  expect(gap.receipt.accountId).toBe(gap.account.accountId);
  expect(gap.receipt.minimumAuthnEpoch).toBe(String(gap.proof.previousEpoch + 1));
  expect(gap.account).toMatchObject({
    minimumAuthnEpoch: gap.receipt.minimumAuthnEpoch,
    receiptId: gap.receipt.receiptId,
    fenced: true,
  });
  expect(gap.applied).toBeNull();
  expect(gap.consent.scopes).toEqual([retained, removed]);
  expect(gap.events).toEqual(['committed-auth-proof', 'committed-access-receipt', 'paused-before-consent-cas']);
}

// The reducing account is fenced exactly as it is in a recovery gap: sign-in is refused with no token.
async function refused(attempt: PendingAttempt) {
  const result = await attempt.result;
  expect(result.signin.status).toBe(401);
  expect(await result.signin.clone().json()).toEqual({ error: 'authentication_denied' });
  expect(result.token).toBeNull();
  expect(result.jwt).toBeNull();
}

function completedEvidence(gap: Evidence, end: Evidence, mode: 'resume' | 'restart') {
  expect(end.proof).toEqual({ ...gap.proof, applied: true });
  expect(end.receipt).toEqual(gap.receipt);
  // Auth completed the barrier with its receipt: the fence is clear, the receipt and floor stay.
  expect(end.account).toEqual({ ...gap.account, fenced: false });
  expect(end.applied).toEqual({
    receiptId: gap.receipt.receiptId,
    purpose: 'consent-reduction',
    minimumAuthnEpoch: Number(gap.receipt.minimumAuthnEpoch),
  });
  expect(end.consent).toEqual({ revision: String(BigInt(gap.consent.revision) + 1n), scopes: [retained] });
  expect(end.events).not.toContain('auth-proof-not-visible');
  expect(end.events).not.toContain('access-receipt-not-durable');
  const first = (event: string) => end.events.indexOf(event);
  if (first('committed-auth-proof') !== 0) throw new Error(orderError);
  expect(first('committed-access-receipt')).toBeGreaterThan(first('committed-auth-proof'));
  expect(first('paused-before-consent-cas')).toBeGreaterThan(first('committed-access-receipt'));
  expect(first('signin-http-start')).toBeGreaterThan(first('paused-before-consent-cas'));
  expect(first('signin-http-complete')).toBeGreaterThan(first('signin-http-start'));
  expect(first('token-http-complete')).toBeGreaterThan(first('signin-http-complete'));
  expect(first('consent-http-complete')).toBeGreaterThan(first('token-http-complete'));
  expect(end.events.indexOf('consent-http-complete')).toBe(end.events.length - 1);
  if (mode === 'restart') {
    expect(first('acknowledgement-lost')).toBeGreaterThan(first('paused-before-consent-cas'));
    expect(first('auth-instance-restarted')).toBeGreaterThan(first('acknowledgement-lost'));
    // The restarted instance re-presents the same committed proof and Access replays its receipt.
    expect(end.events.lastIndexOf('committed-auth-proof')).toBeGreaterThan(first('auth-instance-restarted'));
    expect(end.events.lastIndexOf('committed-access-receipt')).toBeGreaterThan(
      end.events.lastIndexOf('committed-auth-proof'),
    );
  } else {
    expect(end.events).not.toContain('acknowledgement-lost');
    expect(end.events).not.toContain('auth-instance-restarted');
  }
}

export const consentScenarios: Scenario[] = [];

for (const mode of ['resume', 'restart'] as const) {
  consentScenarios.push({
    name: `removed scope is never usable after reduction when establishment races (${mode})`,
    fault: 'stale',
    reason: scopeError,
    async run(d) {
      const gap = await d.startReduction();
      gapEvidence(gap);
      const pending = d.beginAttempt('target', [retained, removed]);
      expect(await d.atGap(pending)).toBe('completed');
      await refused(pending);
      expect((await d.finish(mode)).status).toBe(200);
      const end = await d.inspect();
      expect(end.consent.scopes).toEqual([retained]);
      expect(end.account.minimumAuthnEpoch).toBe(gap.receipt.minimumAuthnEpoch);
      expect(end.account.fenced).toBe(false);
      const fresh = await d.beginAttempt('target', [retained]).result;
      expect(fresh.signin.status).toBe(200);
      expect(fresh.jwt).not.toBeNull();
      expect((await d.use(fresh.jwt!, retained)).allowed).toBe(true);
      const forbidden = await d.beginAttempt('target', [removed]).result;
      if (forbidden.jwt && (await d.use(forbidden.jwt, removed)).allowed !== false) throw new Error(scopeError);
    },
  });
}

for (const identity of ['other-account', 'other-client'] as const) {
  consentScenarios.push({
    name: `unaffected ${identity} makes progress around the exact consent gap`,
    fault: 'deny-all',
    reason: progressError,
    async run(d) {
      const gap = await d.startReduction();
      gapEvidence(gap);
      const pending = d.beginAttempt(identity, [retained, removed]);
      expect(await d.atGap(pending), 'unaffected identity was serialized behind personal consent').toBe('completed');
      // The reducing account is fenced for every client. The other account can sign in during the gap.
      if (identity === 'other-client') {
        await refused(pending);
        expect((await d.finish('resume')).status).toBe(200);
      }
      const issued = await (identity === 'other-account' ? pending : d.beginAttempt(identity, [retained, removed]))
        .result;
      if (issued.signin.status !== 200) throw new Error(progressError);
      expect(issued.token?.status).toBe(200);
      expect(issued.jwt).not.toBeNull();
      if (identity === 'other-account') {
        expect((await d.use(issued.jwt!, removed)).allowed).toBe(true);
        expect((await d.finish('resume')).status).toBe(200);
        completedEvidence(gap, await d.inspect(), 'resume');
      }
      expect((await d.use(issued.jwt!, removed)).allowed, 'unaffected identity lost an unreduced scope').toBe(true);
    },
  });
}

consentScenarios.push({
  name: 'HTTP and durable evidence order matches the exact native receipt',
  fault: 'bad-order',
  reason: orderError,
  async run(d) {
    const gap = await d.startReduction();
    gapEvidence(gap);
    const pending = d.beginAttempt('other-account', [retained, removed]);
    expect(await d.atGap(pending)).toBe('completed');
    const issued = await pending.result;
    expect(issued.signin.status).toBe(200);
    expect(issued.token?.status).toBe(200);
    expect(issued.jwt).not.toBeNull();
    expect((await d.finish('restart')).status).toBe(200);
    completedEvidence(gap, await d.inspect(), 'restart');
  },
});

consentScenarios.push({
  name: 'native max=1 Auth pool progresses through held-connection proxy',
  connections: 1,
  fault: 'deny-all',
  reason: poolError,
  async run(d) {
    // Access and the nested /consent call share this single Auth connection.
    gapEvidence(await d.startReduction());
    expect((await d.finish('resume')).status).toBe(200);
    const issued = await d.beginAttempt('target', [retained]).result;
    if (issued.signin.status !== 200) throw new Error(poolError);
    expect(issued.token?.status).toBe(200);
    expect(issued.jwt).not.toBeNull();
    expect((await d.use(issued.jwt!, retained)).allowed).toBe(true);
  },
});
