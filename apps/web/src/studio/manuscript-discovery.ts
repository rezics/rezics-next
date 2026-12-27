import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { csrfHeaders } from '../session/browser-state';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { hostedId, hostedKey, hostedOwnerViewer, sameHostedViewer } from './hosted-contract';
import { manuscriptInput } from './manuscript-contract';
import { manuscriptSessionViewer } from './manuscript-native';
import { handoffTag } from './manuscript-handoff-contract';

const address = { catalogueId: hostedId, revisionId: hostedId };
const command = v.strictObject({
  expectedViewer: hostedOwnerViewer,
  enabled: v.boolean(),
  key: hostedKey,
  etag: handoffTag,
});
const input = v.strictObject({ ...address, change: v.optional(command) });
const result = v.strictObject({
  ...address,
  enabled: v.boolean(),
  independent: v.boolean(),
  title: v.nullable(manuscriptInput.entries.title),
});
export type DiscoverySetting = v.InferOutput<typeof result> & {
  viewer: v.InferOutput<typeof hostedOwnerViewer>;
  etag: string;
};

const visit = createServerFn({ method: 'POST' })
  .validator((data: unknown) => v.parse(input, data))
  .handler(async ({ data }): Promise<DiscoverySetting | null> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (request.method !== 'POST' || !hasKernelOrigin() || (await prepareSession(request, env as Partial<SessionEnv>)))
      return null;
    const credential = viewerCredential(request);
    const csrf = requestCsrfToken(request);
    if (!credential || !csrf || csrf !== request.headers.get('x-csrf-token')) return null;
    const viewer = manuscriptSessionViewer(sessionSubject(request), credential);
    const { catalogueId, revisionId, change } = data;
    if (!viewer || (change && !sameHostedViewer(viewer, change.expectedViewer))) return null;
    const setting = kernelClient(undefined, credential).manuscripts({ catalogueId }).discovery;
    const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
    if (change) {
      const saved = await setting.put(
        { revisionId, enabled: change.enabled },
        {
          fetch,
          headers: { 'if-match': change.etag, 'idempotency-key': JSON.stringify(change.key) },
        },
      );
      if (saved.status !== 200 || saved.error || saved.data?.catalogueId !== catalogueId) return null;
    }
    // A receipt can describe a decision that has already been superseded.
    const response = await setting.get({ fetch });
    const parsed = v.safeParse(result, response.data);
    const etag = new Headers(response.headers).get('etag');
    if (
      response.status !== 200 ||
      response.error ||
      !parsed.success ||
      !v.is(handoffTag, etag) ||
      parsed.output.catalogueId !== catalogueId ||
      parsed.output.revisionId !== revisionId
    )
      return null;
    return { ...parsed.output, viewer, etag };
  });

export const discoverySettings = {
  send(data: v.InferOutput<typeof input>, signal: AbortSignal) {
    return visit({ data, signal, headers: csrfHeaders() });
  },
};
