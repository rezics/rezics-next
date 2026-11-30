import { expect, test } from 'bun:test';
import {
  publicationReplayEvents,
  type PublicationReplayRow,
} from '../../src/community/publication-subject-replay-window.ts';

const input = { partition: 12, epoch: 3, after: 0n, through: 2n, maxEvents: 3 };
const decision = {
  position: '2',
  epoch: 3,
  event_seq: 1,
  event_count: 2,
  id: 'decision',
  type: 'com.rezics.community.publication.adopted.v1',
  subject: 'realm',
  time: '2026-11-30T08:00:00Z',
  relevant: true,
  data: { subjectId: 'work' },
} satisfies PublicationReplayRow;
const unrelated = { ...decision, id: 'other', relevant: false, subject: null, data: null };
const first = { ...unrelated, position: '1', event_seq: 0, event_count: 1 };
const second = { ...unrelated, position: '2', event_seq: 0 };

test('replays only publication decisions from a complete exact epoch window', () => {
  expect(publicationReplayEvents([first, second, decision], input)).toEqual([
    {
      specversion: '1.0',
      datacontenttype: 'application/json',
      type: decision.type,
      id: decision.id,
      subject: decision.subject,
      time: decision.time,
      source: 'urn:rezics:log:12.3',
      sequence: '0000000000000000002',
      data: decision.data,
    },
  ]);
});

test('cannot acknowledge a gap, incomplete envelope, changed epoch or unavailable decision', () => {
  expect(publicationReplayEvents([second, decision], input)).toBeNull();
  expect(publicationReplayEvents([first, decision], input)).toBeNull();
  expect(publicationReplayEvents([first, second], input)).toBeNull();
  expect(publicationReplayEvents([first, second, { ...decision, epoch: 4 }], input)).toBeNull();
  expect(publicationReplayEvents([first, second, { ...decision, event_count: 1 }], input)).toBeNull();
  expect(publicationReplayEvents([first, second, { ...decision, data: null }], input)).toBeNull();
});
