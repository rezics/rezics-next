import type { EmailChangeAccessPorts, EmailChangeBarrierRequest } from '@rezics/auth-contract';
import type { EmailChangeDelivery, EmailChangeDeliveryMessage } from './email-change-delivery.ts';
import type { createEmailChangeStore } from './email-change.ts';
import { emailChangeProofReference } from './email-change-proof.ts';

type Store = ReturnType<typeof createEmailChangeStore>;
type Attempt = NonNullable<Awaited<ReturnType<Store['read']>>>;
type Challenge = NonNullable<Awaited<ReturnType<Store['start']>>>['challenges'][number];

export function emailChangeReply(attempt: Attempt | null) {
  if (!attempt || attempt.state === 'released') return { kind: 'idle' as const };
  if (attempt.state === 'pending')
    return {
      kind: 'pending' as const,
      operation_id: attempt.operationId,
      current_email: attempt.currentEmail,
      new_email: attempt.newEmail,
      current_confirmed: attempt.currentConfirmed,
      new_confirmed: attempt.newConfirmed,
      expires_at: attempt.expiresAt.toISOString(),
    };
  if (attempt.state === 'applying' || attempt.state === 'applied')
    return { kind: 'applying' as const, operation_id: attempt.operationId };
  return {
    kind: 'applied' as const,
    operation_id: attempt.operationId,
    notification: attempt.noticeStatus === 'delivered' ? 'sent' : 'pending',
  };
}

export function emailChangeCommand(
  store: Store,
  access: EmailChangeAccessPorts,
  delivery: EmailChangeDelivery | undefined,
  issuer: string,
) {
  async function deliver(message: EmailChangeDeliveryMessage): Promise<boolean> {
    if (!delivery) return false;
    const { deliveryId, accountId, kind } = message;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let retired = false;
    try {
      return await Promise.race([
        (async () => {
          const existing = await delivery.lookup({ deliveryId, accountId, kind });
          if (retired) return false;
          const receipt = existing ?? (await delivery.deliver(message));
          return (
            receipt.deliveryId === deliveryId &&
            receipt.accountId === accountId &&
            receipt.kind === kind &&
            receipt.state === 'accepted'
          );
        })(),
        new Promise<boolean>((resolve) => {
          timer = setTimeout(() => resolve(false), 1200);
        }),
      ]);
    } catch {
      return false;
    } finally {
      retired = true;
      if (timer) clearTimeout(timer);
    }
  }

  async function sendChallenges(attempt: Attempt, challenges: Challenge[]): Promise<boolean> {
    const results = await Promise.all(
      challenges.map((challenge) =>
        deliver({
          deliveryId: challenge.deliveryId,
          accountId: attempt.accountId,
          kind: challenge.purpose === 'current' ? 'verify-current' : 'verify-new',
          email: challenge.email,
          token: challenge.token,
          expiresAt: attempt.expiresAt,
          url: new URL('/security', issuer).href,
        }),
      ),
    );
    return results.every(Boolean);
  }

  async function sendNotice(attempt: Attempt): Promise<Attempt> {
    if (
      attempt.state !== 'complete' ||
      attempt.noticeStatus === 'delivered' ||
      !attempt.currentEmail ||
      !attempt.receiptId ||
      attempt.appliedEpoch === null
    )
      return attempt;
    if (
      await deliver({
        kind: 'changed',
        deliveryId: `${attempt.operationId}:changed`,
        accountId: attempt.accountId,
        email: attempt.currentEmail,
      })
    )
      return (
        (await store.markNoticeDelivered({
          accountId: attempt.accountId,
          operationId: attempt.operationId,
          receiptId: attempt.receiptId,
          appliedEpoch: attempt.appliedEpoch,
        })) ?? attempt
      );
    return attempt;
  }

  async function finish(attempt: Attempt): Promise<Attempt | null> {
    const { accountId, operationId, fromEpoch } = attempt;
    if (attempt.state === 'pending' || attempt.state === 'released') return null;
    if (attempt.state === 'complete') return sendNotice(attempt);
    const request: EmailChangeBarrierRequest = {
      accountId,
      previousEpoch: fromEpoch,
      operationKey: operationId,
      proofReference: emailChangeProofReference(accountId, operationId),
    };
    const receipt =
      attempt.state === 'applying'
        ? await access.authorizeEmailChange(request).catch((error: unknown) => {
            // Native 401 is an authoritative refusal. Transport and database
            // failures retain the admitted claim for an exact retry.
            if (error && typeof error === 'object' && 'status' in error && error.status === 401) return null;
            throw error;
          })
        : { accountId, receiptId: attempt.receiptId!, minimumAuthnEpoch: attempt.appliedEpoch! };
    if (!receipt) {
      await store.release({ accountId, operationId, fromEpoch });
      return null;
    }
    const completion = { ...request, ...receipt };
    if (
      receipt.accountId !== accountId ||
      !receipt.receiptId ||
      receipt.minimumAuthnEpoch !== fromEpoch + 1 ||
      (attempt.state === 'applying' && !(await access.confirmEmailChange(completion)))
    )
      throw new Error('Email change receipt unavailable');

    if (attempt.state === 'applying') {
      if (!attempt.sourceSessionId) throw new Error('Email change admission missing');
      const applied = await store.apply({
        accountId,
        operationId,
        fromEpoch,
        sourceSessionId: attempt.sourceSessionId,
        appliedEpoch: receipt.minimumAuthnEpoch,
        receiptId: receipt.receiptId,
      });
      if (!applied) throw new Error('Email change compare-and-set unavailable');
    }
    await access.completeEmailChange(completion);
    const finished = await store.complete({
      accountId,
      operationId,
      appliedEpoch: receipt.minimumAuthnEpoch,
      receiptId: receipt.receiptId,
    });
    if (!finished) throw new Error('Email change completion unavailable');
    return sendNotice(finished);
  }
  return { sendChallenges, finish };
}
