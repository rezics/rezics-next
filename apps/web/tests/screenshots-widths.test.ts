import { expect, test } from 'bun:test';
import { parseOptions, screenshotExecution, screenshotFilename, screenshotTargets } from '../scripts/screenshots.ts';

test('one Storybook run can capture selected stories at multiple widths', () => {
  const options = parseOptions(['--story', 'pages-space--*', '--width', '390', '--width', '1280', '--width', '390']);
  expect(options.widths).toEqual([390, 1280]);
  expect(
    screenshotFilename({
      id: 'pages-space--signed-out',
      locale: 'en',
      theme: 'light',
      width: 390,
      widthSuffix: true,
    }),
  ).toBe('pages-space--signed-out.en.light.390px.png');
});

test('only live Storybook captures at a named width request a viewport global', () => {
  const widths = [390, 768, 1280];
  expect(screenshotTargets({ origin: 'http://127.0.0.1:16736', widths })).toStrictEqual([
    { width: 390, widthSuffix: true, viewport: { name: 'phone390', width: 390, height: 844 } },
    { width: 768, widthSuffix: true },
    { width: 1280, widthSuffix: true, viewport: { name: 'desktop1280', width: 1280, height: 900 } },
  ]);
  expect(screenshotTargets({ widths })).toStrictEqual(widths.map((width) => ({ width, widthSuffix: true })));
});

test('the default single-width filename stays compatible with existing screenshot reviews', () => {
  expect(screenshotFilename({ id: 'pages-space--signed-out', locale: 'en', theme: 'light', width: 1280 })).toBe(
    'pages-space--signed-out.en.light.png',
  );
  expect(parseOptions([]).widths).toEqual([1280]);
});

test('reusing a local Storybook requires an operator and a focused story selector', () => {
  const local = ['--origin', 'http://127.0.0.1:16736'];
  const focused = [...local, '--story', 'components-example--a', '--receipt'];
  expect(() => parseOptions(local)).toThrow('at least one --story');
  expect(() => screenshotExecution(focused, {}, () => false)).toThrow('only with --operator');
  expect(screenshotExecution(['--operator', ...focused], {}, () => false).options).toMatchObject({
    origin: 'http://127.0.0.1:16736',
    receipt: true,
  });

  for (const origin of ['https://localhost:16736', 'http://example.com:16736', 'http://127.0.0.1:16736/ui']) {
    expect(() => parseOptions(['--origin', origin, '--story', 'components-example--a'])).toThrow('loopback');
  }
});
