import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { lookupAccessIdentity } from '../src/accounts/resource-access/data';
import { snapshot, resourceId } from '../src/stories/account/account-access/fixtures';
const identity = snapshot.identities[1]!;
test.each([
  ['eligible', 200, 200, [identity], identity, '@aki'],
  ['exact ID', 200, 200, [identity], identity, identity.id],
  ['wrong ID', 200, 200, [snapshot.identities[0]!], undefined, identity.id],
  ['wrong handle', 200, 200, [snapshot.identities[0]!], undefined, '@aki'],
  ['former handle', 200, 200, [{ ...identity, movedTo: 'aki' }], identity, '@old_aki'],
  ['no match', 200, 200, [], null, '@aki'],
  ['ineligible', 200, 200, [{ ...identity, state: 'deleted' }], null, '@aki'],
  ['identity unavailable', 200, 503, [], undefined, '@aki'],
  ['read unavailable', 503, 200, [identity], undefined, '@aki'],
  ['read denied', 403, 200, [identity], undefined, '@aki'],
] as const)('recipient lookup: %s', async (_name, read, lookup, accounts, expected, selector) => {
  const calls: URL[] = [];
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input, init) => {
      calls.push(new URL(new Request(input, init).url));
      const status = calls.length === 1 ? read : lookup;
      return Response.json(calls.length === 1 ? snapshot : { accounts, next: null }, { status });
    }) as typeof fetch,
  });
  const result = lookupAccessIdentity(client, 'Bearer manager', resourceId, selector);
  if (expected === undefined) await expect(result).rejects.toThrow();
  else expect(await result).toEqual(expected);
  expect(calls.map((url) => url.pathname)).toEqual(read === 200 ? ['/v1/grants', '/v1/accounts'] : ['/v1/grants']);
  if (read === 200)
    expect(calls[1]!.searchParams.toString()).toBe(
      selector.startsWith('@') ? `handle=${selector.slice(1)}` : `ids=${selector}`,
    );
});
