import { expect, test } from 'bun:test';
import { createEmailChangeBarrierCapabilities as createNativeBarriers } from '../../src/access/email-change-barriers.ts';
import { LifecycleDeniedError } from '../../src/access/contract/errors.ts';
import type { EmailChangeBarrierProof, EmailChangeCompletionProof, EmailChangeProofPort } from '@rezics/auth-contract';
import { newId, partitionOf } from '../../src/route/route.ts';

const createEmailChangeBarrierCapabilities = (config: Omit<Parameters<typeof createNativeBarriers>[0], 'management'>) =>
  createNativeBarriers({ ...config, management: () => ({ prepare: async () => ({}), authorize: async () => {} }) });

type Lifecycle = Parameters<typeof createEmailChangeBarrierCapabilities>[0]['lifecycle'];
function fixture() {
  const accountId = newId(916),
    receiptId = newId(916);
  const input = { accountId, previousEpoch: 1, operationKey: 'operation', proofReference: 'a'.repeat(64) };
  const completion = { ...input, receiptId, minimumAuthnEpoch: 2 };
  let proof: EmailChangeBarrierProof | null = {
    ...input,
    purpose: 'email-change',
    principal: { accountId, clientId: 'security', scopes: ['account:manage'], requestedBy: null, authnEpoch: 1 },
    digest: 'b'.repeat(64),
    expiresAt: '2020-01-01T00:00:00.000Z',
  };
  let applied: EmailChangeCompletionProof | null = {
    ...completion,
    purpose: 'email-change-completion',
    digest: 'c'.repeat(64),
  };
  const calls: string[] = [];
  const receipt = {
    accountId,
    receiptId,
    minimumAuthnEpoch: '2',
    kind: 'fence' as const,
    priorOperatorAccountId: null,
  };
  const lifecycle = {
    async advanceAuthenticationFloor(value, verify) {
      calls.push('advance');
      expect(value).toEqual({
        accountId,
        key: 'operation',
        purpose: 'email-change',
        expectedMinimumAuthnEpoch: 1,
        proofReference: input.proofReference,
        proofDigest: 'b'.repeat(64),
        proofExpiresAt: '2020-01-01T00:00:00.000Z',
      });
      expect(await verify()).toBe(true);
      return {
        value: receipt,
        partition: partitionOf(916),
        epoch: 1,
        position: 1n,
        transactionId: newId(916),
        replayed: false,
      };
    },
    async readFenceReceipt() {
      calls.push('receipt');
      return receipt;
    },
    async readFenceState() {
      calls.push('state');
      return { fenced: true, receiptId, minimumAuthnEpoch: '2' };
    },
    async confirmEmailChangeBarrier(value) {
      calls.push('confirm');
      expect(value).toEqual({
        accountId,
        purpose: 'email-change',
        operationKey: 'operation',
        receiptId,
        minimumAuthnEpoch: 2,
      });
      return true;
    },
    async completeEmailChangeBarrier(value, verify) {
      calls.push('complete');
      expect(value).toEqual({
        accountId,
        purpose: 'email-change',
        operationKey: 'operation',
        receiptId,
        minimumAuthnEpoch: 2,
        proofReference: input.proofReference,
        proofDigest: 'c'.repeat(64),
      });
      expect(await verify()).toBe(true);
      return {
        value: receipt,
        partition: partitionOf(916),
        epoch: 1,
        position: 1n,
        transactionId: newId(916),
        replayed: false,
      };
    },
  } as Lifecycle;
  const proofs: EmailChangeProofPort = {
    async verifyBarrier() {
      calls.push('claim');
      return proof;
    },
    async verifyCompletion() {
      calls.push('applied');
      return applied;
    },
  };
  return {
    accountId,
    receiptId,
    input,
    completion,
    calls,
    lifecycle,
    proofs,
    access: createEmailChangeBarrierCapabilities({ lifecycle, proofs }),
    setProof(value: EmailChangeBarrierProof | null) {
      proof = value;
    },
    proof: () => proof!,
    setApplied(value: EmailChangeCompletionProof | null) {
      applied = value;
    },
    applied: () => applied!,
  };
}

