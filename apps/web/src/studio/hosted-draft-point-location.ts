import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { hostedId, hostedOutlineWindowPage, hostedOwnerViewer } from './hosted-contract';
import { createHostedBookNative } from './hosted-native';

const address = v.strictObject({
  catalogueId: hostedId,
  revisionId: hostedId,
  occurrenceId: hostedId,
  expectedViewer: hostedOwnerViewer,
});

/** Resolve one canonical draft placement through the existing body-free occurrence read. */
export const readDraftPointLocation = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(address, input))
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    await prepareSession(request, env as Partial<SessionEnv>);
    const accountId = sessionSubject(request);
    const credential = viewerCredential(request);
    const { catalogueId, revisionId, occurrenceId, expectedViewer } = data;
    if (!accountId || accountId !== expectedViewer.accountId || !credential || !hasKernelOrigin()) return null;
    const client = kernelClient(undefined, credential);
    const owner = await createHostedBookNative(client).readOwn(accountId, catalogueId, request.signal, expectedViewer);
    if (!owner.ok || owner.value.item.headRevisionId !== revisionId || request.signal.aborted) return null;

    const response = await client.hostedCatalogues({ id: catalogueId }).occurrences({ occurrenceId }).metadata.get({
      query: { kind: 'structure', revisionId },
      fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
    });
    if (response.status !== 200 || response.error || !response.data || request.signal.aborted) return null;
    const value = response.data;
    const page = v.safeParse(hostedOutlineWindowPage, {
      catalogueId: value.catalogueId,
      revisionId: value.revisionId,
      kind: value.kind,
      sourceRevisionId: value.sourceRevisionId,
      items: [value.occurrence],
      nextCursor: null,
    });
    if (
      !page.success ||
      page.output.catalogueId !== catalogueId ||
      page.output.revisionId !== revisionId ||
      page.output.kind !== 'structure' ||
      page.output.sourceRevisionId !== null
    )
      return null;
    const item = page.output.items[0];
    return item?.occurrenceId === occurrenceId && item.kind === 'chapter' && item.availability === 'available'
      ? item
      : null;
  });
