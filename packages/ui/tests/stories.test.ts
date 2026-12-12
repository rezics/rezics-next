import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = join(import.meta.dir, '..');

// Select each covered file once. Storybook owns story discovery, interaction assertions and accessibility.
const compositions = [
  'bottom-sheet',
  'content-actions',
  'content-item',
  'content-section',
  'cover',
  'cover-card',
  'emoji-picker',
  'entity-picker',
  'gallery',
  'icon-picker',
  'item-menu',
  'layout-select',
  'list-presentation',
  'list-row',
  'locale',
  'localized-text',
  'media-image',
  'menu',
  'meta-line',
  'native-checkbox',
  'portrait-avatar',
  'progress-row',
  'rating',
  'reactions',
  'relative-time',
  'report-dialog',
  'responsive-dialog',
  'search-result',
  'section-carousel',
  'selection-bar',
  'shelf-column-picker',
  'shelf-empty',
  'shelf-list',
  'shelf-table',
  'shelf-tabs',
  'shelf-toolbar',
  'shelf-type-chips',
  'show',
  'tombstone',
  'undo-toast',
  'withheld',
].map((name) => `src/components/${name}.stories.tsx`);

const primitives = [
  'accordion',
  'alert',
  'alert-dialog',
  'aspect-ratio',
  'attachment',
  'avatar',
  'badge',
  'breadcrumb',
  'bubble',
  'button',
  'button-group',
  'calendar',
  'card',
  'carousel',
  'chart',
  'checkbox',
  'code-block',
  'collapsible',
  'combobox',
  'command',
  'context-menu',
  'dialog',
  'direction',
  'dropdown-menu',
  'empty',
  'field',
  'hover-card',
  'input',
  'input-group',
  'input-otp',
  'item',
  'kbd',
  'label',
  'marker',
  'menubar',
  'message',
  'message-scroller',
  'native-select',
  'navigation-menu',
  'pagination',
  'popover',
  'progress',
  'questionnaire',
  'radio-group',
  'resizable',
  'scroll-area',
  'select',
  'separator',
  'sheet',
  'sidebar',
  'skeleton',
  'slider',
  'spinner',
  'switch',
  'table',
  'tabs',
  'textarea',
  'toast',
  'toggle',
  'toggle-group',
  'tooltip',
  'trace',
].map((name) => `src/components/shadcn-${name}.stories.tsx`);

type StoryResult = {
  name: string;
  assertionResults: { status: string; title: string; failureMessages: string[] }[];
};

async function runStories(files: string[], probe = false) {
  const temp = join(root, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const directory = mkdtempSync(join(temp, 'ui-stories-'));
  const report = join(directory, 'stories.json');
  try {
    const child = Bun.spawn(['bun', 'x', 'vitest', 'run', ...files, '--reporter=json', `--outputFile=${report}`], {
      cwd: root,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, CI: '1', REZICS_UI_ACCESSIBILITY_PROBE: probe ? '1' : '0' },
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    const diagnostics = `${stdout.slice(-3000)}\n${stderr.slice(-5000)}`;
    expect(existsSync(report), diagnostics).toBe(true);
    const { testResults } = JSON.parse(readFileSync(report, 'utf8')) as { testResults: StoryResult[] };
    const covered = new Set(
      testResults.filter((file) => file.assertionResults.length).map((file) => resolve(root, file.name)),
    );
    expect(files.filter((file) => !covered.has(resolve(root, file))), diagnostics).toEqual([]);
    const failures = testResults.flatMap((file) =>
      file.assertionResults
        .filter(({ status }) => status !== 'passed')
        .map(({ title, status, failureMessages }) => ({
          file: file.name,
          title,
          status,
          detail: failureMessages.join('\n').slice(0, 2000),
        })),
    );
    if (probe) {
      expect(code, diagnostics).toBe(1);
      expect(failures).toHaveLength(1);
      expect(failures[0]!.status).toBe('failed');
      expect(failures[0]!.detail).toMatch(/button-name|Buttons must have discernible text/i);
    } else {
      expect(failures).toEqual([]);
      expect(code, diagnostics).toBe(0);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

test('component stories pass interactions and accessibility checks', () => runStories(compositions), 1_800_000);
test(
  'shadcn stories pass interactions and accessibility checks',
  () => runStories([...primitives, 'src/shadcn-drawer.stories.tsx']),
  1_800_000,
);
test(
  'accessibility checks reject an unnamed button',
  () => runStories(['tests/fixtures/accessibility-probe.stories.tsx'], true),
  300_000,
);
