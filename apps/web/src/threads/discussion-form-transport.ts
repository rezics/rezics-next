import type { DiscussionClassificationsPage as Page } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isPublicationScopeId } from './publication-scope';

type Input = { realmId: string; accountId: string; locale: string };
export type FormResult =
  | { kind: 'ready'; page: Page; typeLabels: Record<string, string> }
  | { kind: 'protected' | 'unavailable' };

export const readDiscussionForm = createServerFn({ method: 'GET' })
  .validator((input: Input) => {
    if (
      !isPublicationScopeId(input?.realmId) ||
      input.realmId === PAGE_GLOBAL_CONTEXT ||
      !input.accountId ||
      typeof input.accountId !== 'string' ||
      input.accountId.length > 256 ||
      typeof input.locale !== 'string' ||
      input.locale.length > 64
    )
      throw new Error('Invalid discussion form');
    return input;
  })
  .handler(async ({ data }): Promise<FormResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { realmId, accountId, locale } = data;
    try {
      return await readWithin(
        async (signal): Promise<FormResult> => {
          if (await prepareSession(request, env as Partial<SessionEnv>)) return { kind: 'unavailable' };
          const credential = viewerCredential(request);
          if (!credential || sessionSubject(request) !== accountId) return { kind: 'unavailable' };
          signal.throwIfAborted();
          const realm = kernelClient(locale, credential).realms({ realmId });
          const options = { fetch: { cache: 'no-store', redirect: 'manual', signal } } as const;
          const result = await realm.discussionForm.get(options);
          // A draft's board and a Subject-scoped destination do not carry Realm visibility.
          // A concealed or failed form alone cannot authorize skipping a public Realm's requirements.
          if (result.status === 404) {
            const home = await realm.get(options);
            if (
              home.status === 200 &&
              !home.error &&
              home.data?.realm?.realmId === realmId &&
              home.data.realm.state === 'active' &&
              home.data.realm.visibility === 'protected'
            )
              return { kind: 'protected' };
          }
          if (result.status !== 200 || result.error) return { kind: 'unavailable' };
          const page = result.data;
          if (
            page?.realmId !== realmId ||
            page.coverage !== 'current' ||
            page.thread !== null ||
            page.nextCursor !== null ||
            page.discussions.length ||
            !Array.isArray(page.fields) ||
            page.fields.length > 8 ||
            !Array.isArray(page.subjects) ||
            page.subjects.length > 64 ||
            typeof page.canManage !== 'boolean' ||
            !Number.isInteger(page.policyRevision) ||
            page.policyRevision < 0 ||
            page.policyRevision > 2147483647 ||
            page.fields.reduce((count, field) => count + field.options.length, 0) > 64
          )
            return { kind: 'unavailable' };
          const types = page.subjects.map(({ type }) => type);
          // A slow display read must not hide a usable posting form.
          const typeLabels = types.length
            ? await readWithin(
                async () => {
                  const { typeNames } = await import('../subject/definitions');
                  return Object.fromEntries(await typeNames(types, locale));
                },
                signal,
                750,
              ).catch(() => ({}))
            : {};
          signal.throwIfAborted();
          return { kind: 'ready', page, typeLabels };
        },
        request.signal,
        3_000,
      );
    } catch {
      return { kind: 'unavailable' };
    }
  });
