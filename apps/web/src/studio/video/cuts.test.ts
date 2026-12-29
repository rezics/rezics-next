import { expect, test } from 'bun:test';
import type { VideoResolution, VideoSource } from '@rezics/definitions/video';
import { availableCuts, chosenCut } from './cuts';

test('a conflicting provider alias cannot reattach its cut during exact review or hide independent matches', () => {
  const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000055';
  const first = 'cbbe10a1-6834-466b-8d73-fded97232fcb';
  const second = 'a1be10a1-6834-466b-8d73-fded97232fcb';
  const source = (timelineId: string): VideoSource => ({
    subjectId,
    timelineId,
    publicationId: crypto.randomUUID(),
    packageRevisionId: crypto.randomUUID(),
    durationMs: 63000,
    label: 'International trailer',
    tracks: [],
    featured: false,
    revision: 1,
  });
  const page: VideoResolution = {
    blocked: false,
    nextCursor: null,
    sources: [source(first), source(second)],
    watch: [
      { statementId: 'a', url: 'https://youtu.be/harbour6A10', timelineId: first },
      { statementId: 'b', url: 'https://www.youtube.com/watch?v=harbour6A10', timelineId: second },
      { statementId: 'c', url: 'https://festival.example.org/film', timelineId: first },
    ],
  };
  const cuts = availableCuts(page, subjectId);
  expect(cuts.map((cut) => cut.timelineId)).toEqual([first, second]);
  expect(cuts.map((cut) => cut.hosted.length)).toEqual([1, 1]);
  const exact = availableCuts(page, subjectId, first);
  expect(exact.flatMap((cut) => cut.external.map((item) => item.statement.statementId))).toEqual(['c']);
  expect(availableCuts({ ...page, blocked: true }, subjectId)).toEqual([]);
});

test('an unconfirmed private UUID cannot be mistaken for an instruction to generate a new cut', () => {
  const id = 'cbbe10a1-6834-466b-8d73-fded97232fcb';
  expect(chosenCut({ kind: 'manual', id })).toBeNull();
  expect(chosenCut({ kind: 'manual', id: id.toUpperCase(), confirmed: true })).toBe(id);
  expect(chosenCut({ kind: 'new' })).toBeUndefined();
});
