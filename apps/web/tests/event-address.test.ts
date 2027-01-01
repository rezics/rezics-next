import { expect, test } from 'bun:test';
import { eventAddress, eventHref } from '../src/search/events/address';

const work = '019238b8-a3c0-77ed-8ee4-7c0f57d74741';
const context = '019238b8-a3c0-77ed-8ee4-7c0f57d74742';

test('historical years in the address survive a return across the BCE boundary', () => {
  const cases = [
    ['year=-300&estimates=1', { gte: '-0299', lte: '-0299' }],
    ['century=-1', { gte: '-0099', lte: '0000' }],
    ['century=17', { gte: '1601', lte: '1700' }],
    ['from=-1-02-29&to=1-01', { gte: '0000-02-29', lte: '0001-01' }],
    ['to=-1', { lte: '0000' }],
  ] as const;
  for (const [query, range] of cases) {
    const visit = eventAddress('?' + query)!;
    expect(visit.selection.range).toEqual(range);
    expect(eventHref('en', visit, visit.selection)).toBe('/en/search/events?' + query);
  }
  for (const broken of [
    'year=0',
    'from=-1&to=-2',
    'year=9&from=8',
    'century=17&year=1620',
    'from=1995-02-29',
    'estimates=1',
  ])
    expect(eventAddress(broken)).toBeUndefined();
});

test('catalogue navigation preserves one work, reader progress, role and Collection or rejects the entire address', () => {
  const source = eventAddress(
    'work=' +
      work +
      '&through=19&context=' +
      context +
      '&collection=' +
      work +
      '&unit=chapter&order=reveal&direction=desc',
  )!;
  const selection = {
    ...source.selection,
    text: '(story | part)',
    relations: [{ property: 'wdt:P710', in: [context], role: work }],
  };
  const query = eventHref('zh-Hans', source, selection, 'cut_N-1').split('?')[1]!;
  expect(eventAddress(query)).toEqual({ ...source, selection, cursor: 'cut_N-1' });
  for (const broken of [
    query + '&through=18',
    query + '&year=1900',
    query + '&order=chronology',
    'work=' + work,
    'through=1',
    'unit=chapter',
    'work=' + work + '&through=0',
    'collection=missing',
    'context=',
    'relations=%5B%5D',
    'cursor=two+parts',
  ])
    expect(eventAddress(broken)).toBeUndefined();
});
