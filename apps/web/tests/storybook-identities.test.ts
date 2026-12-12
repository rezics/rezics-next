import { beforeAll, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { loadCsf } from 'storybook/internal/csf-tools';

const root = resolve(import.meta.dir, '../../..');
const directories = ['apps/web/src', 'apps/auth/src', 'apps/launcher/src', 'packages/ui/src', 'packages/editor/src'];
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
  for (const { file, csf } of catalogues) {
    if (!file.startsWith('apps/web/') && !file.startsWith('apps/auth/')) continue;
    for (const story of Object.values(csf._stories)) {
      if (story.id === id) return story;
    }
  }
  throw new Error(`Missing Web outcome ${id}`);
}

test('each catalogue has one owner per leaf, metadata ID and story URL', () => {
  const namespaces = {
    web: new Map<string, string>(),
    ui: new Map<string, string>(),
    launcher: new Map<string, string>(),
  };
  for (const { file, csf } of catalogues) {
    const owned = file.startsWith('packages/')
      ? namespaces.ui
      : file.startsWith('apps/launcher/')
        ? namespaces.launcher
        : namespaces.web;
    const register = (kind: string, value?: string) => {
      if (!value) return;
      const key = `${kind}:${value}`;
      const previous = owned.get(key);
      expect(previous, `${file} and ${previous ?? ''} share ${kind} ${value}`).toBeUndefined();
      owned.set(key, file);
    };
    register('title', csf._meta?.title);
    register('id', csf._meta?.id);
    for (const story of Object.values(csf._stories)) register('story', story.id);
  }
});

test('canonical fixtures leave viewport and theme selection to the toolbar', () => {
  for (const { file, source } of catalogues) {
    // Includes multiline metadata and the shared objects used by story factories.
    expect(source, file).not.toMatch(/\bglobals\s*:\s*\{[^}]*\b(?:viewport|theme)\s*:/s);
    expect(source, file).not.toMatch(/\bdefaultViewport\s*:/);
  }
});

test('the coverage map links live routes and real CSF exports or records a gap', () => {
  const stories = new Map(catalogues.map(({ file, csf }) => [file, csf._stories]));
  const ledger = readFileSync(resolve(root, 'docs/development/page-stories.md'), 'utf8');
  const references = [...ledger.matchAll(/(apps\/(?:web|auth|launcher)\/src\/[\w/.-]+\.stories\.tsx)#(\w+)/g)];
  expect(references.length).toBeGreaterThan(0);
  for (const [reference, file, name] of references) expect(stories.get(file!)?.[name!], reference).toBeDefined();
  const routes = new Set<string>();
  for (const row of ledger.split('\n')) {
    if (!row.startsWith('| apps/web/src/routes/')) continue;
    const [route, state, viewer, ...evidence] = row
      .slice(1, -1)
      .split('|')
      .map((field) => field.trim());
    routes.add(route!);
    expect(state && viewer, row).toBeTruthy();
    expect([1, 2], row).toContain(evidence.length);
    for (const cell of evidence)
      expect(cell, row).toMatch(/^(?:apps\/web\/src\/[\w/.-]+\.stories\.tsx#\w+|missing|planned: \S.*)$/);
  }
  expect(routes.size).toBeGreaterThan(0);
  for (const route of routes) expect(existsSync(resolve(root, route)), route).toBe(true);
});

test('Library capability references identify an unambiguous story and export', () => {
  const manifest = readFileSync(resolve(root, 'docs/goals/library.capabilities.md'), 'utf8');
  const files = catalogues.filter(({ file }) => file.startsWith('apps/web/src/stories/'));
  for (const [, name, text] of manifest.matchAll(/([\w-]+\.stories\.tsx)([\s\S]*?)(?=[\w-]+\.stories\.tsx|$)/g)) {
    const owners = files.filter(({ file }) => basename(file) === name);
    expect(owners, name).toHaveLength(1);
    for (const [, key] of text!.matchAll(/#([A-Z]\w*)/g))
      expect(owners[0]!.csf._stories[key!], `${name}#${key}`).toBeDefined();
  }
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
      expect(webOutcome(id).tags ?? [], id).not.toContain('!dev');
    }
  }
});
