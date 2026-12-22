import { expect, spyOn, test } from 'bun:test';
import { connect } from '../src/index';
import { storage } from './memory';
import type { Platform } from '../src/ports';
import { Remote } from '../src/sync';

test('an account switch during device approval releases the device before any profile read or write', async () => {
  const client = await connect(storage().host as Platform);
  const requests: string[] = [];
  const api = spyOn(Remote.prototype, 'request').mockImplementation(async <T>(path: string): Promise<T> => {
    requests.push(path);
    if (path === '/login/start') return { ticket: 'fixture', code: '0123456789AB', url: 'https://example.invalid' } as T;
    if (path === '/login/finish') return { account: 'first', token: 'fixture' } as T;
    if (path === '/login/end') return { signedOut: true } as T;
    throw Error('Unexpected access after account switch');
  });
  try {
    await client.startLogin('https://sync.example.invalid', undefined, undefined, {
      subject: 'first',
      current: async () => 'second',
    });
    await expect(client.finishLogin()).rejects.toThrow('REZICS Account changed');
    expect(client.snapshot().signedIn).toBe(false);
    expect(requests).toEqual(['/login/start', '/login/finish', '/login/end']);
    await expect(client.finishLogin()).rejects.toThrow('Start sign-in again.');
  } finally {
    api.mockRestore();
  }
});
