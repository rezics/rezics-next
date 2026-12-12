import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { requestSavedDiscussions, validateSavedDiscussions } from './saved-discussions-request';

export type { SavedDiscussion } from './saved-discussions-request';

export const readSavedDiscussions = createServerFn({ method: 'POST' })
  .validator(validateSavedDiscussions)
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    return requestSavedDiscussions(data, getRequest(), env, kernelClient());
  });
