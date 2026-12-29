import { expect, test } from 'bun:test';
import { openProject, projectFile } from '../src/features/catalogue/cite/project';
import { inlineMarkers } from '../src/features/catalogue/cite/render';
import { readVideoLink, videoHref } from '../src/video/links';
import { externalPassages, passageReference, savedPassage } from '../src/video/passage';
import { pastedVideoLink, videoLinkChoice } from '../src/video/pasted-link';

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

test('pasting a public video address binds the pin to the exact work and never drops a malformed fragment', () => {
  const subjectId = '0193b000-0000-7000-8000-000000000102';
  const sourceId = '0193b000-0000-7000-8000-000000000103';
  const timelineId = '0193b000-0000-7000-8000-000000000104';
  const packageRevisionId = '0193b000-0000-7000-8000-000000000105';
  const whole = '/en/subjects/' + subjectId + '/the-lighthouse';
  const cut = { subjectId, timelineId, packageRevisionId, startMs: 42000, endMs: 49000 };
  const reference = { ...cut, sourceId };
  const href = videoHref(whole, reference);
  expect(readVideoLink(subjectId, href.slice(whole.length))).toEqual({ reference: cut, sourceId });
  expect(pastedVideoLink('The Lighthouse')).toBeUndefined();
  expect(pastedVideoLink(whole)).toEqual({ subjectId });
  expect(pastedVideoLink(videoHref(whole, cut))).toEqual(cut);
  expect(pastedVideoLink('https://rezics.com' + href)).toEqual(reference);
  const choice = {
    id: subjectId,
    types: ['rezics:VideoWork'],
    title: 'The Lighthouse',
    typeLabel: 'Video',
    cover: null,
  };
  expect(videoLinkChoice(choice, reference)?.video).toEqual(reference);
  expect(videoLinkChoice({ ...choice, types: ['schema:VideoGame'] }, reference)).toBeUndefined();
  expect(videoLinkChoice({ ...choice, id: timelineId }, reference)).toBeUndefined();
  for (const bad of [
    'https://other.example' + href,
    href.replace('#', '/gallery#'),
    href.replace('#', '?context=' + subjectId + '#'),
    href + '&sourceId=' + sourceId,
    href + '&positionMs=777',
    whole + '#video?sourceId=' + sourceId + '&startMs=42000',
    whole + '#video?timelineId=invalid',
  ])
    expect(pastedVideoLink(bad)).toBeNull();
});

test('an external source without a verified cut survives paste and project reopen separately from other sources', async () => {
  const subjectId = '0193b000-0000-7000-8000-000000000102';
  const sourceId = '0193b000-0000-7000-8000-000000000103';
  const other = '0193b000-0000-7000-8000-000001000103';
  const source = { provider: 'external', href: 'https://archive.example.org/recording' } as const;
  const [fixed] = externalPassages([{ statement: sourceId, source }], true);
  const video = { subjectId, sourceId };
  expect(passageReference(subjectId, fixed)).toEqual(video);
  expect(passageReference(subjectId, { ...fixed!, start: '0' })).toBeNull();
  expect(passageReference(subjectId, savedPassage(video))).toEqual(video);
  expect(pastedVideoLink(videoHref('/en/subjects/' + subjectId, video))).toEqual(video);
  const row = { id: subjectId, revision: 1, location: '', video };
  const rows = [row, { ...row, video: { subjectId, sourceId: other } }];
  const opened = await openProject(new TextEncoder().encode(projectFile(rows, false)));
  expect(opened.citations).toEqual(rows);
  const markers = inlineMarkers(opened.citations);
  expect(markers[0]!.text).not.toBe(markers[1]!.text);
});
