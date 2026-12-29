import { expect, test } from 'bun:test';
import { documentText, fromPlainText, type SubjectBoard } from '@rezics/document';
import { instantiateTemplate, templateBoards, type TemplateDefinition } from '@rezics/document/templates';
import { boardTemplate, citeTemplate } from '../templates/application';
import { readTemplateAnswers } from '../templates/portable';
import { templateIntent } from './template-intent';

const templateId = '11111111-1111-7111-8111-111111111111';
const attachment = '22222222-2222-7222-8222-222222222222';
const candidate = '33333333-3333-7333-8333-333333333333';

test('the New Post fragment can only select an exact revision, never supply private answers', () => {
  const fragment = '#template=' + templateId + '.12';
  expect(templateIntent(fragment)).toEqual({ id: templateId, revision: 12 });
  for (const hash of [
    fragment + '&data=private',
    fragment + '.2',
    '#template=bogus.1',
    '#template=' + templateId + '.0',
    '#template=' + templateId + '.2147483648',
    '#template=' + templateId + '.03',
  ])
    expect(templateIntent(hash)).toBeNull();
});

test('AI input requires a single complete checked object and does not interpret embedded markup or field names', () => {
  const definition: TemplateDefinition = {
    format: 1,
    body: fromPlainText('{{title}}', 'blocks'),
    fields: [{ key: 'title', type: 'text', label: 'Title', required: true }],
  };
  const input = { title: '<script>{{title}}</script>' };
  const fence = String.fromCharCode(96).repeat(3);
  expect(readTemplateAnswers(definition, fence + 'json\n' + JSON.stringify(input) + '\n' + fence)).toEqual(input);
  expect(documentText(instantiateTemplate(definition, input))).toBe(input.title);
  for (const value of ['[]', '{}', 'null', '{"title":42}', '{"title":"name","extra":"x"}', 'Here is the JSON {}'])
    expect(readTemplateAnswers(definition, value)).toBeNull();
});

test('save board removes uploads and an optional exact source remains an ordinary editable link', () => {
  const board: SubjectBoard = {
    kind: 'ranking',
    title: 'Games',
    rows: [],
    columns: [],
    slots: [],
    gap: 8,
    colors: [],
    style: {},
    items: [{ key: 'entry', cell: 0, subjectId: candidate, style: { upload: attachment, mode: 'tile' } }],
  };
  const definition = boardTemplate(board, 'Games');
  expect(JSON.stringify(definition)).not.toContain(attachment);
  expect(board.items[0]!.style?.upload).toBe(attachment);
  const copy = instantiateTemplate(definition, {});
  const cited = citeTemplate(copy, { id: templateId, revision: 7 }, 'https://example.org', 'zh-Hant', 'Games · 7');
  expect(cited.doc.content).toHaveLength(2);
  expect(copy.doc.content).toHaveLength(1);
  expect(templateBoards(cited)[0]!.board.items[0]).toMatchObject({
    cell: 0,
    subjectId: candidate,
    style: { mode: 'tile' },
  });
  expect(cited.doc.content![1]!.content![0]!.marks![0]!.attrs!.href).toBe(
    'https://example.org/zh-Hant/templates/' + templateId + '?revision=7',
  );
});
