import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { isCanonicalPublicHandle } from '../public-profile/handle';

/** Hover only reads public presentation. Never reuse it as authority to follow an account. */
export const readProfilePreview = createServerFn({ method: 'GET', strict: false })
  .validator((handle: string) => {
    if (!isCanonicalPublicHandle(handle)) throw new Error('Invalid account');
    return handle;
  })
  .handler(async ({ data: handle }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const { kernelClient } = await import('../../kernel/client');
    const { accountOf } = await import('../../features/pages/account-profile-reading');
    const result = await kernelClient().accounts.get({
      query: { handle },
      fetch: { signal: getRequest().signal, cache: 'no-store', redirect: 'manual' },
    });
    if (result.status !== 200 || result.error || result.data?.accounts.length !== 1) return null;
    const profile = accountOf(result.data);
    if (!profile || profile.movedTo !== undefined || profile.handle !== handle) return null;
    return {
      id: profile.id,
      name: profile.displayName,
      bio: profile.bio,
      avatar: profile.avatar,
      organization: profile.kind === 'organization',
      automated: profile.automated,
      subject: profile.subject?.id,
      verifiedAs: profile.verified ? profile.subject?.label : undefined,
    };
  });
