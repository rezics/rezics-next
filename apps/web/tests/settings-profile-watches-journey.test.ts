import { expect, test } from 'bun:test';
import { QueryClient } from '@tanstack/react-query';
import { sessionQuery } from '../src/session/query';
import { SettingsSessionOwner } from '../src/settings/settings-session-owner';
import { WatchController, watchPageLimit } from '../src/settings/watch-controller';
import {
  type ManagedWatch,
  type StopWatch,
  type WatchKind,
  type WatchManagementIO,
  type WatchRead,
} from '../src/settings/watch-native';
import { closedProfileEditing } from '../src/settings/editable-profile-source';
import type { ObservedProfile, ProfileValues } from '../src/settings/profile-model';
import { ProfileEditor } from '../src/settings/profile-write';
import { captureProfileReturn } from '../src/settings/settings-return';
import { editableProfile, profileValues } from './factories/profile';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const identity = { state: 'signed-in' as const, subject: editableProfile().id, csrfToken: 'alice-token' };
const viewer = { state: 'current' as const, accountId: identity.subject };
const actions = { remove: 'available' as const };

function observed(values: ProfileValues): ObservedProfile {
  return { ...values, editing: closedProfileEditing({ id: values.accountId, kind: values.kind }) };
}

function managed(
  row: Omit<ManagedWatch, 'command' | 'remove'> & Partial<Pick<ManagedWatch, 'command' | 'remove'>>,
): ManagedWatch {
  return {
    ...row,
    command: row.command ?? { watchId: row.subscriptionId, kind: row.kind, expectedRevision: row.revision },
    remove: row.remove ?? 'available',
  };
}

const thread = managed({
  subscriptionId: 'thread-subscription',
  kind: 'thread',
  revision: 4,
  createdAt: '2026-11-03T10:00:00.000Z',
  target: { title: 'Readable thread', href: '/threads/a/readable' },
});
const withheldPublication = managed({
  subscriptionId: 'publication-subscription',
  kind: 'publication',
  revision: 5,
  createdAt: '2026-11-03T09:00:00.000Z',
  target: null,
});

function page(kind: WatchKind, watches: readonly ManagedWatch[], next: string | null = null): WatchRead {
  return { kind: 'page', page: { viewer, actions, watches: watches.filter((row) => row.kind === kind), next } };
}

function setup(io: WatchManagementIO) {
  const client = new QueryClient();
  client.setQueryData(sessionQuery.queryKey, identity);
  const owner = new SettingsSessionOwner(client, identity.csrfToken, identity.subject);
  owner.mount();
  const controller = new WatchController(io, owner, settingsAmbient);
  controller.mount();
  return { client, owner, controller };
}

test('Profile save, unsaved draft, both Watch kinds, withheld target, original removal and return restore the draft', async () => {
  const saved = profileValues(editableProfile({ displayName: 'Saved name', bio: 'Saved notes' }));
  let current = profileValues(editableProfile());
  const reads: string[] = [];
  const writes: object[] = [];
  const editor = new ProfileEditor({
    ambient: settingsAmbient,
    read: async () => {
      reads.push(current.accountId);
      return observed(current);
    },
    save: async (attempt) => {
      writes.push(attempt.patch);
      current = attempt.after;
      return { ok: true, profile: attempt.after };
    },
  });
  await editor.reload();
  editor.edit({ displayName: saved.displayName, biography: saved.biography });
  await editor.submit('profile');
  expect(editor.snapshot().phase).toBe('saved');
  expect(writes).toEqual([{ displayName: 'Saved name', biography: 'Saved notes' }]);
  expect(reads).toEqual([saved.accountId, saved.accountId]);

  editor.edit({ biography: 'Later unsaved notes' });
  editor.lastFocus = 'biography';
  const snapshot = captureProfileReturn(editor.snapshot().known, editor.snapshot().draft, editor.lastFocus);
  expect(snapshot?.draft.biography).toBe('Later unsaved notes');

  const commands: StopWatch[] = [];
  let publicationRows: readonly ManagedWatch[] = [withheldPublication];
  const { controller, owner } = setup({
    read: async ({ kind, limit }) => {
      expect(limit).toBe(watchPageLimit);
      return kind === 'thread' ? page('thread', [thread]) : page('publication', publicationRows);
    },
    stop: async (command) => {
      commands.push(command);
      return commands.length === 1
        ? { kind: 'uncertain', problem: { status: 503, code: 'deadline_exceeded' } }
        : { kind: 'removed' };
    },
  });
  await controller.first();
  expect(controller.snapshot().rows).toEqual([thread]);
  expect(controller.captureReturn(thread.subscriptionId, true)).toMatchObject({
    identity: { subscriptionId: thread.subscriptionId, kind: 'thread', revision: 4 },
    focusRequested: true,
  });
  await controller.selectKind('publication');
  expect(controller.snapshot().rows).toEqual([withheldPublication]);
  expect(controller.captureReturn(withheldPublication.subscriptionId, false)).toBeNull();
  await controller.stop(withheldPublication.subscriptionId);
  const original = controller.snapshot().command!;
  expect(original).toMatchObject({
    watchId: withheldPublication.subscriptionId,
    kind: 'publication',
    expectedRevision: 5,
    credential: identity.csrfToken,
  });
  publicationRows = [
    managed({
      subscriptionId: withheldPublication.subscriptionId,
      kind: 'publication',
      revision: 9,
      createdAt: withheldPublication.createdAt,
      target: null,
    }),
  ];
  await controller.refresh();
  expect(controller.snapshot().rows[0]?.revision).toBe(9);
  expect(controller.snapshot().command).toBe(original);
  await controller.retryOriginal();
  expect(commands[1]).toBe(original);
  expect(controller.snapshot()).toMatchObject({ write: 'removed_current', command: null });

  current = { ...current, displayName: 'Native later name' };
  editor.receive(observed(current));
  editor.restoreReturn(snapshot!);
  expect(editor.snapshot().draft?.displayName).toBe('Native later name');
  expect(editor.snapshot().draft?.biography).toBe('Later unsaved notes');
  expect(editor.pendingReturnFocus).toBe('biography');
  owner.retire();
  expect(controller.snapshot().retired).toBe(true);
});

