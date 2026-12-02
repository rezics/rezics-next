import { expect, test } from 'bun:test';

test('the installed Storybook patch keeps the adapter guard and change detection startup in place', async () => {
  const server = new URL('./dist/core-server/index.js', import.meta.resolve('storybook/package.json'));
  const source = await Bun.file(server).text();
  const adapter =
    'adapter = process.env.STORYBOOK_REVIEW === "1" ? void 0 : previewBuilder.changeDetectionAdapter?.();';
  const setupStart = source.indexOf('  let adapter;\n  try {');
  const setupEnd = source.indexOf('  let listening = new Promise', setupStart);
  const setup = source.slice(setupStart, setupEnd);

  expect(setup).toContain(`try {\n    ${adapter}\n  } catch`);
  expect(setup).toContain('resolveChangeDetectionAdapter(adapter), changeDetectionService.start();');
});
