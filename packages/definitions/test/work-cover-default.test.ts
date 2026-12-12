import { expect, test } from 'bun:test';
import { bundledRelease } from '../src/bundled.ts';

test('bundled works and specialized types use the published portrait frame', () => {
  for (const type of [
    'schema:Book',
    'bf:Instance',
    'schema:ComicSeries',
    'schema:PublicationVolume',
    'schema:TVSeries',
    'schema:Movie',
    'schema:TVSeason',
    'schema:Episode',
    'schema:BookSeries',
    'wd:Q7725310',
    'wd:Q2620972',
    'schema:VideoGame',
    'wd:Q689445',
    'wd:Q209163',
    'wd:Q20631656',
    'wd:Q95074',
    'schema:Person',
    'schema:MusicAlbum',
    'schema:Recipe',
    'schema:Quotation',
    'schema:Organization',
  ])
    expect(bundledRelease.types[type]?.coverRatio, type).toBe('5:7');
});
