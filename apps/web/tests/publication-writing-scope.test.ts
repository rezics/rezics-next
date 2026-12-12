import { expect, test } from 'bun:test';
import { isPublicationWritingScope, publicationWritingScope } from '../src/threads/publication-writing-scope';

const id = (n: number) => `0192f3a0-6c1e-7b2a-9d4e-${String(n).padStart(12, '0')}`;
const target = { kind: 'discussion' as const, placeId: id(1), subjectId: id(2) };

test('recovery isolates publication place, kind, root Subject and selected references', () => {
  const references = [id(3), id(4)];
  const original = publicationWritingScope(target, references);
  expect(original).not.toBeNull();
  expect(original).toEqual(publicationWritingScope(target, [id(4), id(3), id(4)]));
  expect(original).not.toEqual(publicationWritingScope({ ...target, placeId: id(5) }, references));
  expect(original).not.toEqual(publicationWritingScope({ ...target, subjectId: id(3) }, [id(2), id(4)]));
  expect(original).not.toEqual(publicationWritingScope({ ...target, question: true }, references));
  expect(original).not.toEqual(publicationWritingScope({ ...target, kind: 'review' }, []));
  expect(original).not.toEqual(publicationWritingScope(target, [id(3)]));
  expect(publicationWritingScope({ kind: 'discussion', placeId: target.placeId }, [])).not.toBeNull();
});

test('only bounded canonical identifiers can enter the browser index', () => {
  const references = Array.from({ length: 16 }, (_, n) => id(n + 10));
  const saved = publicationWritingScope(target, references)!;
  expect(isPublicationWritingScope(saved)).toBe(true);
  expect(publicationWritingScope(target, [...references, id(26)])).toBeNull();
  expect(isPublicationWritingScope({ ...saved, token: 'unexpected' })).toBe(false);
  expect(isPublicationWritingScope({ ...saved, subjects: [id(3), id(3)] })).toBe(false);
  expect(isPublicationWritingScope({ ...saved, subjects: [target.subjectId] })).toBe(false);
  expect(isPublicationWritingScope({ ...saved, placeId: '' })).toBe(false);
  expect(isPublicationWritingScope({ ...saved, root: undefined, postKind: 'review' })).toBe(false);
});
