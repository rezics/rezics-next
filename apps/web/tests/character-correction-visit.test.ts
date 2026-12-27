import { expect, mock, test } from 'bun:test';
import * as start from '../.storybook/react-start';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));

const { characterAddress } = await import('../src/features/catalogue/character-profile-actions');

import type { KernelClient } from '@rezics/client';
import { characterFragment, characterReturn } from '../src/features/catalogue/game-content-visit';
import { candidateContext } from '../src/subject/candidates';
import {
  characterPublicReturnHref,
  globalCharacterCorrectionHref,
  parseCharacterCorrectionSearch,
  parseCharacterCorrectionUrl,
} from '../src/features/catalogue/character-correction-visit';
import { isCurrentCharacterRead, readCharacterProfile } from '../src/features/catalogue/character-profile';
import { catalogueEntries } from '../src/features/catalogue/catalogue-entry';
import { characterProfileFixture, characterProfileId } from '../src/kernel/fake/catalogue-character-profile';

const contextA = '019a1b2c-3d4e-7f00-8a00-000000000011';
const realmA = '019a1b2c-3d4e-7f00-8a00-000000000022';
const realmB = '019a1b2c-3d4e-7f00-8a00-000000000033';
const handoff = '019a1b2c-3d4e-7f00-8a00-000000000055';

test('Character correction address and native read retain exact Context and Realm, while Global remains a fresh visit', async () => {
  const fixture = characterProfileFixture();
  const workId = fixture.work.id;
  const parsed = parseCharacterCorrectionSearch({ context: contextA, realm: realmA, work: workId });
  expect(parsed).toEqual({ ok: true, value: { context: contextA, realm: realmA, work: workId } });
  expect(parseCharacterCorrectionUrl(`?context=${contextA}&realm=${realmA}&work=${workId}`).ok).toBe(true);
  expect(parseCharacterCorrectionUrl(`?context=${contextA}&context=${realmA}&realm=${realmA}`).ok).toBe(false);
  expect(parseCharacterCorrectionUrl(`?realm=${realmA}`).ok).toBe(true);
  expect(characterAddress({ id: characterProfileId, work: workId, context: contextA, realm: realmA })).toEqual({
    id: characterProfileId,
    work: workId,
    context: contextA,
    realm: realmA,
  });

  const entry = catalogueEntries.character({
    id: characterProfileId,
    label: 'The traveler',
    locale: 'en',
    work: workId,
    context: contextA,
    realm: realmA,
  });
  const entryUrl = new URL(entry.href, 'https://site.test');
  expect(Object.fromEntries(entryUrl.searchParams)).toEqual({ work: workId, context: contextA, realm: realmA });

  fixture.character.subject.context = contextA;
  const requests: { id: string; context?: string }[] = [];
  const client = {
    definitions: fixture.client.definitions,
    definitionTypes: fixture.client.definitionTypes,
    subjects: ({ id }: { id: string }) => {
      const endpoint = fixture.client.subjects({ id });
      return {
        get: async (input?: { query?: { context?: string } }) => {
          requests.push({ id, context: input?.query?.context });
          return endpoint.get(input);
        },
      };
    },
  } as unknown as KernelClient;
  const read = await readCharacterProfile(client, {
    id: characterProfileId,
    work: workId,
    context: contextA,
    realm: realmA,
  });
  expect(read.ok).toBe(true);
  if (!read.ok) throw new Error('Expected the selected Character reading');
  expect(read.context).toBe(contextA);
  expect(read.realm).toBe(realmA);
  expect(read.character?.subject.context).toBe(contextA);
  expect(requests).toEqual([
    { id: characterProfileId, context: contextA },
    { id: workId, context: undefined },
  ]);
  expect(
    isCurrentCharacterRead(
      read,
      { isSuccess: true, isFetching: false },
      { id: characterProfileId, work: workId, context: contextA, realm: realmA },
    ),
  ).toBe(true);
  expect(
    isCurrentCharacterRead(
      read,
      { isSuccess: true, isFetching: false },
      { id: characterProfileId, work: workId, context: contextA, realm: realmB },
    ),
  ).toBe(false);
  expect(
    isCurrentCharacterRead(
      read,
      { isSuccess: true, isFetching: false },
      { id: characterProfileId, work: workId, context: candidateContext, realm: realmA },
    ),
  ).toBe(false);

  const globalHref = globalCharacterCorrectionHref({
    id: characterProfileId,
    label: 'The traveler',
    locale: 'en',
    work: workId,
    classificationHandoff: handoff,
  });
  const globalUrl = new URL(globalHref, 'https://site.test');
  expect(globalUrl.searchParams.get('context')).toBe(candidateContext);
  expect(globalUrl.searchParams.get('realm')).toBeNull();
  expect(globalUrl.searchParams.get('work')).toBe(workId);
  expect(globalUrl.searchParams.get('classificationHandoff')).toBe(handoff);
  expect(
    characterPublicReturnHref({ id: characterProfileId, label: 'The traveler', locale: 'en', context: contextA }),
  ).toBeUndefined();
  const publicReturn = characterPublicReturnHref({
    id: characterProfileId,
    label: 'The traveler',
    locale: 'en',
    context: contextA,
    realm: realmA,
  });
  expect(publicReturn?.endsWith(`?realm=${realmA}`)).toBe(true);
});

test('performer returns distinguish separate credits for the same person and character', () => {
  for (const statement of [realmA, realmB]) {
    const performance = { person: characterProfileFixture().work.id, statement };
    const fragment = characterFragment(characterProfileId, handoff, performance);
    expect(characterReturn(fragment)).toEqual({ character: characterProfileId, statement: handoff, performance });
    expect(characterReturn(fragment.slice(0, -1))).toBeUndefined();
  }
});

test('Character correction carries one matching public appearance without selecting a Work to edit', () => {
  const work = characterProfileFixture().work.id;
  const list = `/en/subjects/${work}/harbour/characters?realm=${realmA}`;
  const via = list + characterFragment(characterProfileId, handoff);
  const address = { id: characterProfileId, label: 'Sora', locale: 'en', context: contextA, realm: realmA };
  const entry = (value: string) =>
    new URL(catalogueEntries.character({ ...address, via: value }).href, 'https://site.test');
  const returned = (value: string) =>
    new URL(characterPublicReturnHref({ ...address, via: value })!, 'https://site.test').searchParams;
  expect(entry(via).searchParams.get('via')).toBe(via);
  expect(entry(via).searchParams.has('work')).toBe(false);
  expect(returned(via).get('via')).toBe(via);
  expect(returned(via).get('realm')).toBe(realmA);
  for (const foreign of [
    list + characterFragment(realmB, handoff),
    via.replace(realmA, realmB),
    via.replace('/en/', '/de/'),
    list + characterFragment(characterProfileId, handoff, { person: realmB, statement: realmA }),
    'https://example.org' + via,
  ]) {
    expect(entry(foreign).searchParams.has('via')).toBe(false);
    expect(returned(foreign).has('via')).toBe(false);
  }
  const oversized = via.replace('#', '&node=characters&cursor=' + 'x'.repeat(2000) + '#');
  expect(entry(oversized).searchParams.has('via')).toBe(false);
  expect(entry(oversized).searchParams.get('context')).toBe(contextA);
});
