import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const stories = [
  'src/components/document-body.stories.tsx',
  'src/components/document-mixed-script.stories.tsx',
  'src/components/prose.stories.tsx',
  'src/components/rich-text-editor.stories.tsx',
  'src/components/editor-domain.stories.tsx',
  'src/components/editor-image.stories.tsx',
  'src/components/editor-link.stories.tsx',
  'src/components/editor-mention.stories.tsx',
  'src/components/editor-mixed-script.stories.tsx',
  'src/components/editor-preferences.stories.tsx',
  'src/components/editor-selection-menu.stories.tsx',
  'src/components/editor-slash-menu.stories.tsx',
  'src/components/editor-structural.stories.tsx',
  'src/components/editor-touch-bar.stories.tsx',
  'src/stories/writing/editor-interactions.stories.tsx',
];

type StoryResult = {
  name: string;
  assertionResults: { status: string; title: string; failureMessages: string[] }[];
};

test('reader and editor interactions pass in the browser', async () => {
  const temp = join(root, '../../.temp');
  mkdirSync(temp, { recursive: true });
  const directory = mkdtempSync(join(temp, 'editor-stories-'));
  const report = join(directory, 'stories.json');
  try {
    const child = Bun.spawn(['bun', 'x', 'vitest', 'run', ...stories, '--reporter=json', `--outputFile=${report}`], {
      cwd: root,
      stdout: 'pipe',
      stderr: 'pipe',
      env: { ...process.env, CI: '1' },
    });
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);
    const diagnostics = `${stdout.slice(-3000)}\n${stderr.slice(-5000)}`;
    expect(existsSync(report), diagnostics).toBe(true);
    const { testResults } = JSON.parse(readFileSync(report, 'utf8')) as { testResults: StoryResult[] };
    const failures = testResults.flatMap((file) =>
      file.assertionResults
        .filter((result) => result.status !== 'passed')
        .map(({ title, status, failureMessages }) => {
          const detail = failureMessages.join('\n').slice(0, 2_000);
          return `${file.name}: ${title} (${status})\n${detail}`;
        }),
    );
    expect(failures).toEqual([]);
    expect(code, diagnostics).toBe(0);
    for (const story of stories) {
      const file = testResults.find((result) => result.name.endsWith(story));
      expect(file?.assertionResults.length ?? 0, story).toBeGreaterThan(0);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 900_000);
