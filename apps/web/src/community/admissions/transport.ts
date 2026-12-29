import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareExpectedReader, type ExpectedReader } from '../../session/expected-reader';
import { command, mine, queue, readMine, readQueue, submitAdmission } from './native';

async function credential(input: ExpectedReader) {
  setResponseHeader('Cache-Control', 'private, no-store');
  return prepareExpectedReader(getRequest(), env as Partial<SessionEnv>, input);
}

export const readOwnAdmission = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(mine, input))
  .handler(async ({ data }) => {
    const authorization = await credential(data);
    if (!authorization) return { kind: 'denied' } as const;
    return readMine(kernelClient(), data, authorization);
  });

export const readPendingAdmissions = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(queue, input))
  .handler(async ({ data }) => {
    const authorization = await credential(data);
    if (!authorization) return { kind: 'denied' } as const;
    return readQueue(kernelClient(), data, authorization);
  });

export const decideAdmission = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(command, input))
  .handler(async ({ data }) => {
    const authorization = await credential(data);
    if (!authorization) return { kind: 'denied' } as const;
    return submitAdmission(kernelClient(), data, authorization);
  });
