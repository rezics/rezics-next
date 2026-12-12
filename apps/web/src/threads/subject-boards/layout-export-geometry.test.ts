import { expect, test } from 'bun:test';
import { boardPages, imagePlacement } from './layout-export-geometry';

test('export keeps the same focus and zoom for a cropped portrait or a contained landscape', () => {
  const frame = { width: 100, height: 100 };
  const portrait = { width: 100, height: 200 };
  const banner = { width: 200, height: 100 };
  expect(imagePlacement(portrait, frame, 'cover', '25% 0%', 'scale(2)')).toEqual({
    x: -25,
    y: -0,
    width: 200,
    height: 400,
  });
  expect(imagePlacement(banner, frame, 'contain', '50% 100%', '')).toEqual({
    x: 0,
    y: 50,
    width: 100,
    height: 50,
  });
});

test('a multi-page export keeps every band in order without splitting its credits or allocating an oversized page', () => {
  const bands = [50, 25, 5, 70, 4].map((height) => ({ height }));
  const pages = boardPages(bands, 75);
  expect(pages.map((page) => page.length)).toEqual([2, 2, 1]);
  expect(pages.flat()).toEqual(bands);
  expect(() => boardPages(bands, 60)).toThrow(RangeError);
});