test('dedicated contract passes original expiry to native replay and repeats exact Auth claim before command', async () => {
  const f = fixture();
  expect(await f.access.authorizeEmailChange(f.input)).toEqual({
    accountId: f.accountId,
    receiptId: f.receiptId,
    minimumAuthnEpoch: 2,
  });
  expect(f.calls).toEqual(['claim', 'advance', 'claim', 'receipt', 'state']);
  f.calls.length = 0;
  await f.access.completeEmailChange(f.completion);
  expect(f.calls).toEqual(['applied', 'complete', 'applied']);
  expect(await f.access.confirmEmailChange(f.completion)).toBe(true);
});

test('wrong proof purpose and every mismatched claim binding refuse before native mutation', async () => {
  const f = fixture(),
    original = f.proof();
  for (const change of [
    { accountId: newId(916) },
    { previousEpoch: 2 },
    { operationKey: 'other' },
    { proofReference: 'd'.repeat(64) },
    { digest: 'bad' },
    { expiresAt: 'invalid' },
    { purpose: 'recovery' },
  ]) {
    f.calls.length = 0;
    f.setProof({ ...original, ...change } as EmailChangeBarrierProof);
    await expect(f.access.authorizeEmailChange(f.input)).rejects.toMatchObject({ status: 401 });
    expect(f.calls).toEqual(['claim']);
  }
  f.calls.length = 0;
  f.setProof(null);
  await expect(f.access.authorizeEmailChange(f.input)).rejects.toMatchObject({ status: 401 });
  expect(f.calls).toEqual(['claim']);
});

test('completion cannot substitute barrier proof, receipt, floor or original operation', async () => {
  const f = fixture(),
    original = f.applied();
  for (const change of [
    { accountId: newId(916) },
    { previousEpoch: 2 },
    { operationKey: 'other' },
    { proofReference: 'd'.repeat(64) },
    { receiptId: newId(916) },
    { minimumAuthnEpoch: 3 },
    { digest: 'bad' },
    { purpose: 'email-change' },
  ]) {
    f.calls.length = 0;
    f.setApplied({ ...original, ...change } as EmailChangeCompletionProof);
    await expect(f.access.completeEmailChange(f.completion)).rejects.toMatchObject({ status: 401 });
    expect(f.calls).toEqual(['applied']);
  }
});

test('native refusal is terminally classifiable while unavailable proof storage stays unavailable', async () => {
  const f = fixture();
  const unavailable = new Error('Private Auth reader unavailable');
  const failed = createEmailChangeBarrierCapabilities({
    lifecycle: f.lifecycle,
    proofs: {
      ...f.proofs,
      async verifyBarrier() {
        throw unavailable;
      },
    },
  });
  await expect(failed.authorizeEmailChange(f.input)).rejects.toBe(unavailable);
  const refused = createEmailChangeBarrierCapabilities({
    proofs: f.proofs,
    lifecycle: {
      ...f.lifecycle,
      async advanceAuthenticationFloor() {
        throw new LifecycleDeniedError();
      },
    },
  });
  await expect(refused.authorizeEmailChange(f.input)).rejects.toMatchObject({ status: 401 });
  expect(f.calls).not.toContain('receipt');
});

test('an uncertain committed receipt observation is not a terminal refusal that can release the Auth claim', async () => {
  const f = fixture();
  const uncertain = createEmailChangeBarrierCapabilities({
    proofs: f.proofs,
    lifecycle: {
      ...f.lifecycle,
      async readFenceReceipt() {
        return null;
      },
    },
  });
  let caught: unknown;
  try {
    await uncertain.authorizeEmailChange(f.input);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(Error);
  expect((caught as { status?: number }).status).not.toBe(401);
  expect(f.calls).toContain('advance');
});
