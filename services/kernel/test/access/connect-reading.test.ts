import { expect, test } from 'bun:test';
import { AUTH_READING_PREVIEW_CLIENT_ID, AUTH_READING_PREVIEW_SCOPES } from '@rezics/auth-contract';
import { connectReadingPreview, remoteConnectLibrary } from '../../src/access/connect-reading.ts';

test('only the exact first-party preview can project an admitted Library entry for the requested book', async () => {
  const subjectId = Bun.randomUUIDv7();
  const human = {
    account_id: Bun.randomUUIDv7(),
    client_id: AUTH_READING_PREVIEW_CLIENT_ID,
    scope: [...AUTH_READING_PREVIEW_SCOPES],
    amr: ['pwd'],
    auth_time: 1,
    authn_epoch: 1,
  };
  const input = { human, subjectId, deadline: Date.now() + 3000 };
  let reads = 0;
  const entry = {
    subjectId,
    state: 'finished',
    revision: 3,
    subject: { id: subjectId, type: 'bf:Instance', label: { value: 'My edition', language: 'en' } },
  };
  let visible = true;
  const preview = connectReadingPreview(
    {
      handle(request) {
        reads++;
        expect(request.method).toBe('GET');
        expect(request.url).toBe('https://kernel.internal/v1/libraryEntries/' + subjectId + '?view=FULL');
        expect(request.headers.get('authorization')).toBe('Bearer native-proof');
        return visible ? Response.json({ libraryEntry: entry }) : new Response(null, { status: 403 });
      },
    },
    async (proof) => {
      expect(proof).toBe(human);
      return 'native-proof';
    },
  );
  expect(await preview({ ...input, human: { ...human, client_id: 'login' } })).toBeNull();
  expect(await preview({ ...input, human: { ...human, scope: [...human.scope, 'account:manage'] } })).toBeNull();
  expect(await preview({ ...input, subjectId: subjectId + '/state-history' })).toBeNull();
  expect(reads).toBe(0);
  expect(await preview(input)).toEqual({
    subject_id: subjectId,
    subject_type: 'bf:Instance',
    state: 'finished',
    title: 'My edition',
  });
  entry.subject.type = 'schema:Movie';
  expect(await preview(input)).toBeNull();
  entry.subject.type = 'schema:Book';
  entry.subject.id = Bun.randomUUIDv7();
  expect(await preview(input)).toBeNull();
  entry.subject.id = subjectId;
  visible = false;
  expect(await preview(input)).toBeNull();
});

test('the optional Library binding sends only the admitted preview bearer to the fixed API audience', async () => {
  const origin = 'https://api.example';
  expect(() => remoteConnectLibrary('https://other.example', origin)).toThrow();
  expect(() => remoteConnectLibrary('http://api.example', 'http://api.example')).toThrow();
  const path = '/v1/libraryEntries/' + Bun.randomUUIDv7() + '?view=FULL';
  const headers = { authorization: 'Bearer preview', cookie: 'session=hidden' };
  let calls = 0;
  const binding = remoteConnectLibrary(origin, origin, async (request) => {
    calls++;
    expect(request.url).toBe(origin + path);
    expect(request.headers.get('authorization')).toBe(headers.authorization);
    expect(request.headers.has('cookie')).toBe(false);
    expect(request.redirect).toBe('error');
    return Response.json({ libraryEntry: null });
  });
  const send = async (url: string) => binding.handle(new Request(url, { headers }));
  await expect(send(origin + path)).rejects.toThrow();
  await expect(send('https://kernel.internal' + path + '&expand=true')).rejects.toThrow();
  expect(await (await send('https://kernel.internal' + path)).json()).toEqual({ libraryEntry: null });
  expect(calls).toBe(1);
});
