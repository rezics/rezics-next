import { expect, test } from 'bun:test';
import { readVideoLink, videoHref } from '../src/video/links';
import { externalPassages, passageReference, savedPassage } from '../src/video/passage';

test('video authoring drops transient cut metadata and requires a valid half-open interval', () => {
  const subjectId = '0193b000-0000-7000-8000-000000000102';
  const timelineId = '0193b000-0000-7000-8000-000000000103';
  const packageRevisionId = '0193b000-0000-7000-8000-000000000104';
  const edit = {
    timelineId,
    packageRevisionId,
    durationMs: 49001,
    label: 'Cut',
    start: '42.000',
    end: '00:49.001',
    exact: false,
  };
  expect(passageReference(subjectId, edit)).toEqual({ subjectId, timelineId, startMs: 42000, endMs: 49001 });
  for (const changes of [
    { start: '' },
    { start: '49.001' },
    { start: '00:0001' },
    { start: '0.0005' },
    { end: '49.002' },
    { end: '00:60' },
  ])
    expect(passageReference(subjectId, { ...edit, ...changes })).toBeNull();
  const reference = passageReference(subjectId, { ...edit, start: '0', exact: true })!;
  expect(reference).toEqual({ subjectId, timelineId, packageRevisionId, startMs: 0, endMs: 49001 });
  expect(passageReference(subjectId, savedPassage(reference))).toEqual(reference);
});

test('a long external cut keeps its exact interval through authoring, reopening and the public link', () => {
  const subjectId = '0193b000-0000-7000-8000-000000000102';
  const timelineId = '0193b000-0000-7000-8000-000000000103';
  const address = { provider: 'external', href: 'https://archive.example.org/recording' } as const;
  const cuts = externalPassages([
    { statement: 'unmatched', source: address },
    { statement: 'archive', source: address, timelineId },
    { statement: 'provider', source: { provider: 'youtube', id: 'M7lc1UVf-VE' }, timelineId, edition: 'Festival' },
  ]);
  expect(cuts).toHaveLength(1);
  const edit = { ...cuts[0]!, start: '100:00:00.123', end: '100:00:08.001' };
  const reference = { subjectId, timelineId, startMs: 360000123, endMs: 360008001 };
  expect(passageReference(subjectId, edit)).toEqual(reference);
  expect(passageReference(subjectId, savedPassage(reference))).toEqual(reference);
  const hash = videoHref('', reference);
  expect(readVideoLink(subjectId, hash)).toEqual({ reference });
  const last = { subjectId, timelineId, startMs: Number.MAX_SAFE_INTEGER - 1, endMs: Number.MAX_SAFE_INTEGER };
  expect(passageReference(subjectId, savedPassage(last))).toEqual(last);
  expect(readVideoLink(subjectId, videoHref('', last))).toEqual({ reference: last });
  expect(readVideoLink(subjectId, hash.replace('360008001', '9007199254740992'))).toBeNull();
  expect(passageReference(subjectId, { ...edit, end: '9007199254740.992' })).toBeNull();
  const [link] = externalPassages([{ statement: 'archive', source: address, timelineId }]);
  expect(passageReference(subjectId, link)).toEqual({ subjectId, timelineId });
  expect(passageReference(subjectId, { ...link!, start: '42' })).toBeNull();
});
