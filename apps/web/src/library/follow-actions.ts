import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { loadCurrentFollowState, loadFollowState, validFollowInput, writeFollowRecord } from './follow-records';

function targetId(input: { targetId: string }): { targetId: string } {
  if (typeof input?.targetId !== 'string' || input.targetId.length === 0 || input.targetId.length > 128)
    throw new Error('Invalid follow target');
  return { targetId: input.targetId };
}

export const readFollowState = createServerFn({ method: 'GET' })
  .validator(targetId)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadFollowState(kernelClient(), getRequest(), env as Partial<SessionEnv>, data.targetId);
  });

export const readCurrentFollowState = createServerFn({ method: 'GET' })
  .validator(targetId)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return loadCurrentFollowState(kernelClient(), getRequest(), env as Partial<SessionEnv>, data.targetId);
  });

export const setFollow = createServerFn({ method: 'POST' })
  .validator(
    (input: {
      targetId: string;
      following: boolean;
      audience?: 'public' | 'private';
      idempotencyKey: string;
      expectedReader?: string;
    }) => {
      targetId(input);
      if (
        typeof input.following !== 'boolean' ||
        typeof input.idempotencyKey !== 'string' ||
        !validFollowInput(input) ||
        (input.expectedReader !== undefined &&
          (typeof input.expectedReader !== 'string' ||
            input.expectedReader.length === 0 ||
            input.expectedReader.length > 128))
      )
        throw new Error('Invalid follow request');
      const { targetId: id, following, idempotencyKey, expectedReader } = input;
      return {
        targetId: id,
        following,
        idempotencyKey,
        expectedReader,
        ...(input.audience ? { audience: input.audience } : {}),
      };
    },
  )
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return writeFollowRecord(kernelClient(), getRequest(), env as Partial<SessionEnv>, data, data.expectedReader);
  });
