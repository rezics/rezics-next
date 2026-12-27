import { expect, test } from 'bun:test';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { passkeyRequest, registerPasskey, assertPasskey, passkeyHead } from '../src/passkey';
import { summary } from '../src/history';
import { restorable } from '../src/restore';
import type { Entry, View } from '../src/client';

const challenge = 'AQIDBAUGBwgJCgsMDQ4PEA';
const rpId = 'studio.example';
const origin = 'https://accounts.studio.example:8443';
const caller = (origin: string, sameOriginWithAncestors = true) => ({
  remoteDesktopClientOverride: { origin, sameOriginWithAncestors },
});
const bytes = (s: string) => Buffer.from(s, 'base64url');
const digest = (s: Buffer | string) => createHash('sha256').update(s).digest();

test('a registered ES256 credential verifies an assertion after storage and never exposes its private key in history', async () => {
  const request = passkeyRequest('create', {
    rp: { id: rpId },
    challenge,
    user: { name: 'mina', id: 'AQID' },
    pubKeyCredParams: [{ alg: -7, type: 'public-key' }],
    extensions: caller(origin),
  });
  const { key, response } = await registerPasskey(request);
  const auth = bytes(response.response.authenticatorData);
  expect(auth.subarray(0, 32)).toEqual(digest(rpId));
  expect(auth[32]).toBe(0x4d);
  expect(auth.subarray(55, 87)).toEqual(bytes(response.rawId));
  expect(bytes(response.response.attestationObject).subarray(-auth.length)).toEqual(auth);
  const entry: Entry = {
    item: crypto.randomUUID(),
    id: crypto.randomUUID(),
    parents: [],
    deleted: false,
    value: {
      kind: 'passkey',
      title: 'Mail',
      username: 'mina',
      account: crypto.randomUUID(),
      url: origin,
      passkey: key,
    },
  };
  const description = summary(entry);
  expect(description.credential?.credentialId).toBe(response.rawId);
  expect(JSON.stringify([description, response])).not.toContain(key.privateKey);
  expect(restorable({ heads: [description] } as View, 'owner', entry.item, [description], [])).toBe(false);

  // The RP receives ASN.1 DER, while WebCrypto's ECDSA primitive returns fixed-width r||s.
  const get = passkeyRequest('get', {
    rpId,
    challenge,
    extensions: caller(origin),
    allowCredentials: [{ type: 'public-key', id: response.rawId }],
  });
  const saved = JSON.parse(JSON.stringify(entry)).value.passkey;
  const view = { heads: [description], directory: { members: [{ id: 'casey', item: entry.item }] } } as View;
  expect(passkeyHead(view, 'casey', entry.id, get)).toBe(description);
  expect(passkeyHead(view, 'riley', entry.id, get)).toBeUndefined();
  const deleted = { ...description, id: crypto.randomUUID(), deleted: true };
  expect(passkeyHead({ ...view, heads: [description, deleted] }, 'casey', entry.id, get)).toBeUndefined();
  expect(passkeyHead({ ...view, heads: [deleted] }, 'casey', entry.id, get)).toBeUndefined();
  expect(passkeyHead({ ...view, heads: [deleted] }, 'casey', deleted.id, get)).toBeUndefined();
  const result = await assertPasskey(get, saved, true);
  const data = bytes(result.response.clientDataJSON!);
  expect(JSON.parse(data.toString())).toEqual({ type: 'webauthn.get', origin, challenge, crossOrigin: false });
  const assertion = bytes(result.response.authenticatorData);
  expect(assertion[32]).toBe(0x1d);
  const publicKey = createPublicKey({ format: 'der', type: 'spki', key: bytes(response.response.publicKey) });
  expect(verify('sha256', Buffer.concat([assertion, digest(data)]), publicKey, bytes(result.response.signature))).toBe(
    true,
  );

  const hash = digest('platform client data');
  const native = passkeyRequest('get', { rpId }, { origin, hash: hash.toString('base64url') });
  const platform = await assertPasskey(native, saved, true);
  expect(verify('sha256', Buffer.concat([assertion, hash]), publicKey, bytes(platform.response.signature))).toBe(true);
  await expect(assertPasskey({ ...get, ids: ['AQID'] }, saved, true)).rejects.toThrow();
  await expect(assertPasskey({ ...get, rpId: 'accounts.studio.example' }, saved, true)).rejects.toThrow();
});

test('only a verified HTTPS caller can request its own relying party, including private suffix boundaries', () => {
  expect(passkeyRequest('get', { rpId, challenge, extensions: caller(origin) }).origin).toBe(origin);
  for (const extensions of [
    undefined,
    caller(origin, false),
    caller('http://studio.example'),
    caller('https://evilstudio.example'),
  ])
    expect(() => passkeyRequest('get', { rpId, challenge, extensions })).toThrow();
  for (const rpId of ['co.uk', 'github.io', 'kobe.jp'])
    expect(() => passkeyRequest('get', { rpId, challenge, extensions: caller('https://example.' + rpId) })).toThrow();
});
