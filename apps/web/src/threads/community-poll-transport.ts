import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import {
  changeCommunityPollRequest,
  readCommunityPollRequest,
  readExactPollSubject,
  validatePollCommand,
  validatePollReader,
  validatePollSubjectReader,
} from './community-poll-request';

export const readCommunityPoll = createServerFn({ method: 'GET' })
  .validator(validatePollReader)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readCommunityPollRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient());
  });

export const changeCommunityPoll = createServerFn({ method: 'POST' })
  .validator(validatePollCommand)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return changeCommunityPollRequest(data, getRequest(), env as Partial<SessionEnv>, kernelClient());
  });

export const readCommunityPollSubject = createServerFn({ method: 'GET' })
  .validator(validatePollSubjectReader)
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return readExactPollSubject(data, getRequest(), env as Partial<SessionEnv>, kernelClient(data.locale));
  });
