import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { requestUnread, validateUnread } from './thread-unread-request';

export const accessThreadUnread = createServerFn({ method: 'POST' })
  .validator(validateUnread)
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    return requestUnread(data, getRequest(), env as Partial<SessionEnv>, kernelClient());
  });
