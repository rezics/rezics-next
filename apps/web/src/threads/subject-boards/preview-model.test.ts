import { expect, test } from 'bun:test';
import type { SubjectPreviewRecord } from '../../subject/preview-lookup';
import { previewAppearance, styleChange } from './preview-model';
import { reuseBoard } from './model';
import { prepareWriting } from '../local-writing-draft';
import { admitWriting, exportWriting } from '../portable-writing';
import { boardDefinition, documentVersion, subjectExtension, type SubjectBoard } from '@rezics/document';

const subjectId = '11111111-1111-4111-8111-111111111111';
const upload = '22222222-2222-4222-8222-222222222222';
const art = {
  media: '33333333-3333-4333-8333-333333333333',
  width: 200,
  height: 300,
  focalPoint: { x: 0.3, y: 0.2 },
  credit: null,
  variants: [],
  placeholder: { color: '#000', thumbhash: '' },
};
const record: SubjectPreviewRecord = {
  id: subjectId,
  title: 'Mira',
  types: ['wd:Q95074'],
  cover: art,
  artwork: [{ role: 'avatar', cover: { ...art, statement: 'avatar', aspectRatio: 1, zoom: 150 } }],
};
test('context chooses presentation and the same art supports independent role crops', () => {
  expect(previewAppearance('text', {}, record).mode).toBe('text');
  expect(previewAppearance('table', {}, record).mode).toBe('inline');
  expect(previewAppearance('tier', {}, record)).toMatchObject({
    mode: 'image',
    role: 'avatar',
    ratio: '1:1',
    crop: { zoom: 150, position: '30% 20%' },
  });
  expect(previewAppearance('tier', { role: 'cover' }, record)).toMatchObject({ ratio: '5:7', crop: { zoom: 100 } });
  const game = { ...record, types: ['schema:VideoGame'] };
  expect(previewAppearance('ranking', {}, game)).toMatchObject({ role: 'cover', mode: 'row' });
  expect(previewAppearance('grid', { ratio: '1:1' }, game)).toMatchObject({ role: 'icon', cover: art });
  expect(styleChange({ upload, size: 90 }, { upload: undefined, mode: 'text' })).toEqual({ mode: 'text', size: 90 });
});
test('role selection, near frames and explicit pins distinguish crops of the same file', () => {
  const portrait = { ...art, statement: 'portrait', aspectRatio: 5 / 7 };
  const wide = { ...art, statement: 'wide', aspectRatio: 4 / 3, zoom: 125 };
  const tie = { ...wide, statement: 'other', zoom: 220 };
  const game: SubjectPreviewRecord = {
    ...record,
    types: ['schema:VideoGame'],
    cover: portrait,
    artwork: [
      { role: 'banner', cover: { ...art, statement: 'banner', aspectRatio: 16 / 9 } },
      { role: 'cover', cover: portrait },
      { role: 'cover', cover: wide },
      { role: 'cover', cover: tie },
    ],
  };
  expect(previewAppearance('grid', {}, game).cover).toEqual(portrait);
  const slot = { ratio: '16:9' } as const;
  expect(previewAppearance('grid', slot, game)).toMatchObject({ cover: wide, crop: { fit: 'contain', zoom: 125 } });
  expect(previewAppearance('grid', { ...slot, artworkStatement: 'other' }, game).cover).toEqual(tie);
  expect(previewAppearance('grid', { ...slot, artworkStatement: 'retired' }, game).cover).toEqual(wide);
  expect(previewAppearance('grid', { ...slot, role: 'banner' }, game).cover?.statement).toBe('banner');
});
test('recovery and portable writing retain authored layout and isolate uploads from reuse', () => {
  const board: SubjectBoard = {
    kind: 'ranking',
    rows: [],
    columns: [],
    slots: [],
    colors: [],
    title: 'Favorites',
    style: { size: 100 },
    gap: 8,
    items: [
      { subjectId, key: 'a', cell: 0, label: 'Young', note: 'My favorite', style: { upload } },
      { subjectId, key: 'b', cell: 0, label: 'Old' },
    ],
  };
  const snapshot = {
    version: documentVersion,
    profile: 'blocks' as const,
    doc: {
      type: 'doc',
      content: [
        {
          type: 'extensionBlock',
          attrs: { definition: boardDefinition, version: '1', id: 'entry', payload: board, fallback: 'Favorites' },
        },
      ],
    },
  };
  const local = prepareWriting('Title', snapshot);
  expect(local.attachmentRepair).toBe(true);
  const exported = exportWriting(snapshot, 'json');
  expect(exported.repairs.attachments).toBe(1);
  for (const body of [local.body, admitWriting(exported.content, 'json').body]) {
    expect(subjectExtension(body.doc.content![0]!)).toEqual(reuseBoard(board, false));
  }
  const template = reuseBoard(board, true);
  expect(template.items.map((i) => i.cell)).toEqual([-1, -1]);
  expect(template.items[0]?.note).toBeUndefined();
  expect(template.items[0]?.style?.upload).toBeUndefined();
  expect(board.items[0]?.style?.upload).toBe(upload);
});
