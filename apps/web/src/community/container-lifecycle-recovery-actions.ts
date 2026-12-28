import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareExpectedReader } from '../session/expected-reader';
import {
  containerLifecycleTargetSchema,
  lifecycleCommandSchema,
  lifecycleRestoredRevisionSchema,
} from './container-lifecycle-input';
import { nativeContainerRecoveryAdapter } from './container-lifecycle-native';

const expectedReader = v.pipe(v.string(), v.minLength(1), v.maxLength(128));
const readInput = v.strictObject({ expectedReader, target: containerLifecycleTargetSchema });
const restoreInput = v.strictObject({ expectedReader, intent: lifecycleCommandSchema });
const destinationInput = v.strictObject({
  expectedReader,
  target: containerLifecycleTargetSchema,
  restored: lifecycleRestoredRevisionSchema,
});
const unavailable = { kind: 'unavailable' } as const;

async function recoveryAdapter(subject: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const expectedCredential = request.headers.get('X-CSRF-Token');
  if (!expectedCredential) return null;
  const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
    expectedReader: subject,
    expectedCredential,
  });
  return authorization ? nativeContainerRecoveryAdapter(kernelClient(), authorization, requestLocale() ?? 'en') : null;
}

export const readContainerRecovery = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof readInput>) => v.parse(readInput, input))
  .handler(async ({ data }) => {
    const adapter = await recoveryAdapter(data.expectedReader);
    return adapter ? adapter.read(data.target) : unavailable;
  });

export const restoreContainerRecovery = createServerFn({ method: 'POST' })
  .validator((input: v.InferInput<typeof restoreInput>) => v.parse(restoreInput, input))
  .handler(async ({ data }) => {
    const adapter = await recoveryAdapter(data.expectedReader);
    return adapter ? adapter.change(data.intent) : unavailable;
  });

export const readContainerRecoveryDestination = createServerFn({ method: 'GET' })
  .validator((input: v.InferInput<typeof destinationInput>) => v.parse(destinationInput, input))
  .handler(async ({ data }) => {
    const adapter = await recoveryAdapter(data.expectedReader);
    return adapter ? adapter.destination(data.target, null, data.restored) : unavailable;
  });
