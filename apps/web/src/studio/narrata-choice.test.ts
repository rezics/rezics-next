import { expect, test } from 'bun:test';
import { normalizeDocument } from '@rezics/document';
import {
  chapterChoiceAnchors,
  chapterChoiceMarkers,
  choiceMarkerBlock,
  savedChoiceMatches,
  type NarrataChoiceCommand,
} from './narrata-choice';

const pointId = 'choice-point:0123456789abcdef0123456789abcdef';
const optionId = 'option:0123456789abcdef0123456789abcdef';

test('one native marker carries stable choice identity and preserves future extensions as ordinary anchors', () => {
  const marker = choiceMarkerBlock('decision', pointId, '路線選擇')!;
  const future = { ...marker, attrs: { ...marker.attrs, id: 'future', version: '2' } };
  const body = normalizeDocument({
    version: 'rezics-document-v1',
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: 'opening' }, content: [{ type: 'text', text: 'At the harbor' }] },
        marker,
        future,
      ],
    },
  });
  expect(body.doc.content?.[1]).toMatchObject(marker);
  expect([...chapterChoiceMarkers(body)]).toEqual([['decision', pointId]]);
  expect(chapterChoiceAnchors(body)).toEqual([
    { id: 'opening', label: 'At the harbor', position: 1 },
    { id: 'future', label: '路線選擇', position: 3 },
  ]);
  expect(choiceMarkerBlock('decision', 'choice-point:foreign', 'Choice')).toBeNull();
});

test('authoring replies must preserve the exact marker, point and existing option identity', () => {
  const option = { id: optionId, label: 'Stay', destinationId: 'dock' };
  const command: NarrataChoiceCommand = {
    context: {
      projectId: 'work',
      chapterOccurrenceId: 'chapter',
      document: { postId: 'post', revisionId: 'version', sha256: 'a'.repeat(64) },
      language: 'en',
    },
    markerId: 'decision',
    choicePointId: pointId,
    expectedAuthorRevision: '3',
    commandId: 'command',
    options: [option],
  };
  const choice = { id: pointId, markerId: 'decision', options: [option] };
  expect(savedChoiceMatches(command, choice)).toBe(true);
  expect(savedChoiceMatches(command, { ...choice, markerId: 'other' })).toBe(false);
  expect(savedChoiceMatches(command, { ...choice, id: 'choice-point:' + 'a'.repeat(32) })).toBe(false);
  expect(savedChoiceMatches(command, { ...choice, options: [{ ...option, id: 'option:' + 'b'.repeat(32) }] })).toBe(
    false,
  );
});
