import { expect, test } from 'bun:test';
import { normalizePath, normalizePathPrefix, rootPathFamily, splitPublicPath } from '../src/paths.ts';

test('only public syntax chooses a namespace boundary', () => {
  expect(splitPublicPath('npm/@aurora/ui')).toEqual({ root: 'npm', local: '@aurora/ui' });
  expect(splitPublicPath('space/Aurora/guide/Start')).toEqual({ root: 'space/aurora', local: 'guide/Start' });
  expect(splitPublicPath('@aurora')).toEqual(splitPublicPath('u/Aurora'));
  expect(splitPublicPath('r/aurora')).toEqual({ root: 'r/aurora', local: null });
  expect(rootPathFamily('npm/aurora')).toBeNull();
  for (const key of ['r', 'p', 'u/a/b', '@a/b', 'z/', '//a', 'foo//x', 'foo/']) expect(splitPublicPath(key)).toBeNull();
});
test('normalization keeps exact keys distinct and never decodes URL syntax', () => {
  expect(normalizePath('a/e\u0301')).toBe('a/é');
  expect(normalizePath('a/É', 'folded')).toBe('a/é');
  expect(normalizePath('a/É')).toBe('a/É');
  expect(normalizePath('@aurora/ui', 'npm')).toBe('aurora/ui');
  expect(normalizePathPrefix('@aurora/', 'npm')).toBe('aurora/');
  expect(normalizePath('@aurora/', 'npm')).toBeNull();
  expect(normalizePath('aurora/ui/v2', 'npm')).toBeNull();
  expect(normalizePath('@aurora/ui')).toBeNull();
  for (const key of [
    '../ui',
    'a/.',
    'a/%2f',
    'a/%252f',
    'a//b',
    'a\\b',
    'a?x',
    'a#x',
    'a/\u202eb',
    'a/' + '書'.repeat(171),
    'a/'.repeat(16) + 'b',
  ])
    expect(normalizePath(key)).toBeNull();
});
