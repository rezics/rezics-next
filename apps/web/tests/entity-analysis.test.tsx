import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { realmMemberObservation, postReactionObservation } from '../src/entity-analysis/observations';
import { EntityAnalysisView } from '../src/entity-analysis/view';

test('a confirmed Realm zero is exact but unknown membership is not zero', () => {
  expect(realmMemberObservation({ state: 'current', count: 0, version: '12' })).toEqual({
    kind: 'exact',
    value: 0,
    version: '12',
  });
  expect(realmMemberObservation({ state: 'unknown', count: null, version: null })).toEqual({ kind: 'unavailable' });
  expect(realmMemberObservation({ state: 'current', count: -1, version: '12' })).toEqual({ kind: 'unavailable' });
});

test('single-post projected positives are observations; absent or invalid values lack coverage', () => {
  expect(postReactionObservation({ like: 4 }, 'like')).toEqual({ kind: 'observed', value: 4 });
  for (const counts of [undefined, {}, { like: 0 }, { like: -1 }, { like: 1.5 }, Object.create({ like: 4 })])
    expect(postReactionObservation(counts, 'like')).toEqual({ kind: 'unavailable' });
});

test('mixed analysis presents source, cohort and statuses separately without summing', () => {
  const markup = renderToStaticMarkup(
    <EntityAnalysisView
      title="Analysis"
      locale="en"
      sections={[
        {
          id: 'zone',
          source: 'Zone catalogue',
          cohort: 'Unique works',
          metrics: [{ id: 'changes', label: 'Recent changes', observation: { kind: 'preparing' } }],
        },
        {
          id: 'realm',
          source: 'Realm community',
          cohort: 'Current membership',
          metrics: [{ id: 'members', label: 'Members', observation: realmMemberObservation() }],
        },
      ]}
      messages={{
        empty: 'No data',
        unavailable: 'Unavailable',
        preparing: 'Preparing',
        observed: (value) => value + ' observed',
        lowerBound: (value) => 'At least ' + value,
        estimate: (value) => 'About ' + value,
      }}
    />,
  );
  expect(markup).toContain('aria-label="Zone catalogue"');
  expect(markup).toContain('aria-label="Realm community"');
  expect(markup).toContain('Unique works');
  expect(markup).toContain('Current membership');
  expect(markup).toContain('>Preparing</dd>');
  expect(markup).toContain('>Unavailable</dd>');
  expect(markup).not.toContain('>0</dd>');
});
