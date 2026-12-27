import { expect, test } from 'bun:test';
import { directorySites } from '../src/products/sites.server';

test('only Main receives named, active product websites and no other deployment fields', () => {
  const main = 'https://main.example';
  const entries = [
    { mode: 'site', product: 'conversations', origin: 'https://talk.example' },
    { mode: 'site', zoneId: '0193ca00-0000-7000-8000-000000000029', origin: 'https://club.example' },
    { mode: 'site', product: 'zones', origin: 'https://guides.example' },
    { mode: 'site', product: 'catalogue', origin: 'https://catalogue.example' },
    { mode: 'site', product: 'conversations', origin: 'https://transcripts.example' },
    { mode: 'redirect', product: 'notes', origin: 'https://notes.example' },
  ];
  const config = {
    PUBLIC_ORIGIN: main,
    SITE_ORIGINS: [main, ...entries.filter(({ mode }) => mode === 'site').map(({ origin }) => origin)].join(','),
    PRODUCT_ENTRIES: JSON.stringify(entries),
  };
  const request = new Request(main + '/de/products?origin=https://club.example');
  expect(directorySites(request, config)).toEqual({
    dialogue: ['https://talk.example', 'https://transcripts.example'],
  });

  const sibling = new Request('https://talk.example/_serverFn/directory', {
    headers: { 'x-forwarded-host': 'main.example' },
  });
  expect(directorySites(sibling, config)).toEqual({});
  expect(directorySites(request, { ...config, SITE_ORIGINS: main })).toEqual({});
  expect(directorySites(request, { ...config, PRODUCT_ENTRIES: JSON.stringify([...entries, entries[0]]) })).toEqual({});
  expect(directorySites(request, { PUBLIC_ORIGIN: main })).toEqual({});
});
