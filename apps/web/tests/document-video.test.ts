import { expect, test } from 'bun:test';
import { passageReference, savedPassage } from '../src/video/passage';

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
