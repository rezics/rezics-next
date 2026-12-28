import { expect, test } from 'bun:test';
import { fromComposition, toComposition } from '../src/features/pages/editor-config';
import { zoneEditorFixture } from '../src/stories/zones/owner-workspace/zone-editor-fixture';
import {
  editListConditions,
  exactItem,
  listConditions,
  listProperties,
} from '../src/features/zones/editor/list-filter';
import { ZoneEditorSession } from '../src/features/zones/editor/model';
import { previewSources } from '../src/features/zones/editor/preview-sources';
import type { ConditionMetadata } from '../src/search/contracts/condition-metadata';

const platform = 'rezics:Platform';
const available = 'rezics:distributedOn';
const form = 'wdt:P7937';
const publisher = 'schema:publisher';
const metadata: ConditionMetadata = {
  digest: 'active',
  types: {
    'schema:VideoGame': { facets: [available] },
    'schema:Book': { facets: [form, available] },
    'bf:Instance': { facets: [publisher, available] },
    'skos:Concept': {},
    'schema:Organization': {},
    'schema:Person': {},
    [platform]: {},
  },
  properties: {
    [available]: { datatype: 'wikibase-item', targets: [platform] },
    [form]: { datatype: 'wikibase-item', targets: ['skos:Concept'] },
    [publisher]: { datatype: 'wikibase-item', targets: ['schema:Organization', 'schema:Person'] },
  },
};
const id = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const other = '0192f3a0-6c1e-7b2a-9d4e-000000000002';

test('only a matching released Subject can add or replace a direct list condition', () => {
  for (const [type, name, target] of [
    ['schema:VideoGame', available, platform],
    ['schema:Book', form, 'skos:Concept'],
    ['bf:Instance', publisher, 'schema:Organization'],
  ] as const) {
    const types = [type];
    const property = listProperties(metadata, types, 'en').find((choice) => choice.value === name)!;
    const item = { id, types: [target] };
    expect(editListConditions(metadata, types, [], 0, { property, item: { id, types: [type, target] } })).toBeNull();
    expect(editListConditions(metadata, types, [], 0, { property, item: { ...item, id: 'typed text' } })).toBeNull();
    const first = editListConditions(metadata, types, [], 0, { property, item })!;
    const conditions = listConditions(first)!;
    expect(conditions).toEqual([{ statement: { property: name, in: [id] } }]);
    expect(editListConditions(metadata, types, conditions, 1, { property, item })).toBeNull();
    const replaced = editListConditions(metadata, types, conditions, 0, { property, item: { ...item, id: other } })!;
    expect(exactItem(listConditions(replaced)![0]!)).toEqual({ property: name, id: other });
    expect(editListConditions(metadata, types, conditions, 0)).toBe('');
    expect(listConditions(first)).toEqual(conditions);
  }
  expect(listProperties(metadata, ['schema:VideoGame'], 'en').map(({ value }) => value)).toEqual([available]);
  expect(listConditions('{"unfinished":')).toBeNull();
});

test('a list edit survives retry, saved preview and reopening without replacing other criteria or Zone sources', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const draft = session.snapshot().draft!;
  const scopes = fixture.initial.options.scopes;
  if (scopes.kind !== 'ready') throw new Error('Expected released choices');
  const release = scopes.value.metadata;
  const types = ['schema:Book', 'bf:Instance'];
  const property = listProperties(release, types, 'en').find((choice) => choice.value === form)!;
  const existing = { or: [{ saved: 'books/fiction' }, { not: { type: { in: ['bf:Instance'] } } }] };
  const props = { id: 'books', title: 'Books', types, sort: 'name', limit: 12, filter: existing };
  const data = fromComposition({ root: { props: {} }, content: [{ type: 'TypeList', props }] });
  const field = data.content[0]!.props;
  const original = field.filter as string;
  const previous = listConditions(original)!;
  const selection = { property, item: { id, types: ['skos:Concept'] } };
  expect(editListConditions(release, types, previous, 0, selection)).toBeNull();
  const updated = editListConditions(release, types, previous, 1, selection)!;
  field.filter = updated;
  const document = toComposition(data);
  field.filter = original;
  expect(toComposition(data).content[0]!.props).toEqual(props);
  const statement = { statement: { property: form, in: [id] } };
  expect(document.content[0]!.props).toEqual({ ...props, filter: { and: [existing, statement] } });
  const scope = ['books/fiction'];
  const mounts = [other];
  session.edit({
    configuration: {
      ...draft.configuration,
      scope,
      pages: [{ id: '9ba29021-f190-4f7f-8e75-1d03ff47234d', route: '', document }],
    },
    mounts,
  });
  fixture.mode.mutationStatus = 503;
  await session.save();
  fixture.mode.mutationStatus = 0;
  await session.save();
  const attempts = fixture.calls.filter((call) => call.method === 'PUT');
  expect(attempts).toHaveLength(2);
  expect(attempts[0]!.headers.get('idempotency-key')).toBe(attempts[1]!.headers.get('idempotency-key'));
  await session.preview('');
  expect(session.snapshot().preview).toMatchObject({ kind: 'ready', value: { document } });
  const reopened = new ZoneEditorSession(fixture.transport, await fixture.transport.load()).snapshot().draft!;
  expect(reopened.mounts).toEqual(mounts);
  expect(reopened.configuration.scope).toEqual(scope);
  const saved = reopened.configuration.pages[0]!.document;
  expect(previewSources(saved, {})[0]!.filter).toEqual({ and: [{ type: { in: types } }, existing, statement] });
  expect(fromComposition(saved).content[0]!.props.filter).toBe(updated);
  expect(JSON.parse(editListConditions(release, types, listConditions(updated)!, 1)!)).toEqual(existing);
});
