import { expect, test } from 'bun:test';
import {
  isLibraryDraft,
  isLibraryScope,
  isLibraryTarget,
  libraryLink,
  newLibraryId,
  parseLibraryLink,
  prepareLibraryCopy,
  type LibraryRef,
} from '../src/index.ts';

test('private promotion preserves identities and a team copy needs independent targets and repository choices', () => {
  const team = `organization:${newLibraryId()}` as const;
  const target = {
    id: newLibraryId(),
    kind: 'folder' as const,
    name: 'Web',
    repositoryId: newLibraryId(),
    relativePath: 'apps/web',
  };
  const source = { id: newLibraryId(), targets: [target] };
  const personal = prepareLibraryCopy(source, 'local', 'personal');
  expect(personal.id).toBe(source.id);
  expect(personal.targets[0]?.id).toBe(target.id);
  expect(isLibraryTarget(personal.targets[0])).toBe(false);
  const copy = prepareLibraryCopy(source, 'personal', team);
  expect(copy.id).not.toBe(source.id);
  expect(copy.targets[0]?.id).not.toBe(target.id);
  expect(copy.targets[0]).not.toHaveProperty('repositoryId');
  expect(copy.targets[0]?.relativePath).toBe('apps/web');
  expect(isLibraryTarget({ ...copy.targets[0], repositoryId: newLibraryId() })).toBe(true);
  expect(() => prepareLibraryCopy(source, team, team)).toThrow();
});

test('a task link carries one exact destination and local identifiers stay out of Web URLs', () => {
  const resourceId = newLibraryId();
  const targetId = newLibraryId();
  const team: LibraryRef = {
    scope: ('organization:' + newLibraryId()) as LibraryRef['scope'],
    resourceId,
    targetId,
    revision: 7,
  };
  const url = libraryLink(team);
  expect(url.startsWith('https://rezics.com/en/library/resources?')).toBe(true);
  expect(parseLibraryLink(url.replace('/en/', '/zh-Hans/'))).toEqual(team);
  for (const extra of ['&revision=8', '&scope=local', '&bindingId=' + newLibraryId(), '#redirect'])
    expect(parseLibraryLink(url + extra)).toBeNull();
  expect(parseLibraryLink(url.replace('rezics.com', 'rezics.com.example'))).toBeNull();
  const local = { ...team, scope: 'local' as const };
  const link = libraryLink(local);
  expect(link.startsWith('rezics-library://device/resources?')).toBe(true);
  expect(parseLibraryLink(link)).toEqual(local);
  expect(parseLibraryLink(link.replace('local', 'personal'))).toBeNull();
  expect(parseLibraryLink(link.replace('rezics-library://device', 'https://rezics.com/en/library'))).toBeNull();
  expect(isLibraryScope('organization:' + crypto.randomUUID())).toBe(false);
});

test('a portable component can project one repository-relative path without importing local state', () => {
  const target = {
    id: newLibraryId(),
    name: 'Web',
    kind: 'folder',
    repositoryId: newLibraryId(),
    relativePath: 'apps/web',
  };
  const project = { name: 'REZICS Next', kind: 'project', targets: [target] };
  expect(isLibraryDraft(project)).toBe(true);
  expect(isLibraryDraft({ ...project, targets: [target, { ...target, name: 'Kernel' }] })).toBe(false);
  expect(isLibraryDraft({ ...project, accountId: newLibraryId() })).toBe(false);
  for (const relativePath of ['/web', 'C:/web', '..', 'apps/../web', 'apps//web', 'src\\win', 'apps/CON.txt'])
    expect(isLibraryTarget({ ...target, relativePath })).toBe(false);
  expect(isLibraryTarget({ ...target, repositoryId: undefined })).toBe(false);
  expect(isLibraryTarget({ ...target, path: '/private/web' })).toBe(false);
  expect(isLibraryTarget({ ...target, kind: 'game', instanceId: 'local' })).toBe(false);
});

test('a Roblox place is a public page, independent of any installed Player or private join link', () => {
  const page = { id: newLibraryId(), name: 'World', kind: 'roblox', url: 'https://www.roblox.com/games/123/World' };
  expect(isLibraryTarget(page)).toBe(true);
  for (const url of [
    page.url + '?code=join',
    page.url + '#secret',
    page.url.replace('www.', 'www.example.'),
    page.url.replace('123', '0'),
    page.url.replace('www.', 'user@www.'),
    'roblox://placeId=123',
  ])
    expect(isLibraryTarget({ ...page, url })).toBe(false);
  expect(isLibraryTarget({ ...page, arguments: ['--join'] })).toBe(false);
});
