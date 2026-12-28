import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { AccountChoiceLabel, AccountPicker } from '../accounts/account-picker';
import { lookupIdentity } from '../accounts/resource-access/read';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { sameHostedViewer } from '../studio/hosted-contract';
import { manuscriptSessionViewer } from '../studio/manuscript-native';
import {
  assignmentReceipt,
  editReceipt,
  handoffRequest,
  handoffTag,
  orderEditorRead,
  orderRead,
  titleEditorRead,
  titleRead,
  type HandoffReply,
  type HandoffTransport,
} from '../studio/manuscript-handoff-contract';
import { ManuscriptHandoff, type HandoffVisit } from '../studio/manuscript-handoff-view';

function failure(status: number, write = false): HandoffReply {
  if ([401, 403, 404, 410].includes(status)) return { state: 'denied' };
  if (status === 412 || status === 409) return { state: 'stale' };
  return { state: write && ![400, 413, 422].includes(status) ? 'uncertain' : 'unavailable' };
}

const handoffAction = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(handoffRequest, input))
  .handler(async ({ data }): Promise<HandoffReply> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (request.method !== 'POST' || (await prepareSession(request, env as Partial<SessionEnv>)))
      return { state: 'denied' };
    const credential = viewerCredential(request);
    const csrf = requestCsrfToken(request);
    if (!credential || !csrf || csrf !== request.headers.get('x-csrf-token')) return { state: 'denied' };
    const viewer = manuscriptSessionViewer(sessionSubject(request), credential);
    if (
      !viewer ||
      (data.op === 'open' ? viewer.accountId !== data.accountId : !sameHostedViewer(viewer, data.expectedViewer))
    )
      return { state: 'denied' };
    if (request.signal.aborted || !hasKernelOrigin()) return { state: 'unavailable' };

    const client = kernelClient(undefined, credential);
    const catalogueId = data.catalogueId;
    const book = client.manuscripts({ catalogueId });
    const fetch = { signal: request.signal, cache: 'no-store' as const, redirect: 'manual' as const };
    if (data.op === 'rename' || data.op === 'assign' || data.op === 'swap') {
      const options = { fetch, headers: { 'if-match': data.etag, 'idempotency-key': JSON.stringify(data.key) } };
      const result =
        data.op === 'swap'
          ? await book.order.put(
              { firstOccurrenceId: data.firstOccurrenceId, secondOccurrenceId: data.secondOccurrenceId },
              options,
            )
          : data.op === 'rename'
            ? await book.title.put({ title: data.title }, options)
            : data.scope === 'order'
              ? await book['order-editor'].put({ recipient: data.recipient }, options)
              : await book['title-editor'].put({ recipient: data.recipient }, options);
      if (result.status !== 200 || result.error) return failure(result.status, true);
      if (data.op === 'assign') {
        const valid = v.safeParse(assignmentReceipt, result.data);
        return valid.success && valid.output.catalogueId === catalogueId ? { state: 'saved' } : { state: 'uncertain' };
      }
      const valid = v.safeParse(editReceipt, result.data);
      return valid.success && valid.output.catalogueId === catalogueId
        ? { state: 'saved', revisionId: valid.output.revisionId }
        : { state: 'uncertain' };
    }

    const manage = data.op === 'lookup' || data.manage;
    const page = data.op === 'open' ? data.page : undefined;
    const options = { fetch, query: page ?? {} };
    const result =
      data.scope === 'order'
        ? manage
          ? await book['order-editor'].get(options)
          : await book.order.get(options)
        : manage
          ? await book['title-editor'].get({ fetch })
          : await book.title.get({ fetch });
    if (page && result.status === 400) return { state: 'stale' };
    if (result.status !== 200 || result.error) return failure(result.status);
    const valid =
      data.scope === 'order'
        ? manage
          ? v.safeParse(orderEditorRead, result.data)
          : v.safeParse(orderRead, result.data)
        : manage
          ? v.safeParse(titleEditorRead, result.data)
          : v.safeParse(titleRead, result.data);
    const etag = new Headers(result.headers).get('etag');
    if (!v.is(handoffTag, etag) || !valid.success || valid.output.catalogueId !== catalogueId)
      return { state: 'unavailable' };

    if (
      page &&
      'focus' in page &&
      (!('items' in valid.output) ||
        valid.output.items[0]?.occurrenceId !== page.focus ||
        !valid.output.items[0].canSwapNext)
    )
      return { state: 'stale' };

    const identity = async (query: string, signal: AbortSignal) => {
      const account = await lookupIdentity(client, credential, query, signal);
      if (
        account?.state !== 'active' ||
        account.id === viewer.accountId ||
        account.automated !== false ||
        account.operatorId !== null
      )
        return null;
      const { id, kind, displayName, handle } = account;
      return { id, kind, displayName, handle };
    };
    if (data.op === 'lookup') {
      // Resolve an exact public handle or ID only in the author's current management view.
      if (data.etag !== etag || ('title' in valid.output && !valid.output.title)) return { state: 'stale' };
      const candidate = await identity(data.query, request.signal);
      return candidate ? { state: 'found', candidate } : { state: 'missing' };
    }
    const recipient = 'recipient' in valid.output ? valid.output.recipient : null;
    // One public label for the already authorized recipient. Label loss must never prevent removal.
    const holder =
      manage && recipient
        ? await identity(recipient.id, AbortSignal.any([request.signal, AbortSignal.timeout(2000)])).catch(() => null)
        : null;
    return {
      state: 'ready',
      viewer,
      etag,
      ...('title' in valid.output
        ? { scope: 'title' as const, title: valid.output.title }
        : {
            scope: 'order' as const,
            items: valid.output.items,
            revisionId: valid.output.revisionId,
            nextCursor: valid.output.nextCursor,
          }),
      recipient,
      ...(recipient &&
      holder &&
      holder.id === recipient.id &&
      holder.kind === (recipient.kind === 'organization' ? 'organization' : 'actor')
        ? { identity: holder }
        : {}),
    };
  });

export const handoffTransport: HandoffTransport = {
  async send(data, signal, csrfToken) {
    try {
      return await handoffAction({ data, signal, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      return { state: data.op === 'open' || data.op === 'lookup' ? 'unavailable' : 'uncertain' };
    }
  },
};

export default function StudioHandoffVisit(props: HandoffVisit) {
  return (
    <ManuscriptHandoff
      {...props}
      transport={handoffTransport}
      people={{ Picker: AccountPicker, Label: AccountChoiceLabel }}
    />
  );
}
