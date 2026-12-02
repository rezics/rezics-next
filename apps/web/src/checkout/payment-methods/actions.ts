import type { BuyerPaymentMethodList, BuyerPaymentMethodRemoval, BuyerPaymentMethodSetup } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../../kernel/client';
import { isPlatformClosedError } from '../../kernel/platform-closed';
import type { SessionEnv } from '../../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../../session/request';
import { UUID } from '../price';

export type PaymentMethodCommand =
  | { kind: 'start'; key: string; onSessionReuse: true }
  | { kind: 'resume' | 'confirm' | 'remove'; id: string };
type CommandRequest = PaymentMethodCommand & { subject: string };

export type PaymentMethodsResult<T> =
  | { kind: 'ready'; subject: string; value: T }
  | { kind: 'denied' | 'unavailable' | 'conflict' };

function validateCommand(input: unknown): CommandRequest {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid payment method request');
  const { kind, subject, key, id, onSessionReuse } = input as Record<string, unknown>;
  if (typeof subject !== 'string' || !UUID.test(subject)) throw new Error('Invalid payment method viewer');
  if (kind === 'start' && onSessionReuse === true && typeof key === 'string' && UUID.test(key))
    return { kind, subject, key, onSessionReuse };
  if ((kind === 'resume' || kind === 'confirm' || kind === 'remove') && typeof id === 'string' && UUID.test(id))
    return { kind, subject, id };
  throw new Error('Invalid payment method request');
}

async function currentBuyer(expectedSubject?: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = new Request(getRequest());
  // Only the browser's prepared website session can authorize this private settings page.
  if (request.headers.has('authorization') || (await prepareSession(request, env as Partial<SessionEnv>))) return;
  const authorization = viewerCredential(request);
  const subject = sessionSubject(request);
  if (authorization && subject && (!expectedSubject || subject === expectedSubject)) return { subject, authorization };
}

function deniedStatus(status: number) {
  return status === 401 || status === 403 || status === 404;
}

function readNativeResult<T>(
  subject: string,
  result: { data: T | null; error: unknown; status: number },
): PaymentMethodsResult<NonNullable<T>> {
  if (!result.error && result.data) return { kind: 'ready', subject, value: result.data };
  if (deniedStatus(result.status)) return { kind: 'denied' };
  if (result.status === 409 || result.status === 422) return { kind: 'conflict' };
  return { kind: 'unavailable' };
}

function dependencyFailure<T>(error: unknown): PaymentMethodsResult<T> {
  return { kind: isPlatformClosedError(error) ? 'denied' : 'unavailable' };
}

export const readPaymentMethods = createServerFn({ method: 'GET' }).handler(
  async (): Promise<PaymentMethodsResult<BuyerPaymentMethodList>> => {
    const buyer = await currentBuyer();
    if (!buyer) return { kind: 'denied' };
    try {
      return readNativeResult(
        buyer.subject,
        await kernelClient().paymentMethods.get({
          headers: { authorization: buyer.authorization },
          fetch: { cache: 'no-store', redirect: 'manual' },
        }),
      );
    } catch (error) {
      return dependencyFailure(error);
    }
  },
);

export const changePaymentMethods = createServerFn({ method: 'POST' })
  .validator(validateCommand)
  .handler(async ({ data }): Promise<PaymentMethodsResult<BuyerPaymentMethodSetup | BuyerPaymentMethodRemoval>> => {
    const buyer = await currentBuyer(data.subject);
    if (!buyer) return { kind: 'denied' };
    const methods = kernelClient().paymentMethods;
    const options = {
      headers: { authorization: buyer.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' } satisfies RequestInit,
    };
    try {
      if (data.kind === 'start') {
        const headers = { ...options.headers, 'idempotency-key': JSON.stringify(data.key) };
        return readNativeResult(
          buyer.subject,
          await methods.setups.post({ onSessionReuse: data.onSessionReuse }, { ...options, headers }),
        );
      }
      if (data.kind === 'remove')
        return readNativeResult(buyer.subject, await methods({ id: data.id }).delete(undefined, options));
      const setup = methods.setups({ id: data.id });
      return readNativeResult(buyer.subject, await setup[data.kind].post({}, options));
    } catch (error) {
      return dependencyFailure(error);
    }
  });
