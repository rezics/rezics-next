import { expect, test } from 'bun:test';
import { inspectChapterStart } from './manuscript-proof-pages';
import {
  englishManuscriptFormat,
  manuscriptFile,
  selectManuscript,
  type ExportSection,
  type ReviewRow,
} from './manuscript-export-text';

const options = { byline: 'River', range: null, language: null };
function section(number: number, text: string): ExportSection {
  return {
    number,
    depth: 0,
    title: 'Watch',
    text,
    revision: 'revision-' + number,
    words: 1,
    language: 'en',
    licence: 'CC0',
    older: false,
    media: false,
  };
}

test('a selection prunes empty nested parts and their notes while preserving repeated occurrences and opening', async () => {
  const pinned = { ...section(5, 'Lantern'), depth: 2 };
  const rows: ReviewRow[] = [
    section(0, 'Opening'),
    { part: 'Winter', depth: 0 },
    { part: 'West', depth: 1 },
    pinned,
    { part: 'Shipyard', depth: 1 },
    { ...section(6, 'Unfinished'), depth: 2 },
    { part: 'East', depth: 1 },
    { ...pinned, number: 7 },
    { part: 'Summer', depth: 0 },
    { number: 8, title: '', issue: 'missing' },
    section(9, 'Back on the mainland'),
  ];
  const outline = '0192f3a0-6c1e-7b2a-9d4e-000000000072';
  const write = (numbers: number[], format = englishManuscriptFormat) =>
    manuscriptFile(selectManuscript(rows, new Set(numbers)), 'Ferry', outline, options, format);
  expect(() => write([6])).toThrow('missing');
  expect(() => write([5, 6, 7, 8, 9])).toThrow('range');
  const file = write([6, 8]);
  const text = await file.blob.text();
  expect(text).toContain('Selected chapters · 5, 7, 9');
  expect(text).toMatch(/Opening.*Winter.*West.*5\. Watch.*East.*7\. Watch.*revision-0.*revision-5.*revision-5/s);
  expect(text).not.toMatch(/Full draft|Shipyard|Unfinished|revision-6|Summer/);
  expect(await write([5, 6, 8]).blob.text()).not.toMatch(/5\. Watch|West/);
  expect(file.filename).toBe('Studio-Ferry-selection-00000072.txt');
  const desktop = write([6, 8], { ...englishManuscriptFormat, titleInFilename: false });
  expect(desktop.filename).toBe('Studio-manuscript-selection-00000072.txt');
  expect(await desktop.blob.text()).toBe(text);
});

test('a preview boundary inside a long paragraph preserves the exact UTF-8 file, including the source notes', async () => {
  const text = 'a'.repeat(5999) + '🌊' + 'b'.repeat(7000);
  const selection = selectManuscript([section(0, 'Opening'), section(1, text)], new Set());
  const { pages, blob } = manuscriptFile(selection, 'Ferry', 'outline', options);
  expect(pages.every((page) => page.isWellFormed() && page.length <= 6000)).toBe(true);
  expect(pages.join('')).toBe(await blob.text());
  expect(pages.join('')).toContain(text);
});

test('physical page parity includes blank pages but a repeated heading cannot select a break', () => {
  const title = '14 The crossing';
  expect(inspectChapterStart('Opening\fFirst\fSecond\f' + title + '\f', title)).toMatchObject({
    page: 4,
    pages: 4,
    action: 'insert blank before chapter',
  });
  expect(inspectChapterStart('Opening\fFirst\fSecond\f\f' + title + '\f', title)).toMatchObject({
    page: 5,
    pages: 5,
    action: 'already on right',
  });
  expect(inspectChapterStart(title + '\f' + title, title).page).toBeUndefined();
});
