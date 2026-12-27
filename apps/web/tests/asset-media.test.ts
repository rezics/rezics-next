import { expect, test } from 'bun:test';
import { selection, waveform } from '../src/features/asset-tools/audio/signal';
import { imageAxis, movePixel } from '../src/features/asset-tools/image/axis';
import { cellRect, isUsableImage, pixelFrame, previewSettings } from '../src/features/asset-tools/image/sheet';

test('fractional canvas density assigns taps and the marker to the drawn side of a join', () => {
  // Panning a three-pixel tile at 1.5× density rounds the copies to four, five and four backing pixels.
  const axis = imageAxis(-0.75, 3, 1, 1.5, 3);
  expect(axis.pixel(1.99)).toBe(2);
  expect(axis.pixel(2)).toBe(3);
  expect(axis.pixel(8)).toBeUndefined();
  for (let i = 0; i < 9; i++) expect(axis.pixel(axis.centre(i))).toBe(i);
});

test('a ten-pixel step across a tiny repeat still selects a visible copy, while a single image stops', () => {
  expect(movePixel(3 - 10, 3, true)).toBe(5);
  expect(movePixel(5 + 10, 3, true)).toBe(3);
  expect(movePixel(-10, 3, false)).toBe(0);
  expect(movePixel(10, 3, false)).toBe(2);
});

test('pixel selection and exported frame bounds agree on every uneven sprite boundary', () => {
  const size = { width: 17, height: 11 };
  const grid = { columns: 5, rows: 3 };
  let area = 0;
  for (let i = 0; i < grid.columns * grid.rows; i++) {
    const cell = cellRect(size, grid, i);
    area += cell.width * cell.height;
    for (let x = cell.x; x < cell.x + cell.width; x++)
      for (let y = cell.y; y < cell.y + cell.height; y++) expect(pixelFrame(size, grid, { x, y })).toBe(i);
  }
  expect(area).toBe(size.width * size.height);
  expect(cellRect(size, grid, 14)).toEqual({ x: 13, y: 7, width: 4, height: 4 });
});

test('a tiny sheet cannot produce empty frames or excessive playback from catalogue hints', () => {
  const size = { width: 5, height: 3 };
  expect(previewSettings(size, { spriteColumns: 64, spriteRows: 0, frameRate: 240 })).toEqual({
    columns: 5,
    rows: 1,
    fps: 60,
  });
  expect(previewSettings(size, { spriteColumns: 3, spriteRows: 2, frameRate: 12 })).toEqual({
    columns: 3,
    rows: 2,
    fps: 12,
  });
  expect(isUsableImage({ width: 4096, height: 4096 })).toBe(true);
  expect(isUsableImage({ width: 4096, height: 4097 })).toBe(false);
  expect(isUsableImage({ width: 8193, height: 1 })).toBe(false);
});

test('reverse and edge selections leave an audible, bounded region for loop playback', () => {
  expect(selection(3.25, 1, 4)).toEqual({ start: 1, end: 3.25 });
  expect(selection(6, -3, 4)).toEqual({ start: 0, end: 4 });
  expect(selection(4, 4, 4)).toEqual({ start: 3.999, end: 4 });
  expect(selection(0, 0, 0.0005)).toEqual({ start: 0, end: 0.0005 });
});

test('waveform bins retain a short negative transient in the last source sample', () => {
  const data = new Float32Array(48_000);
  data[0] = 0.5;
  data[data.length - 1] = -1;
  const { peak, path } = waveform(data);
  expect(peak).toBe(1);
  expect(path.match(/M/g)).toHaveLength(1200);
  expect(path).toContain('M1199 50V97');
});
