import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { requestDiscussionPosition, validatePositionRequest } from './thread-reading-position-request';

// One browser-only private call with the ordinary session and CSRF check.
export const accessDiscussionPosition = createServerFn({ method: 'POST' })
  .validator(validatePositionRequest)
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    return requestDiscussionPosition(data, getRequest(), env as Partial<SessionEnv>, kernelClient());
  });
