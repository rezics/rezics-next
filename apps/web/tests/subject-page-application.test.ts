import { expect, test } from 'bun:test';
import type { Release } from '@rezics/definitions';

import { selectSubjectPageProfiles } from '../src/features/pages/subject-page-composition';

test('the Subject page composition selects current Subject profiles from released definitions', () => {
  const definitions = {
    types: {
      'schema:VideoGame': { bases: [], properties: ['schema:gamePlatform'] },
    },
    properties: {
      'schema:gamePlatform': { datatype: 'wikibase-item', relation: { group: 'classification' } },
    },
  } as unknown as Pick<Release, 'types' | 'properties'>;

  expect(
    selectSubjectPageProfiles({ type: 'schema:VideoGame', summaryTypes: ['schema:VideoGame'], definitions }),
  ).toEqual({
    gameReader: true,
    gameType: true,
    gameGroups: { credits: [], classification: ['schema:gamePlatform'], relations: [], facts: [] },
    releasedWorkNames: false,
  });

  expect(selectSubjectPageProfiles({ type: 'schema:VideoGame' })).toEqual({
    gameReader: true,
    gameType: false,
    gameGroups: { credits: [], classification: [], relations: [], facts: [] },
    releasedWorkNames: false,
  });
});
