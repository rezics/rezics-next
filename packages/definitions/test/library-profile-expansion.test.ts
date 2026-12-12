import { expect, test } from 'bun:test';
import canonicalize from 'canonicalize';
import { verticalProfile } from '../../../services/kernel/test/support/manifests.ts';
import { bundledRelease as bundled } from '../src/bundled.ts';
import { compileCatalogue } from '../src/compile.ts';
import { RELEASE_LIMITS, validateRelease } from '../src/index.ts';
import {
  compiledProfile,
  libraryProfile,
  profileOf,
  referenceOf,
  registryOf,
  sourcesFor,
  expansionProfile,
} from './support/library-profiles.ts';

test('release relations and library profiles fit release limits at ten and one hundred manifests', async () => {
  for (const count of [10, 100]) {
    const plain = await compileCatalogue(sourcesFor(count, false));
    expect(validateRelease(plain)).toEqual([]);
    expect(Object.keys(plain.types).length).toBeLessThanOrEqual(RELEASE_LIMITS.types);
    expect(Object.keys(plain.properties).length).toBeLessThanOrEqual(RELEASE_LIMITS.properties);
    expect(plain.types['wd:Q20631656']!.bases).toEqual([]);
    expect(plain.types['wd:Q20631656']!.properties).toContain('rezics:releaseSupersedes');
    expect(plain.properties['rezics:releaseSupersedes']).toEqual(bundled.properties['rezics:releaseSupersedes']);
    expect(plain.properties['wdt:P155']!.targets).toEqual(bundled.properties['wdt:P155']!.targets);
    expect(plain.properties['schema:exampleOfWork']!.qualifiers).toEqual(
      bundled.properties['schema:exampleOfWork']!.qualifiers,
    );

    const configured = await compileCatalogue(sourcesFor(count, true));
    expect(validateRelease(configured)).toEqual([]);
    expect(Object.keys(configured.types)).toHaveLength(Object.keys(bundled.types).length + count * 3);
    expect(Object.keys(configured.properties)).toHaveLength(Object.keys(bundled.properties).length + count * 12);
    expect(Object.keys(configured.types).length).toBeLessThanOrEqual(RELEASE_LIMITS.types);
    expect(Object.keys(configured.properties).length).toBeLessThanOrEqual(RELEASE_LIMITS.properties);
    expect(configured.properties).toEqual(plain.properties);
    expect(configured.contexts).toEqual(plain.contexts);
    expect(configured.filters).toEqual(plain.filters);
    const added = new Map<string, ReturnType<typeof libraryProfile>>();
    let referenceBytes = 0;
    for (let i = 0; i < count; i++) {
      const v = verticalProfile(i);
      const source = expansionProfile(i);
      added.set(source.id, compiledProfile(source));
      for (const type of [v.work, v.edition]) {
        expect(referenceOf(configured, type)).toEqual({ profileId: source.id });
        expect(profileOf(configured, type)).toEqual(compiledProfile(source));
        referenceBytes += Buffer.byteLength(',"library":') + Buffer.byteLength(canonicalize({ profileId: source.id })!);
      }
      expect(referenceOf(configured, v.agent)).toBeUndefined();
    }
    expect(added.size).toBe(1 + count / 2);
    const plainRegistry = registryOf(plain);
    const existingProfiles = Object.keys(plainRegistry ?? {}).length;
    expect(Object.keys(registryOf(configured)!)).toHaveLength(existingProfiles + added.size);
    let registryBytes = 0;
    for (const [id, p] of added) {
      expect(registryOf(configured)![id]).toEqual(p);
      // Charge one key, colon and canonical object per new profile; adjust container/comma overhead below.
      registryBytes += Buffer.byteLength(`,${JSON.stringify(id)}:`) + Buffer.byteLength(canonicalize(p)!);
    }
    // Empty and absent baselines have no preceding entry comma; an absent member also adds its key and braces.
    if (existingProfiles === 0) registryBytes -= Buffer.byteLength(',');
    if (plainRegistry === undefined) registryBytes += Buffer.byteLength(',"libraryProfiles":{}');
    const bytes = Buffer.byteLength(canonicalize(configured)!);
    const baseline = Buffer.byteLength(canonicalize(plain)!);
    expect(baseline).toBeLessThanOrEqual(RELEASE_LIMITS.bytes);
    expect(bytes).toBeGreaterThan(baseline);
    expect(bytes).toBeLessThanOrEqual(RELEASE_LIMITS.bytes);
    expect(bytes - baseline).toBe(registryBytes + referenceBytes);
    // Deleting exactly the charged members recovers every other byte of the data-only baseline.
    const stripped = structuredClone(configured);
    for (const id of added.keys()) delete registryOf(stripped)![id];
    if (plainRegistry === undefined) delete (stripped as unknown as Record<string, unknown>).libraryProfiles;
    for (let i = 0; i < count; i++) {
      const v = verticalProfile(i);
      for (const type of [v.work, v.edition])
        delete (stripped.types[type] as unknown as Record<string, unknown>).library;
    }
    expect(stripped).toEqual(plain);
    for (const [key, definition] of Object.entries(bundled.types)) expect(configured.types[key]).toEqual(definition);
  }
}, 120_000);
