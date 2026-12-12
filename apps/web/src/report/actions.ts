import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { carriesSession } from '../session/csrf';
import { validateReport } from './draft';
import { submitReport } from './submit.server';

export const sendReport = createServerFn({ method: 'POST' })
  .validator(validateReport)
  .handler(({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    // The dialog captures a nonempty CSRF token only for a signed-in visit. A cookie
    // change in another tab must not switch the reporter on submission or retry.
    if (request.headers.has('authorization') || Boolean(request.headers.get('x-csrf-token')) !== carriesSession(request))
      throw new Error('Report session changed');
    return submitReport(request, env as Partial<SessionEnv>, data, kernelClient());
  });
