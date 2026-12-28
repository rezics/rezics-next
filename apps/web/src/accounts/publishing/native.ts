import type { KernelClient, PublishingGrant, PublishingGrantInput } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isRecord } from '../../features/pages/shared';
import { readPageAuthors } from '../../identity/read';
import { accountSelector, resolveAccount } from '../identity-lookup';
import { routedId } from '../reference';
import {
  destinationForGrant,
  type Destination,
  type Place,
  type Publisher,
  type Request,
  type Response,
} from './contract';

function publisher(value: Awaited<ReturnType<typeof resolveAccount>>): Publisher | null {
  if (value?.state !== 'active') return null;
  const { id, kind, handle, displayName, automated, operatorId } = value;
  const identity = { id, kind, handle, displayName, automated, operatorId };
  const subject = 'subject' in value ? value.subject : null;
  if (!isRecord(subject) || !routedId(subject.id) || typeof subject.label !== 'string') return identity;
  const verified = 'verified' in value && value.verified === true;
  if (automated && subject.type === 'schema:SoftwareApplication') {
    // A native software entry remains addressable even if the account has no display label.
    return { ...identity, software: { id: subject.id, label: subject.label, verified } };
  }
  return verified && subject.label ? { ...identity, verifiedAs: subject.label } : identity;
}

async function place(client: KernelClient, destination: Destination, signal: AbortSignal): Promise<Place | null> {
  const options = { fetch: { signal, cache: 'no-store' as const } };
  let result: Place;
  if (destination.kind === 'global') return { placeId: PAGE_GLOBAL_CONTEXT };
  if (destination.kind === 'thread') {
    // Only a publicly readable, ordinary discussion is an eligible target.
    const response = await client.threads({ id: destination.id })['reading-page'].get(options);
    const thread = response.data?.thread;
    if (
      !thread ||
      response.data?.hasPoll ||
      thread.firstPost.availability !== 'available' ||
      thread.id !== destination.id ||
      thread.kind !== 'discussion' ||
      thread.question ||
      thread.visibility !== 'published' ||
      thread.availability !== 'available' ||
      !thread.title
    )
      return null;
    result = { placeId: thread.placeId, threadId: thread.id, title: thread.title };
    if (result.placeId === PAGE_GLOBAL_CONTEXT) return result;
  } else {
    if (destination.id === PAGE_GLOBAL_CONTEXT) return null;
    result = { placeId: destination.id };
  }
  const response = await client.realms({ realmId: result.placeId }).get(options);
  const realm = response.data?.realm;
  if (realm?.realmId !== result.placeId || realm.state !== 'active' || realm.visibility !== 'public') return null;
  return { ...result, realm: realm.title };
}

function matches(grant: PublishingGrant, accountId: string, input: PublishingGrantInput) {
  const recipient = grant.recipient;
  return (
    grant.accountId === accountId &&
    routedId(grant.grantId) &&
    recipient.id === input.recipient.id &&
    recipient.kind === input.recipient.kind &&
    (recipient.kind !== 'organization' ||
      (input.recipient.kind === 'organization' && recipient.role === input.recipient.role)) &&
    grant.placeId === input.placeId &&
    grant.threadId === input.threadId &&
    grant.actions.length === input.actions.length &&
    input.actions.every((action) => grant.actions.includes(action)) &&
    Date.parse(grant.expiresAt) === Date.parse(input.expiresAt)
  );
}

/** Native management always targets the current viewer. Only an exact invitation may address another account. */
export async function publishingRequest(
  client: KernelClient,
  authorization: string,
  viewer: string,
  request: Request,
  signal: AbortSignal,
): Promise<Response> {
  const options = { headers: { authorization }, fetch: { cache: 'no-store' as const, signal } };
  const grants = client.accounts({ accountId: viewer })['publishing-grants'];
  switch (request.op) {
    case 'list': {
      const result = await grants.get({
        ...options,
        query: { limit: '20', ...(request.after ? { after: request.after } : {}) },
      });
      if (result.error || !result.data || result.data.grants.some((grant) => grant.accountId !== viewer))
        return { state: 'unavailable' };
      const recipients = result.data.grants.map((grant) => grant.recipient.id);
      const accounts = await readPageAuthors(client, recipients, signal);
      const identities = Object.values(accounts ?? {}).flatMap((row) => {
        if (row.state !== 'active') return [];
        const value = publisher(row);
        return value ? [value] : [];
      });
      return { state: 'page', page: { ...result.data, identities } };
    }
    case 'review': {
      const query = accountSelector(request.target);
      if (!query) return { state: 'missing' };
      let account = publisher(await resolveAccount(client, authorization, query, signal));
      if (!account || account.id === viewer) return { state: 'missing' };
      // The ID projection names the operator. A handle may also carry a verified public identity.
      if (account.automated && account.handle && 'ids' in query) {
        const profile = await resolveAccount(client, authorization, { handle: account.handle }, signal)
          .then(publisher)
          .catch(() => {
            signal.throwIfAborted();
            return null;
          });
        if (profile) {
          if (profile.id !== account.id || !profile.automated || profile.operatorId !== account.operatorId)
            return { state: 'missing' };
          account = profile;
        }
      }
      const [scope, operator] = await Promise.all([
        place(client, request.destination, signal),
        account.automated && account.operatorId
          ? resolveAccount(client, authorization, { ids: account.operatorId }, signal).then(publisher)
          : null,
      ]);
      if (!scope) return { state: 'destination' };
      if (account.automated && !operator) return { state: 'missing' };
      return { state: 'review', review: { account, place: scope, ...(operator ? { operator } : {}) } };
    }
    case 'open': {
      const { accountId, grantId } = request.reference;
      if (accountId === viewer) return { state: 'refused' };
      const result = await client.accounts({ accountId })['publishing-grants']({ grantId }).get(options);
      const grant = result.data?.grant;
      if (
        !grant ||
        grant.accountId !== accountId ||
        grant.grantId !== grantId ||
        grant.status !== 'active' ||
        (grant.recipient.kind === 'account' && grant.recipient.id !== viewer)
      )
        return { state: 'refused' };
      const [author, scope] = await Promise.all([
        resolveAccount(client, authorization, { ids: accountId }, signal).then(publisher),
        place(client, destinationForGrant(grant), signal),
      ]);
      if (!author || !scope || scope.placeId !== grant.placeId) return { state: 'refused' };
      return { state: 'invitation', invitation: { grant, author, place: scope } };
    }
    case 'grant':
    case 'revoke': {
      const write = { ...options, headers: { authorization, 'idempotency-key': JSON.stringify(request.key) } };
      if (request.op === 'grant') {
        const result = await grants.post(request.input, write);
        if (!result.error && result.data && matches(result.data.grant, viewer, request.input))
          return { state: 'created', grant: result.data.grant };
        return { state: result.status >= 400 && result.status < 500 ? 'refused' : 'uncertain' };
      }
      const result = await grants({ grantId: request.grantId }).delete(undefined, write);
      if (!result.error && result.data?.revoked === true) return { state: 'revoked' };
      return { state: result.status >= 400 && result.status < 500 ? 'refused' : 'uncertain' };
    }
  }
}
