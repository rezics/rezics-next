import { expect, test } from 'bun:test';
import {
  membershipOf,
  newWorkspace,
  readProfile,
  resourceInWorkspace,
  resourceKey,
  rememberLaunch,
  visibleProfile,
  withMembership,
  withPin,
  workspaceResource,
  workspaceResources,
} from './workspace-model';

test('resource shortcuts stay with one account and scope while local folders stay on the device', () => {
  const id = '018943aa-abcd-7abc-9abc-0123456789ab';
  const project = { scope: 'personal', resourceId: id } as const;
  const personal = resourceKey(project, 'one');
  const team = resourceKey({ ...project, scope: `organization:${id}` }, 'one');
  const local = resourceKey({ ...project, scope: 'local' }, null);
  const other = resourceKey(project, 'two');
  const studio = withMembership(withPin(newWorkspace('studio'), personal, true), [team, local, other], true);
  const profile = readProfile({ all: [{ ...studio, name: 'Studio' }], current: 'studio' });
  const restored = profile.all.find((space) => space.id === 'studio')!;
  expect(restored.pins).toEqual([personal]);
  const visible = (owner: string | null) => workspaceResources(restored, owner).map((item) => item.key);
  expect(visible(null)).toEqual([local]);
  expect(visible('two')).toEqual([local, other]);
  expect(visible('one')).toEqual([personal, team, local]);
  expect(workspaceResource(team, 'one')).toEqual({ scope: `organization:${id}`, resourceId: id });
  expect(workspaceResource(personal, 'one')).toEqual(project);
  expect(withMembership(restored, [personal], false).pins).toEqual([]);
});

test('workspace rules use the current definition and respect per-account exceptions', () => {
  const ref = { scope: 'personal', resourceId: '018943aa-abcd-7abc-9abc-0123456789ab' } as const;
  const work = readProfile(null).all.find((space) => space.id === 'work')!;
  expect(resourceInWorkspace(work, 'one', ref, 'project')).toBe(true);
  expect(resourceInWorkspace(work, 'one', ref, 'game')).toBe(false);
  const excluded = withMembership(work, [resourceKey(ref, 'one')], false);
  expect(resourceInWorkspace(excluded, 'one', ref, 'repository')).toBe(false);
  expect(resourceInWorkspace(excluded, 'two', ref, 'repository')).toBe(true);
  expect(resourceInWorkspace(excluded, null, ref, 'project')).toBe(false);
});

test('a game and tool with the same local ID keep independent exclusions and pins across restart', () => {
  const workspace = { ...newWorkspace('studio'), name: 'Studio', rule: 'games' as const };
  const pinned = withPin(withPin(workspace, 'game:ink', true), 'tool:ink', true);
  const edited = withMembership(pinned, ['game:ink'], false);
  const restored = readProfile({ all: [edited], current: 'studio' });
  const studio = restored.all.find((space) => space.id === restored.current)!;
  const member = membershipOf(studio);
  expect(member('game:ink')).toBe(false);
  expect(member('game:new')).toBe(true);
  expect(member('tool:ink')).toBe(true);
  expect(member('tool:new')).toBe(false);
  expect(studio.pins).toEqual(['tool:ink']);
  expect(withMembership(studio, ['game:ink'], true).excluded).toEqual([]);
});

test('fixed startup survives switching but hidden and deleted targets fall back to the renamed full library', () => {
  const saved = {
    current: 'games',
    startup: 'work',
    all: [
      { id: 'work', name: 'Studio' },
      { id: 'all', name: 'Everything', hidden: true, rule: 'manual', excluded: ['tool:ink'] },
      { id: 'games', name: 'Weekend' },
    ],
  };
  const profile = readProfile(saved);
  expect(profile.current).toBe('work');
  expect(readProfile({ ...saved, startup: null }).current).toBe('games');
  const hidden = visibleProfile({
    ...profile,
    all: profile.all.map((space) => (space.id === 'work' ? { ...space, hidden: true } : space)),
  });
  expect([hidden.current, hidden.startup]).toEqual(['all', 'all']);
  const removed = readProfile({ ...saved, all: saved.all.filter((space) => space.id !== 'work') });
  const everything = removed.all.find((space) => space.id === removed.current)!;
  expect(everything.name).toBe('Everything');
  expect(everything.hidden).toBe(false);
  expect(membershipOf(everything)('tool:ink')).toBe(true);
});

test('opening a search result outside a workspace leaves its recent list alone and exclusions survive restart', () => {
  const work = { ...newWorkspace('work'), name: 'Work', rule: 'work' as const };
  const used = rememberLaunch(rememberLaunch(work, 'tool:ink'), 'game:ink');
  expect(used.recent).toEqual(['tool:ink']);
  const removed = withMembership(used, ['tool:ink'], false);
  const restored = readProfile({ all: [removed], current: 'work' });
  const active = restored.all.find((space) => space.id === restored.current)!;
  expect(active.recent).toEqual([]);
  expect(membershipOf(active)('tool:ink')).toBe(false);
});
