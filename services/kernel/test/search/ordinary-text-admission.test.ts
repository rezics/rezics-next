import { expect, test } from 'bun:test';
import { parseText } from '@rezics/search-text';
import { validateScopedFacetRequest } from '../../src/search/facets.ts';
import { prepareQueryShare } from '../../src/search/query-share.ts';
import { admitSearchRequest, requiresAdvancedSearch } from '../../src/search/request.ts';

test('literal punctuation and structured operators remain distinct in cursor bindings, sharing and capability checks', () => {
  const query = 'Title -subtitle-';
  const operators = parseText(query);
  const literal = admitSearchRequest({ text: query });
  const advanced = admitSearchRequest({ text: operators });
  expect(literal.text).toEqual({
    kind: 'and',
    children: [
      { kind: 'term', value: 'Title' },
      { kind: 'term', value: '-subtitle-' },
    ],
  });
  expect(advanced.text).toEqual(operators);
  expect(literal.bindingRequest).not.toEqual(advanced.bindingRequest);
  expect(requiresAdvancedSearch({ text: query })).toBe(false);
  expect(requiresAdvancedSearch({ text: operators })).toBe(true);
  expect(prepareQueryShare({ text: query }).document).toMatchObject({ text: query });
  const shared = prepareQueryShare({ text: operators }).document;
  expect(shared?.syntax).toBe('advanced');
  expect(parseText(shared!.text)).toEqual(operators);
});

test('scoped facets return the Search diagnostic when literal input exceeds the shared word limit', () => {
  const text = Array(65).fill('花').join(' ');
  const scope = { kind: 'realm', id: '018f0000-0000-7000-8000-00a000000001' };
  const read = () => validateScopedFacetRequest({ scope, text, facets: [{ property: 'type' }] });
  for (const execute of [read, () => admitSearchRequest({ text })]) {
    expect(execute).toThrow(
      expect.objectContaining({
        code: 'unsupported_query',
        errors: [{ pointer: '/text', code: 'out_of_range' }],
        extensions: { textDiagnostic: expect.objectContaining({ reason: 'leaf_limit' }) },
      }),
    );
  }
});
