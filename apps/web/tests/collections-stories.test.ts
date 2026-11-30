import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dir, '../../..');
const map = readFileSync(join(root, 'docs/development/page-stories.md'), 'utf8');
const collectionStories = [
  'apps/web/src/stories/lists/collections/library-collection.stories.tsx',
  'apps/web/src/stories/library/collections/library-collections.stories.tsx',
  'apps/web/src/stories/library/collections/collection-editor.stories.tsx',
  'apps/web/src/stories/library/collections/library-collection-patterns.stories.tsx',
];

const stories = new Map(collectionStories.map((path) => [path, readFileSync(join(root, path), 'utf8')]));

test('Collection page evidence cells name existing exports shared across widths', () => {
  const collectionSections = [
    '## apps/web/src/routes/collections/$id.tsx',
    '## apps/web/src/routes/collections/new.tsx',
    '## apps/web/src/routes/library/collections.tsx',
  ];
  for (const section of collectionSections) {
    const start = map.indexOf(section);
    expect(start, `missing map section ${section}`).toBeGreaterThanOrEqual(0);
    const nextSection = map.indexOf('\n## ', start + section.length);
    const text = map.slice(start, nextSection < 0 ? map.length : nextSection);
    for (const [, desktop, phone] of text.matchAll(
      /\|\s*(apps\/web\/src\/stories\/[^#]+\.stories\.tsx#[\w$]+)\s*\|\s*(apps\/web\/src\/stories\/[^#]+\.stories\.tsx#[\w$]+)\s*\|/g,
    )) {
      expect(phone).toBe(desktop);
      const [file, name] = desktop!.split('#');
      const story = readFileSync(join(root, file!), 'utf8');
      expect(story, `missing export ${desktop}`).toMatch(new RegExp(`export\\s+const\\s+${name}\\b`));
    }
  }
});

test('Collections page stories document all supported review cases and render via page fixtures', () => {
  const allStories = [...stories.values()].join('\n');
  for (const required of [
    'NoCollections',
    'OneCollection',
    'ManyCollections',
    'NewCollection',
    'CreateValid',
    'CreateInvalid',
    'CreatePending',
    'CreateFailed',
    'PrivateCurator',
    'UnlistedVisitor',
    'PublicVisitor',
    'Empty',
    'OnePage',
    'ManyPages',
    'NotesAndDuplicates',
    'OwnerEdit',
    'Reordering',
    'FollowingEnabled',
    'DeepPage',
    'EmptyLaterWindow',
    'FinalPage',
    'Preparing',
    'RestartAfterEpochChange',
  ])
    expect(allStories, `missing story ${required}`).toMatch(new RegExp(`export\\s+const\\s+${required}\\b`));
  expect(allStories).toContain('PageStory');
  expect(allStories).toContain('play:');
  expect(allStories).toContain('within(');
  expect(allStories).toContain('expect(');
});

test('the Collections ledger preserves missing Zone mount evidence and names verified story cases', () => {
  const section = map.slice(
    map.indexOf('## apps/web/src/routes/collections/$id.tsx'),
    map.indexOf('## apps/web/src/routes/collections/new.tsx'),
  );
  expect(section).toMatch(/\| Zone mounts\s*\| curator\s*\| missing\s*\| missing\s*\|/);
  for (const outcome of ['Everything', 'state', 'Liked', 'bulk', 'export']) {
    expect(section.toLowerCase()).toContain(outcome.toLowerCase());
  }
});
