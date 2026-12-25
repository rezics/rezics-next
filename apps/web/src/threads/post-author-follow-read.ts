import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';

/** A public handle lookup supplies only the active account and its own Subject. */
export const readPostAuthorFollowTarget = createServerFn({ method: 'GET' })
  .validator((handle: string) => {
    if (typeof handle !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(handle))
      throw new Error('Invalid author handle');
    return handle;
  })
  .handler(async ({ data: handle }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const { kernelClient } = await import('../kernel/client');
    const { accountFollowTarget } = await import('../library/account-follow-target');
    return accountFollowTarget(kernelClient(), handle, getRequest().signal);
  });
