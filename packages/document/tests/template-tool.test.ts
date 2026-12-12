// SPDX-License-Identifier: Apache-2.0
import { expect, test } from 'bun:test';
import { templateTool } from '../scripts/template.ts';
import { checkDocument, documentVersion } from '../src/snapshot.ts';

const definition = {
  format: 1,
  body: {
    version: documentVersion,
    profile: 'blocks',
    doc: {
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: 'opening' }, content: [{ type: 'text', text: 'Pick {{title}}' }] }],
    },
  },
  fields: [{ type: 'text', key: 'title', label: 'Game', required: true }],
};

test('offline export remains usable without an identity or a remote catalogue', () => {
  expect(templateTool('validate', definition)).toEqual({ valid: true });
  expect(templateTool('validate', { archiveVersion: 1, draft: { definition } })).toEqual({ valid: true });
  expect(templateTool('fields', definition)).toMatchObject({
    inputSchema: { required: ['title'], additionalProperties: false },
  });
  expect(() => templateTool('fill', { definition, inputs: {} })).toThrow();
  const body = templateTool('fill', { definition, inputs: { title: 'A or B' } });
  expect(checkDocument(body)).toBe(true);
  expect(body).toMatchObject({ doc: { content: [{ content: [{ text: 'Pick A or B' }] }] } });
  expect(templateTool('prepare', body)).toMatchObject({ format: 1, fields: [] });
  expect(templateTool('validate', { ...definition, format: 42 })).toMatchObject({ valid: false });
});