test('keyboard return restores only the exact current Watch; a missing row is missing without scanning', async () => {
  const current = managed({
    subscriptionId: 'current-window',
    kind: 'thread',
    revision: 7,
    createdAt: '2026-11-03T10:00:00.000Z',
    target: { title: 'Current', href: '/threads/a/current' },
  });
  const neighbour = managed({
    subscriptionId: 'neighbour',
    kind: 'thread',
    revision: 8,
    createdAt: '2026-11-03T10:00:00.000Z',
    target: { title: 'Neighbour', href: '/threads/a/neighbour' },
  });
  const { controller } = setup({
    read: async ({ cursor }) => page('thread', cursor === 'later' ? [current, neighbour] : [neighbour]),
    stop: async () => ({ kind: 'removed' }),
  });
  await controller.first();
  await controller.returnTo({
    locator: { current: { kind: 'thread', cursor: 'later' }, previous: [{ kind: 'thread', cursor: null }] },
    identity: { subscriptionId: current.subscriptionId, kind: 'thread', revision: 7 },
    focusRequested: true,
  });
  expect(controller.snapshot()).toMatchObject({
    returnOutcome: 'restored',
    cursor: 'later',
    previous: [{ kind: 'thread', cursor: null }],
    returnFocus: { focusRequested: true, outcome: 'restored' },
  });
  await controller.returnTo({
    locator: { current: { kind: 'thread', cursor: 'later' }, previous: [{ kind: 'thread', cursor: null }] },
    identity: { subscriptionId: 'absent', kind: 'thread', revision: 1 },
    focusRequested: true,
  });
  expect(controller.snapshot().returnOutcome).toBe('missing');
  expect(controller.snapshot().rows.map((row) => row.subscriptionId)).toEqual(['current-window', 'neighbour']);
});

test('a saved publication return distinguishes a withheld target from a replaced subscription revision', async () => {
  const visible = { ...withheldPublication, target: { title: 'Discussions', href: '/discussions' } };
  let row: ManagedWatch = visible;
  const { controller } = setup({
    read: async () => page('publication', [row]),
    stop: async () => ({ kind: 'removed' }),
  });
  await controller.selectKind('publication');
  const receipt = controller.captureReturn(row.subscriptionId, true)!;
  row = withheldPublication;
  await controller.returnTo(receipt);
  expect(controller.snapshot()).toMatchObject({ returnOutcome: 'withheld', rows: [withheldPublication] });
  row = managed({ ...visible, revision: 6, command: { ...visible.command, expectedRevision: 6 } });
  await controller.returnTo(receipt);
  expect(controller.snapshot()).toMatchObject({ returnOutcome: 'changed', rows: [row] });
});

test('failed profile readback retains the acknowledgement and prevents resubmission', async () => {
  let writes = 0;
  let reads = 0;
  const editor = new ProfileEditor(
    {
      ambient: settingsAmbient,
      save: async (attempt) => {
        writes++;
        return { ok: true, profile: attempt.after };
      },
      read: async () => {
        reads++;
        throw new Error('Read unavailable');
      },
    },
    profileValues(editableProfile()),
  );
  editor.edit({ displayName: 'Submitted' });
  await editor.submit('profile');
  expect(editor.snapshot()).toMatchObject({ acknowledged: true, phase: 'uncertain', attempt: expect.anything() });
  expect(reads).toBe(1);
  await editor.retry();
  expect(reads).toBe(1);
  expect(writes).toBe(1);
});
