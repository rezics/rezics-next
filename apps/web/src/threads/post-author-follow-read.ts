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
    const { accountOf } = await import('../features/pages/account-profile-reading');
    const result = await kernelClient().accounts.get({
      query: { handle },
      fetch: { cache: 'no-store', redirect: 'manual', signal: getRequest().signal },
    });
    if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
    const current = accountOf(result.data);
    if (!current || current.handle !== handle || current.movedTo !== undefined || !current.subject) return null;
    return { authorId: current.id, handle: current.handle, targetId: current.subject.id };
  });
