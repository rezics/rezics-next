import { expect, test } from 'bun:test';
import { newId } from '../../src/route/route.ts';
import { InvalidHostedStructureError, type HostedChapterTarget } from '../../src/content/hosted-chapters-model.ts';
import { orderHostedPlacements } from '../../src/content/hosted-chapters-tree.ts';
import {
  assertHostedRepin,
  assertHostedVersionIdentity,
  hostedBuilderTarget,
  hostedBuilderTargetColumns,
  hostedSourceColumns,
  hostedVersionBinding,
} from '../../src/content/hosted-version-target.ts';

const catalogueId = newId(7);
const source = { catalogueId, documentId: newId(7), revisionId: newId(7), sha256: '1'.repeat(64) };
// Even identical UUIDs, revision and bytes must never make different source kinds interchangeable.
const post = { threadId: catalogueId, postId: source.documentId, revisionId: source.revisionId, sha256: source.sha256 };
const chapter = (target: HostedChapterTarget, position = 0) => ({
  kind: 'chapter' as const,
  occurrenceId: newId(7),
  parentId: null,
  title: 'Chapter',
  position,
  target,
});

test('an author can order original chapters and explicitly reused Posts without changing their exact revisions', () => {
  const crossHome = { threadId: newId(9), postId: newId(9), revisionId: newId(9), sha256: '2'.repeat(64) };
  const ordered = orderHostedPlacements(catalogueId, [chapter(post, 2), chapter(source), chapter(crossHome, 1)]);
  expect(ordered.map((item) => item.target)).toEqual([source, crossHome, post]);
  for (const target of [source, post, crossHome]) {
    const row = { kind: 'chapter' as const, title: 'Chapter', ...hostedBuilderTargetColumns(catalogueId, target) };
    expect(hostedBuilderTarget(catalogueId, row)).toEqual(target);
    const binding = { kind: 'chapter' as const, ...hostedSourceColumns(target) };
    const value = JSON.parse(JSON.stringify(chapter(target)));
    assertHostedVersionIdentity(catalogueId, binding, value);
    expect(hostedVersionBinding(catalogueId, value).target).toEqual(target);
  }
});

test('reordering or restoring a saved occurrence cannot change its permanent source or its kind', () => {
  const binding = { kind: 'chapter' as const, ...hostedSourceColumns(source) };
  const invalid = [
    { kind: 'part', target: null },
    chapter(post),
    chapter({ ...source, documentId: newId(7) }),
    chapter({ ...source, catalogueId: newId(7) }),
    chapter({ ...source, ...post }),
    { kind: 'chapter', title: 'Unbound', target: null },
  ];
  for (const value of invalid)
    expect(() => assertHostedVersionIdentity(catalogueId, binding, value)).toThrow(InvalidHostedStructureError);
  for (const [before, after] of [
    [source, post],
    [post, source],
  ] as const) {
    expect(() => assertHostedRepin(before, after)).toThrow(InvalidHostedStructureError);
    expect(() => assertHostedRepin(before, { ...before, sha256: 'a'.repeat(64) })).toThrow(InvalidHostedStructureError);
    assertHostedRepin(before, { ...before, revisionId: newId(7), sha256: 'a'.repeat(64) });
  }
});

test('whole drafts and stored pins reject a foreign book, its opening, mixed sources, broken routes and malformed digests', () => {
  for (const target of [
    { ...source, catalogueId: newId(7) },
    { ...source, documentId: catalogueId },
    { ...source, documentId: newId(8) },
    { ...source, revisionId: newId(8) },
    { ...source, ...post },
    { ...post, sha256: 'A'.repeat(64) },
    { ...source, sha256: '0'.repeat(63) },
  ]) {
    expect(() => orderHostedPlacements(catalogueId, [chapter(target)])).toThrow(InvalidHostedStructureError);
    expect(() => hostedVersionBinding(catalogueId, chapter(target))).toThrow(InvalidHostedStructureError);
    expect(() => hostedBuilderTargetColumns(catalogueId, target)).toThrow(InvalidHostedStructureError);
  }
  const row = { kind: 'chapter' as const, title: 'Chapter', ...hostedBuilderTargetColumns(catalogueId, source) };
  for (const patch of [
    { target_post_id: post.postId },
    { target_revision_id: null },
    { target_sha256: null },
    { target_document_id: null },
  ])
    expect(() => hostedBuilderTarget(catalogueId, { ...row, ...patch })).toThrow(InvalidHostedStructureError);
  expect(
    hostedBuilderTarget(catalogueId, { ...row, title: null, ...hostedBuilderTargetColumns(catalogueId, null) }),
  ).toBeNull();
});
