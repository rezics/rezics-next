import { beforeAll, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadCsf } from 'storybook/internal/csf-tools';

const root = resolve(import.meta.dir, '../../..');
const directories = ['apps/web/src', 'apps/auth/src', 'packages/ui/src', 'packages/editor/src'];
const viewportIdentity =
  /(?:^|[-\s/])(?:phone|desktop|mobile|tablet|narrow)(?:[-\s/]|$)|(?:^|-)(?:320|360|390|768|1280|1440)(?:-|$)/i;
function readCatalogues() {
  return directories.flatMap((directory) =>
    [...new Bun.Glob('**/*.stories.tsx').scanSync(resolve(root, directory))].map((relative) => {
      const file = `${directory}/${relative}`;
      const source = readFileSync(resolve(root, file), 'utf8');
      const csf = loadCsf(source, { fileName: file, makeTitle: (title) => title }).parse();
      return { file, source, csf };
    }),
  );
}

let catalogues: ReturnType<typeof readCatalogues>;
beforeAll(() => {
  catalogues = readCatalogues();
}, 45_000);

function webOutcome(id: string) {
  for (const { file, source, csf } of catalogues) {
    if (!file.startsWith('apps/')) continue;
    for (const [key, story] of Object.entries(csf._stories)) {
      if (story.id === id) return { file, source, key, story };
    }
  }
  throw new Error(`Missing Web outcome ${id}`);
}

test('a catalogue leaf and its metadata ID each have one source owner', () => {
  const namespaces = { web: new Map<string, string>(), ui: new Map<string, string>() };
  for (const { file, csf } of catalogues) {
    const owned = file.startsWith('packages/') ? namespaces.ui : namespaces.web;
    for (const [kind, value] of [
      ['title', csf._meta?.title],
      ['id', csf._meta?.id],
    ]) {
      if (!value) continue;
      const key = `${kind}:${value}`;
      const previous = owned.get(key);
      expect(previous, `${file} and ${previous ?? ''} share ${kind} ${value}`).toBeUndefined();
      owned.set(key, file);
    }
  }
});

test('every published outcome has a viewport-independent identity, including hidden aliases', () => {
  const ids = { web: new Set<string>(), ui: new Set<string>() };
  for (const { file, source, csf } of catalogues) {
    const catalogue = file.startsWith('packages/') ? ids.ui : ids.web;
    for (const [key, story] of Object.entries(csf._stories)) {
      expect(story.name, file).not.toMatch(viewportIdentity);
      if (viewportIdentity.test(story.id)) expect(source, file).toContain(`__id: '${story.id}'`);
      expect(key, file).not.toMatch(/Phone|Desktop|Mobile|Tablet|Narrow|(?:320|360|390|768|1280|1440)/);
      expect(catalogue.has(story.id), `${file}: ${story.id}`).toBe(false);
      catalogue.add(story.id);
    }
  }
  expect(ids.web.has('pages-library-collection-comparison--recovered-comparison')).toBe(true);
  expect(ids.web.has('pages-catalogue-book-and-book-series-work-editor--current-book')).toBe(true);
  expect(ids.web.has('pages-library-collection-comparison--phone-390')).toBe(false);
  expect(ids.ui.has('overlays-menu--plain-entries')).toBe(true);
  expect(ids.ui.has('editor-writing-rich-text-editor--blocks-profile')).toBe(true);
});

test('canonical fixtures leave viewport and theme selection to the toolbar', () => {
  for (const { file, source } of catalogues) {
    // Includes multiline metadata and the shared objects used by story factories.
    expect(source, file).not.toMatch(/\bglobals\s*:\s*\{[^}]*\b(?:viewport|theme)\s*:/s);
    expect(source, file).not.toMatch(/\bdefaultViewport\s*:/);
  }
  for (const preview of ['apps/web/.storybook/preview.tsx', 'packages/ui/.storybook/preview.tsx']) {
    const source = readFileSync(resolve(root, preview), 'utf8');
    expect(source).toContain('initialGlobals:');
    expect(source).toContain('phone390:');
    expect(source).toContain('desktop1280:');
  }
});

test('coverage map names real page story exports', () => {
  const stories = new Map(catalogues.map(({ file, csf }) => [file, csf._stories]));
  const ledger = readFileSync(resolve(root, 'docs/development/page-stories.md'), 'utf8');
  for (const [reference, file, name] of ledger.matchAll(/(apps\/(?:web|auth)\/src\/[\w/.-]+\.stories\.tsx)#(\w+)/g)) {
    expect(stories.get(file!)?.[name!], reference).toBeDefined();
  }
});

const staticSourcePreview = /docs:\s*\{\s*codePanel:\s*false,\s*source:\s*\{\s*type:\s*'code'/s;
const staticStorySource = /parameters:\s*\{\s*docs:\s*\{\s*codePanel:\s*true,\s*source:\s*\{\s*code:/s;

test('rich page Code panels use concise static source under shared preview defaults', () => {
  for (const preview of ['apps/web/.storybook/preview.tsx', 'packages/ui/.storybook/preview.tsx'])
    expect(readFileSync(resolve(root, preview), 'utf8')).toMatch(staticSourcePreview);
  for (const [id, code] of [
    ['pages-subjects-literary-grain-visit--removed-volume-on-return', '<Addressed args={args} />'],
    ['pages-subjects-subject--signed-in', '<PageStory visitor="Signed In" path={pagePaths.subject} />'],
  ] as const) {
    const { source, key } = webOutcome(id);
    const story = source.split(`export const ${key}: Story = {`)[1]?.split('\n};')[0] ?? '';
    expect(story).toMatch(staticStorySource);
    expect(story).toContain(code);
  }
  expect(readFileSync(resolve(root, 'apps/web/.storybook/main.ts'), 'utf8')).toContain("'@storybook/addon-docs'");
});

test('semantic language, continuation and recovery outcomes retain separate canonical stories', () => {
  for (const [prefix, variants] of [
    [
      'pages-community-writing-inspection',
      [
        'new-thread-repair-return',
        'new-thread-long-inspection',
        'reply-repair-return',
        'reply-long-inspection',
        'edit-repair-return',
        'edit-long-inspection',
      ],
    ],
    ['pages-community-my-realms-continuation-interface', ['long-text-with-continuation', 'long-text-last-page']],
    [
      'patterns-community-realm-rules-authoring',
      ['long-multilingual-traditional-chinese', 'long-multilingual-english'],
    ],
    ['pages-account-inbox-update-triage', ['mixed-with-previous', 'mixed']],
    ['pages-commerce-entitlements', ['long-titles', 'long-titles-continuation']],
    ['pages-library-selection-review', ['traditional-chinese-selection-review', 'japanese-selection-review']],
  ] as const) {
    for (const variant of variants) {
      const id = `${prefix}--${variant}`;
      expect(webOutcome(id).story.tags ?? [], id).not.toContain('!dev');
    }
  }
});
