import { expect, test } from 'bun:test';
import {
  additions,
  delivery,
  noteSnapshot,
  project,
  snapshotOf,
  subscription,
} from '@rezics/browser-contract/workspace';

test('a snapshot with private note fields can be projected for import but cannot be republished', () => {
  const snapshot = snapshotOf([{ kind: 'site', origin: 'https://example.org' }]);
  const note = { kind: 'note', title: 'Team', notes: JSON.stringify(snapshot) };
  const expanded = { ...note, fields: [{ name: 'Private', value: 'local detail' }] };
  expect(noteSnapshot(note, true)).toEqual(snapshot);
  expect(noteSnapshot(expanded, false)).toEqual(snapshot);
  expect(noteSnapshot(expanded, true)).toBeUndefined();
});

test('adding missing destinations preserves a local SSH identity without hiding SFTP on the same host', () => {
  const local = { kind: 'ssh', host: 'EXAMPLE.ORG', port: 22, username: 'local' };
  const fileServer = { kind: 'sftp', host: 'example.org', port: 22 } as const;
  const shared = snapshotOf([{ kind: 'ssh', host: 'example.org', port: 22 }, fileServer]);
  expect(additions([project(local)!], shared.resources)).toEqual([fileServer]);
});

test('follow messages reject note metadata, embedded identities and data on control messages', () => {
  const host = { kind: 'ssh', host: 'example.org', port: 22 } as const;
  const snapshot = snapshotOf([host]);
  const change = { type: subscription, link: crypto.randomUUID(), action: 'replace', snapshot } as const;
  expect(delivery(change)).toEqual(change);
  expect(delivery({ ...change, title: 'Team' })).toBeUndefined();
  expect(
    delivery({ ...change, snapshot: { ...snapshot, resources: [{ ...host, username: 'local' }] } }),
  ).toBeUndefined();
  expect(delivery({ ...change, action: 'stop' })).toBeUndefined();
  expect(delivery({ ...change, link: 'a note identifier' })).toBeUndefined();
});
