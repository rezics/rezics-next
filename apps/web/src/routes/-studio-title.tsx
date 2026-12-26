import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { AccountChoiceLabel, AccountPicker } from '../accounts/account-picker';
import { lookupIdentity } from '../accounts/resource-access/data';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import { sameHostedViewer } from '../studio/hosted-contract';
import { manuscriptSessionViewer } from '../studio/manuscript-native';
import {
  titleEditorRead,
  titleEditorReceipt,
  titleRead,
  titleReceipt,
  titleRequest,
  titleTag,
  type TitleReply,
  type TitleTransport,
} from '../studio/manuscript-title-contract';
import { ManuscriptTitle, type TitleVisit } from '../studio/manuscript-title-view';

function failure(status: number, write = false): TitleReply {
  if ([401, 403, 404, 410].includes(status)) return { state: 'denied' };
  if (status === 412 || status === 409) return { state: 'stale' };
  return { state: write && ![400, 413, 422].includes(status) ? 'uncertain' : 'unavailable' };
}

const titleAction = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(titleRequest, input))
  .handler(async ({ data }): Promise<TitleReply> => {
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
    if (data.op === 'rename' || data.op === 'assign') {
      const options = { fetch, headers: { 'if-match': data.etag, 'idempotency-key': JSON.stringify(data.key) } };
      const result =
        data.op === 'rename'
          ? await book.title.put({ title: data.title }, options)
          : await book['title-editor'].put({ recipient: data.recipient }, options);
      if (result.status !== 200 || result.error) return failure(result.status, true);
      const valid =
        data.op === 'rename' ? v.safeParse(titleReceipt, result.data) : v.safeParse(titleEditorReceipt, result.data);
      return valid.success && valid.output.catalogueId === catalogueId ? { state: 'saved' } : { state: 'uncertain' };
    }

    const manage = data.op === 'lookup' || data.manage;
    const result = manage ? await book['title-editor'].get({ fetch }) : await book.title.get({ fetch });
    if (result.status !== 200 || result.error) return failure(result.status);
    const valid = manage ? v.safeParse(titleEditorRead, result.data) : v.safeParse(titleRead, result.data);
    const etag = new Headers(result.headers).get('etag');
    if (!v.is(titleTag, etag) || !valid.success || valid.output.catalogueId !== catalogueId)
      return { state: 'unavailable' };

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
      if (data.etag !== etag || !valid.output.title) return { state: 'stale' };
      const candidate = await identity(data.query, request.signal);
      return candidate ? { state: 'found', candidate } : { state: 'missing' };
    }
    const { title } = valid.output;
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
      title,
      recipient,
      ...(recipient &&
      holder &&
      holder.id === recipient.id &&
      holder.kind === (recipient.kind === 'organization' ? 'organization' : 'actor')
        ? { identity: holder }
        : {}),
    };
  });

export const titleTransport: TitleTransport = {
  async send(data, signal, csrfToken) {
    try {
      return await titleAction({ data, signal, headers: { 'X-CSRF-Token': csrfToken } });
    } catch {
      return { state: data.op === 'rename' || data.op === 'assign' ? 'uncertain' : 'unavailable' };
    }
  },
};

export default function StudioTitleVisit(props: TitleVisit) {
  return (
    <ManuscriptTitle
      {...props}
      transport={titleTransport}
      people={{ Picker: AccountPicker, Label: AccountChoiceLabel }}
    />
  );
}
