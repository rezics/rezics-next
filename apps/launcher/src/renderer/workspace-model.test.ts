import { expect, test } from 'bun:test';
import { membershipOf, newWorkspace, readProfile, visibleProfile, withMembership, withPin } from './workspace-model';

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
