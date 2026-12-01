import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '../src/bundled.ts';
import { releaseAdmission, releaseDigest, validateRelease } from '../src/index.ts';
import { agentFollowsRelease } from './fixtures/agent-follows-release.ts';

test('a native fixture release admits Person endpoints for the existing Follows relation', () => {
  const first = agentFollowsRelease(bundledRelease);
  expect(releaseAdmission(first)).toEqual([]);
  expect(validateRelease(first)).toEqual([]);
  expect(first.types['schema:Person']!.properties).toContain('wdt:P155');
  expect(first.properties['wdt:P155']!.targets).toContain('schema:Person');
  expect(first.properties['wdt:P155']!.relation).toEqual(bundledRelease.properties['wdt:P155']!.relation);
  expect(releaseDigest(agentFollowsRelease(first))).toBe(releaseDigest(first));
  expect(releaseDigest(first)).not.toBe(bundledDigest);
  expect(bundledRelease.types['schema:Person']!.properties).not.toContain('wdt:P155');
});
