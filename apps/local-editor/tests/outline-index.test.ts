import { expect, test } from 'bun:test';
import { indexHeadings } from '@rezics/document/markdown-outline';

test('two real chapters retain their source and reader positions across literal examples', () => {
  const source = [
    '\uFEFF# 夜行列車',
    '## 港',
    '',
    '~~~md',
    '## 港',
    '~~~',
    '',
    '<div>',
    '## 港',
    '</div>',
    '',
    '    ## 港',
    '',
    '#Ordinary text',
    '',
    '港',
    '---',
  ].join('\r\n');
  expect(indexHeadings(source)).toEqual({
    headings: [
      { line: 1, level: 1, title: '夜行列車', previewIndex: 0 },
      { line: 2, level: 2, title: '港', previewIndex: 1 },
      { line: 16, level: 2, title: '港', previewIndex: 3 },
    ],
    previewLevels: '1222',
  });
});

test('an omitted image heading and a split heading cannot cancel each other out', () => {
  const source = '## ![cover](cover.png)\n## 港\n## A ![map](map.png) B\n## 港';
  const { headings, previewLevels } = indexHeadings(source);
  expect(previewLevels).toBe('2222');
  expect(headings.map((heading) => heading.previewIndex)).toEqual([-1, 0, -1, 3]);
});
